import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {has,effect,detach} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"

const check=(name,fn)=>test(name,{skip:!existsSync(packDirectory)},fn)
const move="legendary-move"
async function trial(name,key=move,props={}) {
    const c=power(await monster(name),key,{x:17,...props})
    const {actor,action,target,state,sim,roundStats}=c
    assert.ok(action,name+" "+key+" missing")
    assert.equal(action.actionSlot,"legendary")
    assert.equal(actor.legendaryActionsRemaining,3)
    state.options.showDebugRun=true
    actor.movementSpent=30
    actor.movementBonusFeet=30
    actor.diagonalSteps=3
    actor.turnSpellCast=null
    actor.actionSlotsRemaining=0
    actor.turnActionSpent=actor.bonusSpent=true
    actor.actions=actor.actions.filter(a=>a.actionSlot!=="legendary" || a===action)
    state.turn=null
    c.after=(who=target,n=.6)=>sim.resolveLegendaryActions(state,who,dice(n),roundStats)
    c.distance=()=>sim.distance(state,actor,target)
    return c
}

check("the vampire advances its speed, the Tarrasque half, even after an allied turn",async()=>{
    for(const [name,feet] of [["Vampire",30],["Tarrasque",20]]) {
        const ally=fighter("other","party",[],{start:true,position:{x:2,y:8,levelId:"base",elevation:0}})
        const {actor,action,distance,after,state}=await trial(name,move,{extra:[ally]})
        ally.engaged=true
        const before=distance()
        after(actor)
        assert.equal(distance(),before)
        after(ally)
        assert.equal(distance(),before-feet,name)
        assert.equal(actor.actionUses[action.name],1)
        assert.equal(actor.legendaryActionsRemaining,2)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.movementSpent,30)
        assert.equal(actor.movementBonusFeet,30)
        assert.equal(actor.diagonalSteps,3)
        assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
    }
})
check("a wall, grapple, adjacent opponent or lost sight do not waste a legendary move",async()=>{
    const wall={id:"stone",c:[500,0,500,1500],move:20,sight:0,sound:20,light:0}
    for (const key of ["wall","grappled","adjacent","hidden","noBudget"]) {
        const {actor,action,after,target}=await trial("Vampire",move,key==="wall"?{walls:[wall]}:{})
        if (key==="grappled") actor.conditions.push({id:key})
        if (key==="adjacent") target.position.x=2
        if (key==="hidden") target.hidden=true
        if (key==="noBudget") actor.legendaryActionsRemaining=0
        const before=actor.position
        after()
        assert.equal(actor.legendaryActionsRemaining,key==="noBudget"?0:3,key)
        assert.equal(actor.actionUses[action.name],undefined,key)
        assert.deepEqual(actor.position,before,key)
    }
})
check("a movement off turn provokes unless explicitly exempt and cannot spend the ordinary Disengage",async()=>{
    for (const name of ["Tarrasque","Vampire"]) {
        const guard=fighter("guard","enemy",[],{start:true,position:{x:0,y:2,levelId:"base",elevation:0}})
        const c=await trial(name,move,{extra:[guard]})
        const {state,actor,after}=c
        guard.engaged=true
        guard.actions=[attack(5)]
        guard.srd.kind="construct"
        actor.srd.features["cunning-action"]=true
        actor.bonusSpent=false
        // The guard sees the monster, but the monster cannot pick this hidden guard as its goal.
        guard.hidden=true
        actor.disengaged=true
        const before=actor.position.x
        after()
        assert.ok(actor.position.x>before,name)
        assert.equal(guard.reactionAvailable,name==="Vampire",name)
        assert.ok(!actor.bonusSpent && actor.disengaged)
        assert.equal(actor.legendaryActionsRemaining,2)
        assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
    }
})
check("without a snapshot legendary movement ends in melee, stops there and never spends a turn action",async()=>{
    const {state,actor,target,after}=await trial("Vampire",move,{x:6})
    state.world=null
    actor.actionSlotsRemaining=1
    actor.turnActionSpent=false
    after()
    assert.equal(actor.position.x,5)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(actor.legendaryActionsRemaining,2)
    after(target)
    assert.equal(actor.legendaryActionsRemaining,2)
})

const spell="legendary-cast",gaze="frightening-gaze",blind="blinding-gaze"
const slots=a=>Object.values(a.spellSlots).reduce((n,x)=>n+x.value,0)
function only(c,key) {
    const selected=c.actor.actions.find(a=>a.srd?.key===key)
    assert.ok(selected,key)
    c.actor.actions=[c.action,selected]
    return selected
}

