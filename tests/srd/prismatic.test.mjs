import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {srdTargets,srdActionScore} from "../../scripts/srd/targets.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {has} from "../../scripts/srd/core.mjs"

function spray(color) {
    const c=verticalScene(["prismatic-spray"])
    const {actor,action,target,roller,sim,state,roundStats}=c
    sim.chooseTargets=()=>[target]
    roller.die=n=>n===8 ? color : 1
    roller.d20=()=>1
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    const turn=(t,phase,roll=1)=>{
        state.srdTurn++
        roller.d20=()=>roll
        srdEvent({...c,actor:t},phase)
    }
    return {...c,turn}
}
test("violet waits for the caster's next start, clears blindness, and can banish the living target",()=>{
    for(const pass of [true,false]) {
        const {actor,target,turn,state}=spray(7)
        assert.ok(has(target,"blinded"))
        turn(target,"end",20)
        assert.ok(has(target,"blinded"))
        turn(actor,"start",pass?20:1)
        assert.ok(!has(target,"blinded"))
        assert.equal(!!target.srdIsolated,!pass)
        assert.equal(!!target.srdBanished,!pass)
        assert.equal(target.currentHP,120)
        assert.ok(!target.dead)
        assert.ok(![...state.srdEffects].some(e=>e.key==="prism-blind"))
    }
})

test("indigo counts non-consecutive Constitution saves and leaves petrification after the wall or caster expires",()=>{
    for(const final of [20,1]) {
        const {actor,target,turn}=spray(6)
        for(const n of [20,1,20,1]) turn(target,"end",n)
        assert.ok(has(target,"restrained"))
        turn(target,"end",final)
        assert.ok(!has(target,"restrained"))
        for(let i=0;i<12;i++) turn(actor,"start")
        assert.equal(has(target,"petrified"),final===1)
    }
})

const line=[[5.5,0],[5.5,12]]
function wall({path=line,x=8,config={},cast=true,before,...opts}={}) {
    const c=verticalScene(["prismatic-wall"],{x,...opts})
    const {actor,target,action,state,sim,roller,roundStats}=c
    Object.assign(action.srd,{wallPath:path,...config})
    before?.(c)
    const use=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    if (cast) assert.ok(use())
    const entry=state.srdZones?.find(e=>e.key==="prismatic-wall")
    const at=(x,y=2,elevation=0)=>({position:{...actor.position,x,y,elevation}})
    const phase=(t,name,feet)=>srdEvent({...c,actor:t,movedFeet:feet},name)
    const move=(t,x,z=0,feet=5)=>{
        t.position=at(x,2,z).position
        phase(t,"move",feet)
    }
    return {...c,use,entry,at,phase,move}
}

test("a prismatic wall crossing a creature fails after paying the slot and action, an invalid length before paying",()=>{
    const busy=wall({path:[[8,0],[8,10]]})
    assert.ok(!busy.entry)
    assert.equal(busy.actor.spellSlots[9].value,1)
    assert.equal(busy.actor.actionSlotsRemaining,0)
    const invalid=wall({cast:false,path:[[0,3],[20,3]]})
    assert.ok(!invalid.use())
    assert.equal(invalid.actor.spellSlots[9].value,2)
})

test("the luminous plane is opaque, has endpoints, can be avoided, and illuminates an otherwise dark scene",()=>{
    const {actor,state,at,entry}=wall()
    assert.ok(entry)
    assert.ok(!state.world.canSee(actor,at(10)))
    assert.ok(state.world.canSee(actor,at(5)))
    assert.ok(state.world.canSee(at(3,2,31),at(10,2,31)))
    assert.ok(state.world.canSee(at(2,14),at(10,14)))
    const dark=wall({globalLight:false,before({actor}){actor.senses={darkvision:60}}})
    assert.equal(dark.state.world.illumination(dark.at(15)),"bright")
    assert.equal(dark.state.world.illumination(dark.at(6,2,150)),"dim")
})

test("the halo blinds on approach and start only with sight and within twenty feet",()=>{
    const {actor,state,target,phase,move}=wall({x:11})
    phase(target,"start")
    assert.ok(!has(target,"blinded"))
    move(target,8)
    assert.ok(has(target,"blinded"))
    phase(actor,"start")
    assert.ok(!has(actor,"blinded"))
    const near=wall()
    near.phase(near.target,"start")
    assert.ok(has(near.target,"blinded"))
    const blocked=wall({walls:[{id:"screen",c:[700,0,700,1500],move:20,sight:20}],before({target}) {
        target.position.x=6
    }})
    blocked.move(blocked.target,9)
    blocked.phase(blocked.target,"start")
    assert.ok(!has(blocked.target,"blinded"))
})

test("only remaining layers apply on crossing with no harm to the caster, no damage on teleport or on the far side",()=>{
    const {actor,target,entry,move,state}=wall()
    move(actor,7)
    assert.equal(actor.currentHP,120)
    move(target,4,0,0)
    assert.equal(target.currentHP,120)
    move(target,8)
    assert.equal(target.currentHP,20)
    assert.ok(has(target,"restrained"))
    assert.ok(has(target,"blinded"))
    move(target,9)
    assert.equal(target.currentHP,20)
    assert.ok(!actor.concentration)
    assert.equal(entry.zone.prism.layer,1)
})

