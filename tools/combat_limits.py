"""Limit a serial verification run, including every subprocess, before it starts."""
import atexit
import ctypes as c
import os
import subprocess

MIB = 1024**2
JOB_BYTES = 192 * MIB
JOB_FLAGS = 0x200 | 0x2000  # JOB_MEMORY | KILL_ON_JOB_CLOSE
BREAKAWAY = 0x800 | 0x1000


def require_memory(physical, commit):
    if min(physical, commit) < 5 * 1024**3:
        raise RuntimeError("Мало свободной памяти для проверки")


def cpu_rate(percent="2"):
    if percent not in ("2", "8"):
        raise RuntimeError("Неподдерживаемый предел CPU для проверки")
    return 5, int(percent) * 100  # ENABLE | HARD_CAP, hundredths of a percent


def verify_job(inside, cpu, flags, memory, percent="2"):
    if (not inside or tuple(cpu) != cpu_rate(percent) or memory != JOB_BYTES or
            flags & (JOB_FLAGS | BREAKAWAY) != JOB_FLAGS):
        raise RuntimeError("Не подтверждены лимиты процессора, памяти или наследование ограничений")


def node_options():
    return ["node", "--v8-pool-size=1", "--max-old-space-size=80", "--max-semi-space-size=2"]


def node_run(args, **kwargs):
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.BELOW_NORMAL_PRIORITY_CLASS | subprocess.CREATE_NO_WINDOW
    return subprocess.run([*node_options(), *args], **kwargs)


def limit_windows():
    import ctypes.wintypes as w
    kernel = c.WinDLL("kernel32", use_last_error=True)
    H, D, P, B, S, Q = w.HANDLE, w.DWORD, c.c_void_p, w.BOOL, c.c_size_t, c.c_uint64

    def api(name, result, *args):
        func = getattr(kernel, name)
        func.restype, func.argtypes = result, args
        return func

    def require(success):
        if not success:
            raise c.WinError(c.get_last_error())
        return success

    def check_memory():
        status = (Q * 8)()  # MEMORYSTATUSEX starts with two DWORDs, followed by seven DWORD64s
        status[0] = c.sizeof(status)
        require(api("GlobalMemoryStatusEx", B, P)(c.byref(status)))
        require_memory(status[2], status[4])

    check_memory()
    lock = require(api("CreateMutexW", H, P, B, w.LPCWSTR)(None, False, r"Local\RebreyaGenSceneCombatCheck"))
    if api("WaitForSingleObject", D, H, D)(lock, 0) not in (0, 128):
        raise RuntimeError("Другая проверка уже выполняется")
    atexit.register(api("ReleaseMutex", B, H), lock)

    class Basic(c.Structure):
        _fields_ = [("timeProcess", Q), ("timeJob", Q), ("flags", D), ("minWS", S), ("maxWS", S),
                    ("count", D), ("affinity", S), ("priority", D), ("scheduling", D)]

    class Extended(c.Structure):
        _fields_ = [("basic", Basic), ("io", Q * 6), ("process", S), ("job", S),
                    ("peakProcess", S), ("peakJob", S)]

    job = require(api("CreateJobObjectW", H, P, w.LPCWSTR)(None, None))
    setjob = api("SetInformationJobObject", B, H, c.c_int, P, D)
    getjob = api("QueryInformationJobObject", B, H, c.c_int, P, D, P)

    def query(key, shape):
        actual, size = shape(), D()
        require(getjob(job, key, c.byref(actual), c.sizeof(actual), c.byref(size)))
        if size.value != c.sizeof(actual):
            raise RuntimeError("Неполный ответ Windows о лимитах")
        return actual

    limits = Extended()
    limits.basic.flags, limits.job = JOB_FLAGS, JOB_BYTES
    require(setjob(job, 9, c.byref(limits), c.sizeof(limits)))
    percent = os.environ.get("REBREYA_CHECK_CPU", "2")
    cpu = (D * 2)(*cpu_rate(percent))
    require(setjob(job, 15, c.byref(cpu), c.sizeof(cpu)))
    proc = api("GetCurrentProcess", H)()
    require(api("AssignProcessToJobObject", B, H, H)(job, proc))
    inside = B()
    require(api("IsProcessInJob", B, H, H, P)(proc, job, c.byref(inside)))
    actual = query(9, Extended)
    observed = query(15, D * 2)
    verify_job(inside.value, observed, actual.basic.flags, actual.job, percent)
    print(f"Job verified: CPU {observed[1] // 100}% hard cap, memory {actual.job // MIB} MiB per tree, no breakaway", flush=True)

    def peak():
        print("Peak job commit, MiB", round(query(9, Extended).peakJob / MIB, 1), flush=True)

    atexit.register(peak)
    return check_memory
