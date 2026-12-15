"""Single-process progression study with resumable, validated batches."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import time

from combat_limits import limit_windows, node_run


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def same_or_new(path, data):
    if path.exists():
        if read(path) != data:
            raise ValueError(f"Existing study differs at {path}. Use a separate directory.")
        return
    with path.open("x", encoding="utf8") as out:
        json.dump(data, out, ensure_ascii=False, indent=1)


def preflight(check):
    # Busy workstations can drop below the existing 5 GiB threshold. Wait
    # without starting another Node process. Never relax the job limits.
    for attempt in range(180):
        try:
            return check()
        except RuntimeError as exc:
            if "Мало свободной памяти" not in str(exc) or attempt == 179:
                raise
            if not attempt:
                print("Waiting for memory headroom", flush=True)
            time.sleep(10)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--start", type=int, default=0)
    cli.add_argument("--stop", type=int)
    cli.add_argument("--prepare", action="store_true")
    cli.add_argument("--report", nargs="*", help="Summarize and verify completed cases without rerunning fights")
    cli.add_argument("--archive", type=Path, help="Optional archive of the earlier 5 vs 5 comparison")
    cli.add_argument("--allow-changes", action="store_true", help="Report differences from an older release")
    args = cli.parse_args()
    folder = args.folder.resolve()
    archive = args.archive.resolve() if args.archive else None
    if args.report is not None and args.prepare:
        cli.error("Choose either preparation or verification")
    os.chdir(Path(__file__).resolve().parents[1])
    if os.name != "nt":
        raise SystemExit("This launcher requires a Windows Job Object.")
    os.environ["UV_THREADPOOL_SIZE"] = "1"
    check = preflight(limit_windows)

    def run(tool, *arguments):
        preflight(check)
        proc = node_run([f"tools/party-progression-{tool}.mjs", *map(str, arguments)],
                        capture_output=True, encoding="utf8", errors="replace")
        if proc.returncode:
            raise SystemExit((proc.stdout + proc.stderr)[-1600:] or f"Node exited with {proc.returncode}")
        return proc.stdout

    jobs = json.loads(run("schedule"))
    if args.prepare:
        run("scenes", folder)
    sources = {j["preset"] for j in jobs}
    digests = {key: sha256((folder / "inputs" / (key + ".json")).read_bytes()).hexdigest()
               for key in sorted(sources)}
    same_or_new(folder / "inputs.json", digests)
    same_or_new(folder / "jobs.json", jobs)
    if args.report is not None:
        from party_progression_check import verify
        for name in args.report or list(dict.fromkeys(j["preset"] for j in jobs)):
            if name not in sources:
                raise ValueError(f"Unknown case {name}")
            result = run("summary", folder, name)
            preflight(check)
            proof = verify(folder, name, archive, args.allow_changes)
            (folder / (name + ".verified.json")).write_text(json.dumps(proof) + "\n", "utf8")
            print(result.strip(), proof, flush=True)
        return
    end = args.stop if args.stop is not None else len(jobs)
    if not 0 <= args.start <= end <= len(jobs):
        raise ValueError("Invalid job range")
    total = sum((1 + len(j["omit"])) * j["count"] for j in jobs)
    print(f"Planned fights {total}, jobs {args.start}..{end-1} of {len(jobs)}", flush=True)
    for i in range(args.start, end):
        job = jobs[i]
        begin = time.monotonic()
        data = json.loads(run("runs", folder, i))
        same_or_new(folder / "runtime.json", {k: data[k] for k in ("version", "runtime")})
        status = dict(job=i, preset=job["preset"], iq=job["iq"], new=data["newRuns"],
                      checked=data["total"], seconds=round(time.monotonic() - begin, 2))
        with (folder / "progress.ndjson").open("a", encoding="utf8") as out:
            out.write(json.dumps(status) + "\n")
        if i == end - 1 or jobs[i+1]["preset"] != job["preset"] or i < 44:
            print(f'{i} {job["preset"]} IQ {job["iq"]}, {data["total"]} verified in {status["seconds"]} s',
                  flush=True)


if __name__ == "__main__":
    main()