check("lich casts a real ray outside its turn, spends one legendary point, no ordinary slot or action",async()=>{
    const c=await trial("Lich",spell,{x:8})
    const {actor,target,action,after,state}=c
    const ray=only(c,"ray-of-frost")
    assert.equal(action.legendaryCost,1)
    actor.actionSlotsRemaining=1
    actor.turnActionSpent=false
    const before=slots(actor)
    after()
    assert.ok(target.currentHP<target.maxHP)
    assert.ok(effect(target,"ray-of-frost"))
    assert.equal(actor.actionUses[ray.name],1)
    assert.equal(actor.actionUses[action.name],1)
    assert.ok(state.log.some(x=>x.includes(ray.name)))
    assert.equal(actor.legendaryActionsRemaining,2)
    assert.ok(actor.bonusSpent && !actor.turnActionSpent && !actor.turnSpellCast)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(slots(actor),before)
    after()
    after()
    after()
    assert.equal(actor.legendaryActionsRemaining,0)
    assert.equal(actor.actionUses[ray.name],3)
    assert.equal(target.srdEffects.filter(e=>e.key==="ray-of-frost").length,1)
    assert.equal(target.speed,20)
})
check("lich cannot exchange Cantrip for leveled, disabled, follow-up, reaction or occluded cast",async()=>{
    for(const kind of ["leveled","disabled","follow","reaction","wall"]) {
        const wall={id:"barrier",c:[500,0,500,1500],move:20,sight:20,sound:20,light:20}
        const c=await trial("Lich",spell,{x:8,walls:kind==="wall"?[wall]:[]})
        const cast=only(c,kind==="leveled"?"disintegrate":"ray-of-frost")
        if(kind==="disabled") cast.disabled=true
        if(kind==="follow") cast.srd.follow=true
        if(kind==="reaction") cast.actionSlot="reaction"
        c.after()
        assert.equal(c.actor.legendaryActionsRemaining,3,kind)
        assert.ok(!c.actor.actionUses[c.action.name])
        assert.equal(c.target.currentHP,c.target.maxHP)
    }
})
check("both sphinxes cast a prepared spell for three points and an actual slot, respecting concentration",async()=>{
    for (const name of ["Androsphinx","Gynosphinx"]) {
        const c=await trial(name,spell,{x:8})
        const {actor,target,action,after}=c
        const chosen=only(c,"banishment")
        target.saveBonuses.cha=-30
        target.concentration={id:"concentrating-enemy"}
        assert.equal(action.legendaryCost,3)
        const before=slots(actor)
        actor.legendaryActionsRemaining=2
        after()
        assert.equal(slots(actor),before)
        actor.legendaryActionsRemaining=3
        after()
        assert.equal(slots(actor),before-1,name)
        assert.equal(actor.legendaryActionsRemaining,0)
        assert.ok(actor.concentration && target.srdIsolated)
        assert.equal(actor.actionUses[chosen.name],1)
        assert.equal(actor.actionUses[action.name],1)
        assert.equal(actor.actionSlotsRemaining,0)
        c.sim.endConcentration(c.state,actor)
        assert.ok(!target.srdIsolated)
        actor.legendaryActionsRemaining=3
        for (const v of Object.values(actor.spellSlots)) v.value=0
        after()
        assert.equal(actor.legendaryActionsRemaining,3)
    }
})
check("Counterspell interrupts a legendary cast after both prices have been paid exactly once",async()=>{
    const c=await trial("Androsphinx",spell,{x:7,enemy:["counterspell"]})
    const {actor,target,after}=c
    const chosen=only(c,"flame-strike")
    target.abilityMods.int=20
    const before=slots(actor)
    after()
    assert.equal(actor.legendaryActionsRemaining,0)
    assert.equal(slots(actor),before-1)
    assert.equal(actor.actionUses[chosen.name],1)
    assert.equal(target.reactionAvailable,false)
    assert.equal(target.currentHP,target.maxHP)
})
check("the lich looks at one foe within ten feet and respects immunity after an initial or repeated save",async()=>{
    for(const initial of [false,true]) {
        const c=await trial("Lich",gaze,{x:6})
        const {actor,action,target,after}=c
        actor.actions=[action]
        assert.equal(action.saveDC,18)
        assert.equal(action.legendaryCost,2)
        target.saveBonuses.wis=initial?30:-30
        after()
        assert.equal(actor.legendaryActionsRemaining,3)
        target.position.x=3
        after()
        assert.equal(actor.legendaryActionsRemaining,1)
        assert.equal(has(target,"frightened"),!initial)
        if(!initial) {
            target.saveBonuses.wis=30
            c.next()
            srdEvent({...c,actor:target,roller:dice(.5)},"end")
            assert.ok(!has(target,"frightened"))
        }
        actor.legendaryActionsRemaining=3
        after()
        assert.equal(actor.legendaryActionsRemaining,3)
        c.state.round+=14400
        after()
        assert.equal(actor.legendaryActionsRemaining,1)
    }
})
check("solar needs mutual sight, never pays for an immune target, and blinds until restored",async()=>{
    const c=await trial("Solar",blind,{x:5})
    const {actor,action,target,after}=c
    actor.actions=[action]
    assert.equal(action.saveDC,15)
    assert.equal(action.legendaryCost,3)
    target.saveBonuses.con=-30
    actor.hidden=true
    after()
    assert.equal(actor.legendaryActionsRemaining,3)
    actor.hidden=false
    target.conditionImmunities.push("blinded")
    after()
    assert.equal(actor.legendaryActionsRemaining,3)
    target.conditionImmunities=[]
    after()
    assert.equal(actor.legendaryActionsRemaining,0)
    assert.ok(has(target,"blinded"))
    assert.equal(effect(target,blind).remaining,Infinity)
    detach(c,effect(target,blind))
    assert.ok(!has(target,"blinded"))
})