test("the 30-foot sphere has a clear interior and blocks vertical as well as horizontal rays to the outside",()=>{
    const {state,target,at,move}=wall({path:null,config:{wallShape:"sphere"}})
    assert.ok(state.world.canSee(target,at(9)))
    assert.ok(!state.world.canSee(target,at(13)))
    assert.ok(!state.world.canSee(target,at(8,2,25)))
    move(target,8,25,25)
    assert.equal(target.currentHP,20)
})

test("a reach attempt through the plane triggers the layers even on a miss, normal and magical shots and spells are blocked",()=>{
    const {actor,target,sim,roller,state,roundStats,entry,move}=wall({x:6,before({actor}) {
        actor.position.x=5
    }})
    target.senses={blindsight:60}
    actor.AC=60
    const melee=attack(5),mundane=attack(),magic=attack(),spell=attack()
    magic.tags.push("magical")
    spell.tags.push("spell")
    for(const action of [mundane,magic,spell]) assert.ok(!sim.canTarget(state,target,actor,action))
    assert.ok(sim.canTarget(state,target,actor,melee))
    roller.d20=()=>1
    sim.resolveAttackDamage(state,target,actor,melee,roller,roundStats)
    assert.equal(target.currentHP,20)
    assert.equal(actor.currentHP,120)
})

const breakers=["cone-of-cold","gust-of-wind","disintegrate","passwall","fireball","daylight","dispel-magic"]
function assault(options={}) {
    const c=wall({enemy:breakers,x:10,...options})
    const {state,actor,target,roller,sim,roundStats,entry}=c
    const act=(key,explicit=true)=>{
        const action=target.actions.find(a=>a.srd?.key===key)
        action.srd.effectId=explicit?entry.id:undefined
        target.actionSlotsRemaining=1
        target.actionSpent=false
        state.srdTurn++
        state.turn={actor:target}
        return sim.resolveTurnAction(state,target,action,roller,roundStats)
    }
    const check=(key)=>{
        const action=target.actions.find(a=>a.srd?.key===key)
        const ctx={...c,actor:target,action}
        return [srdTargets(ctx).length,srdActionScore(ctx)]
    }
    return {...c,act,check}
}
test("each color is defeated by its own spell, in order, with exactly one payment per attempt",()=>{
    const {act,check,entry,state,actor,target,roller,sim}=assault()
    const normal=attack(),magic=attack(),spell=attack()
    magic.tags.push("magical")
    spell.tags.push("spell")
    target.senses={blindsight:60}
    assert.ok(!act("dispel-magic"))
    assert.equal(target.spellSlots[3].value,2)
    assert.ok(!act("fireball"))
    assert.equal(target.spellSlots[3].value,2)
    assert.ok(check("cone-of-cold")[1]>0)
    for (const [index,key] of breakers.entries()) {
        roller.roll=formula=>formula.includes("40")?65:35
        const slot=target.actions.find(a=>a.srd?.key===key).spellLevel
        if (!target.spellSlots[slot].value) target.spellSlots[slot].value=1
        const before=target.spellSlots[slot].value
        assert.ok(act(key,index!==0),key)
        assert.equal(target.spellSlots[slot].value,before-1,key)
        if (index===6) break
        assert.equal(entry.zone.prism.layer,index+2,key)
        assert.ok(simTarget(normal))
        assert.equal(simTarget(magic),index>=1,key)
        assert.equal(simTarget(spell),index>=5,key)
    }
    function simTarget(action) {return sim.canTarget(state,target,actor,action)}
    assert.ok(!state.srdZones.includes(entry))
    assert.ok(state.world.canSee(actor,target))
})
test("underpowered cold consumes a spell but does not weaken red, strong scene wind takes orange once exposed",()=>{
    const {target,entry,act,roller}=assault({flags:{"rebreya-gen":{wind:{mph:30}}}})
    roller.roll=()=>24
    assert.ok(act("cone-of-cold"))
    assert.equal(entry.zone.prism.layer,1)
    assert.equal(target.spellSlots[5].value,1)
    roller.roll=()=>25
    assert.ok(act("cone-of-cold"))
    assert.equal(entry.zone.prism.layer,3)
    assert.equal(target.spellSlots[5].value,0)
})

test("passing the violet save does not remove blindness from the separate glare",()=>{
    const {actor,target,phase,move,roller,state}=wall()
    phase(target,"start")
    move(target,4)
    assert.ok(has(target,"blinded"))
    state.srdTurn++
    roller.d20=()=>20
    phase(actor,"start")
    assert.ok(!target.srdBanished)
    assert.ok(has(target,"blinded"))
    for(let n=0;n<9;n++) {
        state.srdTurn++
        phase(actor,"start")
    }
    assert.ok(!has(target,"blinded"))
})

test("when a violet victim moves just before the caster's turn, the save still fires in normal initiative order",()=>{
    const {actor,target,phase,move,roller}=wall()
    move(target,4)
    roller.d20=()=>1
    phase(actor,"start")
    assert.ok(target.srdBanished)
})
