import test from "node:test"
import assert from "node:assert/strict"
import {fighter,setup} from "./duel.mjs"
import {attack,verticalScene} from "./vertical-scene.mjs"
import {applyCondition,effect,refreshSilence} from "../../scripts/srd/core.mjs"
import {srdTargets,srdActionScore,resolveSrdAction,srdEvent} from "../../scripts/srd/effects.mjs"

const key="countercharm"
const pos=x=>({x,y:2,elevation:0,levelId:"base"})
const ally=(x=3,keys=[])=>fighter("friend","party",keys,{position:pos(x),start:true})
function room(opts={}) {
    const friend=ally()
    const ctx=verticalScene([key],{extra:[friend],...opts})
    return {...ctx,friend}
}
function protectedSave(c,actor,id="fear",extra={}) {
    const mode={}
    const action=typeof id==="string"?{srd:{key:id}}:id
    srdEvent({...c,actor},"saveMode",{mode,action,ability:"wis",caster:c.target,...extra})
    return !!mode.advantage
}

test("Countercharm AI skips harmless opponents, hidden threats and inaudible requests for aid",()=>{
    const c=room()
    const {actor,target,friend,state}=c
    assert.equal(srdActionScore(c),0)
    assert.deepEqual(srdTargets(c),[actor],"a voluntary performance is legal")
    friend.conditions.push({id:"frightened"})
    assert.equal(srdActionScore(c),0)
    friend.conditions[0].endSave={ability:"wis",dc:16}
    assert.ok(srdActionScore(c)>0)
    friend.conditions.push({id:"deafened"})
    assert.equal(srdActionScore(c),0)
    friend.conditions.length=0
    const spell=fighter("other","enemy",["hypnotic-pattern"]).actions.find(a=>a.srd?.key==="hypnotic-pattern")
    target.actions.push(spell)
    assert.ok(srdActionScore(c)>0)
    target.hidden=true
    assert.equal(srdActionScore(c),0)
    target.hidden=false
    target.engaged=false
    assert.equal(srdActionScore(c),0)
    target.engaged=true
    spell.disabled=true
    assert.equal(srdActionScore(c),0)
    spell.disabled=false
    state.options.useAdvantage=false
    assert.equal(srdActionScore(c),0)
    assert.ok(resolveSrdAction(c))
    assert.equal(protectedSave(c,friend),false)
})

test("Countercharm follows sound across an opaque door, distance and deafness at the time of the save",()=>{
    const gate={id:"gate",c:[300,0,300,1500],door:1,ds:0,move:20,sight:20,light:20,sound:20}
    const c=room({walls:[gate]})
    const {actor,friend,target,state,sim,roller,roundStats}=c
    const move=x=>{friend.position=pos(x);sim.moved(state,friend,roller,roundStats,5)}
    const original=structuredClone(state.scene)
    assert.ok(resolveSrdAction(c))
    assert.equal(protectedSave(c,friend),false)
    assert.ok(state.world.door("gate",true,actor,state.combatants,30))
    assert.ok(protectedSave(c,friend))
    assert.equal(protectedSave(c,target),false)
    move(7)
    assert.ok(protectedSave(c,friend,"hypnotic-pattern"))
    move(8)
    assert.equal(protectedSave(c,friend),false)
    move(6)
    friend.conditions.push({id:"deafened"})
    assert.equal(protectedSave(c,friend),false)
    friend.conditions.pop()
    actor.conditions.push({id:"deafened"})
    assert.equal(protectedSave(c,actor),false)
    assert.ok(protectedSave(c,friend))
    assert.ok(state.world.door("gate",false,actor,state.combatants,30))
    assert.equal(protectedSave(c,friend),false)
    assert.deepEqual(state.scene,original)
})

