import test from "node:test"
import {execFileSync} from "node:child_process"
import assert from "node:assert/strict"

const policy=script=>execFileSync("python",["-B","-S","-X","utf8","-c",
    "from tools.combat_limits import require_memory, verify_job, node_options\n"+script],
    {encoding:"utf8",windowsHide:true}).trim()

test("combat checks require 5 GiB of both available physical memory and commit",()=>{
    assert.equal(policy(`
floor=5*1024**3
require_memory(floor,floor)
for free in ((floor-1,floor+1),(floor+1,floor-1)):
    try: require_memory(*free)
    except RuntimeError: print("x",end="")
`),"xx")
})
test("limits must cover this process and its children with both CPU and memory enforced",()=>{
    assert.equal(policy(`
cap=192*1024**2
ok=(True,(5,200),0x2200,cap)
verify_job(*ok)
for index,value in ((0,False),(1,(1,200)),(1,(5,2400)),(2,0x2000),
                    (2,0x200),(2,0x2a00),(2,0x3200),(3,cap+1)):
    bad=list(ok)
    bad[index]=value
    try: verify_job(*bad)
    except RuntimeError: print("x",end="")
`),"xxxxxxxx")
})
test("all Node probes share a small heap and one V8 worker",()=>{
    assert.deepEqual(policy("print(*node_options())").split(" "),
        ["node","--v8-pool-size=1","--max-old-space-size=80","--max-semi-space-size=2"])
})

test("an explicit local 8 percent cap still requires exact readback without weakening the default",()=>{
    assert.equal(policy(`
from tools.combat_limits import cpu_rate
cap=192*1024**2
assert cpu_rate()==(5,200)
assert cpu_rate("8")== (5,800)
verify_job(True,(5,800),0x2200,cap,"8")
for value in ("0","1","8.0","9","25","101",""):
    try: cpu_rate(value)
    except RuntimeError: print("x",end="")
for cpu in ((5,200),(1,800),(5,900),(5,2500)):
    try: verify_job(True,cpu,0x2200,cap,"8")
    except RuntimeError: print("x",end="")
try: verify_job(True,(5,800),0x2200,cap)
except RuntimeError: print("x",end="")
`),"xxxxxxxxxxxx")
})
