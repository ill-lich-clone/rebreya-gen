import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {effect,detach} from "../../scripts/srd/core.mjs"
import {srdActionScore,srdTargets,srdEvent} from "../../scripts/srd/effects.mjs"
import {profileFor} from "../../scripts/srd/summon-catalog.mjs"

const key="animal-shapes",again="change-animal-shapes"
const pos=(x,y)=>({x,y,elevation:0,levelId:"base"})
const friend=(name,x,y,wis=4)=>fighter(name,"party",[],{position:pos(x,y),abilityMods:{wis,int:1,cha:2}})
const shape=t=>effect(t,key)
const command=t=>t.actions.find(a=>a.srd?.key===again)

function group({extra=[],one=friend("one",3,3),two=friend("two",6,3,2),scene={},self=false}={}) {
    const c=verticalScene([key],{x:15,extra:[one,two,...extra],...scene})
    const {actor,action,state,sim,roller,roundStats}=c
    actor.actionSlotsRemaining=1
    if(self) action.srd.formSelf=true
    const cast=(a=action)=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    const next=()=>{
        state.round++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        actor.bonusSpent=false
        actor.turnSpellCast={}
        srdEvent(c,"start")
    }
    return {...c,one,two,cast,next}
}
test("one spell can cover the caster and two allies with different legal forms and one shared concentration",()=>{
    const c=group({self:true}),{actor,one,two,action,sim,state}=c
    const original=actor.actions
    action.srd.formProfiles={one:"giant-scorpion",two:"wolf"}
    action.srd.formProfile="giant-owl"
    const wizard=one.abilityMods.wis
    assert.ok(c.cast())
    assert.equal(shape(actor)?.profile,"giant-owl")
    assert.equal(shape(one)?.profile,"giant-scorpion")
    assert.equal(shape(two)?.profile,"wolf")
    assert.ok(command(actor))
    for (const t of [actor,one,two]) {
        assert.equal(shape(t).concentrationId,actor.concentration.id)
        assert.equal(shape(t).remaining,14400)
        assert.ok(!t.actions.some(a=>a.tags.includes("spell")))
        const p=profileFor(shape(t).profile)
        assert.ok(p.cr<=4 && p.rank<=3)
        assert.ok(state.world.canPlace(t,t.position,state.combatants))
    }
    assert.equal(one.abilityMods.wis,wizard)
    assert.equal(two.abilityMods.wis,2)
    assert.equal(two.saveBonuses.wis,2)
    assert.equal(actor.spellSlots[8].value,1)
    detach(c,shape(actor))
    assert.ok(actor.concentration && command(actor))
    assert.equal(shape(one).profile,"giant-scorpion")
    sim.endConcentration(state,actor)
    assert.ok(!shape(one) && !shape(two))
    assert.ok(!command(actor))
    assert.deepEqual(actor.actions,original)
})

test("the caster must see willing recipients and does not automatically include themselves",()=>{
    const c=group(),{actor,one,two}=c
    one.srd.willing=false
    two.conditions.push({id:"invisible"})
    assert.equal(srdTargets(c).length,0)
    assert.ok(!c.cast())
    assert.equal(actor.spellSlots[8].value,2)
    c.action.srd.formSelf=true
    assert.ok(c.cast())
    assert.ok(shape(actor) && !shape(one) && !shape(two))
})

test("a different body can be ordered next turn without recasting or resetting the original HP and common timer",()=>{
    const c=group(),{actor,one,two,state,sim}=c
    one.currentHP=17
    two.currentHP=22
    assert.ok(c.cast())
    const follow=command(actor), concentration=actor.concentration
    assert.ok(follow)
    assert.ok(!c.cast(follow))
    const before=shape(one)
    c.next()
    assert.equal(srdActionScore({...c,action:follow}),0)
    one.currentHP=1
    assert.ok(srdActionScore({...c,action:follow})>0)
    assert.ok(c.cast(follow))
    assert.ok(actor.concentration===concentration)
    assert.equal(actor.spellSlots[8].value,1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(shape(one).remaining,14399)
    assert.equal(shape(two).remaining,14399)
    assert.equal(shape(two).profile,"brown-bear")
    assert.notEqual(shape(one).profile,"brown-bear")
    assert.equal(shape(one).original.currentHP,17)
    assert.ok(one.currentHP>1 && one.currentHP===one.maxHP)
    assert.ok(!before.removed)
    sim.endConcentration(state,actor)
    assert.equal(one.currentHP,17)
    assert.equal(two.currentHP,22)
    assert.ok(!command(actor))
    c.next()
    assert.ok(!c.cast(follow))
    assert.equal(actor.actionSlotsRemaining,1)
})

test("a wounded companion can fall out separately and the last restored actor ends the control action",()=>{
    const c=group(),{actor,one,two,sim,roundStats,state,target,roller}=c
    one.currentHP=8
    assert.ok(c.cast())
    const hit=t=>sim.applyDamage(state,target,t,{name:"impact",tags:[]},t.currentHP+3,roundStats,{roller})
    hit(one)
    assert.equal(one.currentHP,5)
    assert.ok(!shape(one))
    assert.ok(command(actor) && actor.concentration)
    hit(two)
    assert.ok(!command(actor) && !actor.concentration)
    assert.equal(actor.spellSlots[8].value,1)
})

test("the group skips forbidden profiles, respects reserved spaces and never bills for an empty selection",()=>{
    const c=group()
    c.action.srd.formProfiles={one:"giant-elk",two:"giant-ape"}
    assert.ok(!c.cast())
    assert.equal(c.actor.spellSlots[8].value,2)
    delete c.action.srd.formProfiles.two
    assert.ok(c.cast())
    assert.ok(!shape(c.one))
    assert.equal(shape(c.two).profile,"brown-bear")
    const crowded=group({one:friend("one",3,2),two:friend("two",5,2),scene:{walls:[
        {id:"left",c:[300,0,300,1500],sight:0,move:20},
        {id:"right",c:[600,0,600,1500],sight:0,move:20}]}})
    crowded.actor.position=pos(4,0)
    assert.ok(crowded.cast())
    for(const t of [crowded.one,crowded.two]) assert.ok(crowded.state.world.canPlace(t,t.position,crowded.state.combatants))
})

test("switching shapes in the air handles falling in the new body, with no free teleport or time extension",()=>{
    const c=group(),{one,actor}=c
    c.action.srd.formProfiles={one:"giant-owl",two:"giant-owl"}
    assert.ok(c.cast())
    const follow=command(actor)
    assert.ok(follow)
    one.position={...one.position,elevation:20}
    one.flying=true
    one.srdFlightFloor=0
    c.next()
    follow.srd.formProfiles={one:"brown-bear"}
    assert.ok(c.cast(follow))
    assert.equal(shape(one).profile,"brown-bear")
    assert.equal(one.position.elevation,0)
    assert.ok(one.currentHP<one.maxHP)
    assert.equal(shape(one).remaining,14399)
})

test("all group entries exist before a falling rat loses its form during the cast",()=>{
    const c=group(),{one,two,actor,action}=c
    one.currentHP=12
    one.flying=true
    one.position={...one.position,elevation:20}
    one.srdFlightFloor=0
    action.srd.formProfiles={one:"rat",two:"wolf"}
    assert.ok(c.cast())
    assert.equal(one.position.elevation,0)
    assert.ok(!shape(one))
    assert.ok(shape(two)?.profile==="wolf")
    assert.ok(actor.concentration && command(actor))
    assert.equal(actor.concentration.id,shape(two).concentrationId)
    c.sim.endConcentration(c.state,actor)
    assert.ok(!shape(two) && !command(actor))
})