test("Countercharm covers both sorts of saves and their repetitions until the end of the next turn",()=>{
    const c=room()
    const {actor,friend,sim,state,roller}=c
    assert.ok(resolveSrdAction(c))
    assert.ok(effect(actor,key))
    assert.equal(effect(friend,key),undefined)
    assert.ok(actor.turnActionSpent)
    assert.ok(protectedSave(c,actor,"charm-person"))
    assert.ok(protectedSave(c,friend,{conditionPayload:{id:"charmed"}}))
    assert.ok(protectedSave(c,friend,{srd:{control:"frightened"}}))
    assert.equal(protectedSave(c,friend,"hold-person"),false)
    const rolls=[]
    roller.d20=m=>{rolls.push(!!m.advantage);return 16}
    for(const id of ["charmed","frightened","restrained"]) {
        sim.endConditionSave(state,friend,{id,endSave:{ability:"wis",dc:12}},roller)
    }
    assert.deepEqual(rolls,[true,true,false])
    srdEvent(c,"end")
    srdEvent({...c,actor:friend},"start")
    srdEvent({...c,actor:friend},"end")
    srdEvent(c,"start")
    assert.ok(protectedSave(c,friend))
    srdEvent(c,"end")
    assert.equal(protectedSave(c,friend),false)
    assert.equal(effect(actor,key),undefined)
    assert.ok(!state.srdCountercharms?.size)
})

test("Countercharm ends permanently if the bard is silenced, incapacitated or drops to zero",()=>{
    for(const how of ["zone","move","stunned","paralyzed","silenced","zero"]) {
        const c=room()
        const {actor,friend,sim,state,target,roller,roundStats}=c
        assert.ok(resolveSrdAction(c))
        assert.ok(protectedSave(c,friend))
        if(how==="zone" || how==="move") {
            state.srdZones=[{key:"silence",actor:target,zone:{kind:"silence",position:pos(how==="zone"?1:2),radius:1}}]
            if(how==="move") {
                actor.position=pos(2)
                sim.moved(state,actor,roller,roundStats,5)
            } else refreshSilence(state)
            assert.ok(actor.srdSilenced)
            assert.deepEqual(srdTargets(c),[])
            state.srdZones=[]
            refreshSilence(state)
        } else if(how==="zero") {
            sim.applyDamage(state,target,actor,attack(),actor.currentHP,roundStats,{roller})
            assert.equal(actor.currentHP,0)
            actor.currentHP=5
            actor.lifeState="active"
        } else {
            assert.ok(applyCondition({...c,actor:target},actor,how,attack()))
            actor.conditions.length=0
        }
        assert.equal(protectedSave(c,friend),false,how)
        assert.equal(effect(actor,key),undefined,how)
        assert.ok(!state.srdCountercharms?.size)
    }
})

test("Overlapping performances have independent sources, restrained bards can still sing",()=>{
    const other=ally(4,[key])
    const friend=ally()
    friend.id="listener"
    const c=setup([key],[],[other,friend])
    const {actor,target}=c
    assert.ok(resolveSrdAction(c))
    assert.ok(resolveSrdAction({...c,actor:other,action:other.actions.find(a=>a.srd?.key===key)}))
    for(const [who,id] of [[actor,"incapacitated"],[other,"restrained"]])
        assert.ok(applyCondition({...c,actor:target},who,id,attack()))
    assert.ok(protectedSave(c,friend))
    assert.ok(applyCondition({...c,actor:target},other,"incapacitated",attack()))
    assert.equal(protectedSave(c,friend),false)
})

test("Countercharm does not anticipate a charm that cannot affect anyone present",()=>{
    const c=room({enemy:["animal-friendship"]})
    c.actor.srd.kind=c.friend.srd.kind="humanoid"
    assert.equal(srdActionScore(c),0)
    c.friend.srd.kind="beast"
    c.friend.abilityMods.int=-4
    assert.ok(srdActionScore(c)>0)
    c.friend.position=pos(12)
    assert.equal(srdActionScore(c),0)
})