check("a legendary Mage Hand creates a normal follow-up action behind a closed door",async()=>{
    const gate={id:"door",door:1,ds:0,move:20,sight:20,light:20,c:[500,0,500,1500]}
    const c=await trial("Lich",spell,{x:12,walls:[gate]})
    const {actor,sim,state,after,roundStats}=c
    const original=only(c,"mage-hand")
    after()
    const hand=effect(actor,"mage-hand")
    assert.ok(hand)
    assert.equal(actor.legendaryActionsRemaining,2)
    assert.equal(original.actionSlot,"action")
    assert.equal(state.world.doors.get("door"),false)
    assert.equal(sim.immediateAction(state,actor),null)
    assert.ok(hand.follow.executable)
    after()
    assert.equal(actor.legendaryActionsRemaining,2)
    actor.actionSlotsRemaining=1
    actor.turnActionSpent=false
    state.srdTurn++
    assert.equal(sim.immediateAction(state,actor),hand.follow)
    assert.ok(sim.resolveTurnAction(state,actor,hand.follow,dice(.5),roundStats))
    assert.equal(state.world.doors.get("door"),true)
    assert.equal(actor.legendaryActionsRemaining,2)
    assert.equal(actor.actionSlotsRemaining,0)
})

check("a paralyzed foe still took a turn and the full lich profile can use a legendary cantrip afterward",async()=>{
    const c=power(await monster("Lich"),spell,{x:11})
    const {actor,target,state,sim,roundStats}=c
    target.conditions.push({id:"paralyzed"})
    assert.ok(sim.runTurn(state,target,dice(.6),roundStats))
    sim.resolveLegendaryActions(state,target,dice(.65),roundStats)
    assert.equal(actor.legendaryActionsRemaining,2)
    assert.ok(effect(target,"ray-of-frost"))
})
check("a surprised legend waits until its first turn has ended",async()=>{
    const c=await trial("Lich",spell,{x:9})
    const {actor,after,sim,state,roundStats}=c
    const ray=only(c,"ray-of-frost")
    actor.conditions.push({id:"surprised"})
    after()
    assert.equal(actor.legendaryActionsRemaining,3)
    sim.runTurn(state,actor,dice(.65),roundStats)
    assert.ok(!actor.actionUses[ray.name])
    after()
    assert.equal(actor.legendaryActionsRemaining,2)
})
check("a legendary move starts its own alternating diagonal budget",async()=>{
    const run=async n=>{
        const {actor,target,after}=await trial("Vampire",move,{x:12,diagonals:4})
        actor.diagonalSteps=n
        target.position.y=13
        actor.speed=5
        after()
        assert.equal(actor.diagonalSteps,n)
        return actor.position
    }
    assert.deepEqual(await run(1),await run(0))
})
