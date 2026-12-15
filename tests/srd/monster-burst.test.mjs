import test from "node:test"
import assert from "node:assert/strict"
import {power,dice} from "./monster-powers-fixture.mjs"
import {prepare} from "./summon-fixture.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {has,effect,detach} from "../../scripts/srd/core.mjs"
import {attack} from "./vertical-scene.mjs"

function burst(key,save=false,options={}) {
    const c=power(key,"",{x:2,...options})
    const {actor,target,state,sim,roundStats}=c
    state.options.useDeathSaves=false
    actor.team="enemy"
    target.team="party"
    target.saveBonuses={dex:save?30:-30,con:save?30:-30}
    const die=()=>sim.applyDamage(state,target,actor,attack(5),100,roundStats,{roller:dice(.6)})
    return {...c,die}
}

test("death bursts use each mephit's damage type and save rule, with one roll and no damage through a wall",()=>{
    for(const [key,loss,half] of [["steam-mephit",5,0],["ice-mephit",5,2],["magma-mephit",8,4],["magmin",8,4]]) {
        const c=burst(key)
        c.die()
        assert.equal(c.actor.dead,true)
        assert.equal(120-c.target.currentHP,loss,key)
        srdEvent(c,"drop")
        assert.equal(120-c.target.currentHP,loss,"same death")
        const b=burst(key,true)
        b.die()
        assert.equal(120-b.target.currentHP,half,key)
    }
    const wall=burst("magmin",false,{x:3,walls:[{id:"w",c:[250,0,250,1500],move:1,sight:1,light:1,sound:1}]})
    wall.die()
    assert.equal(wall.target.currentHP,120)
    const c=burst("ice-mephit",false,{x:3})
    c.die()
    assert.equal(c.target.currentHP,120)
    const resistant=burst("ice-mephit")
    resistant.target.resistances=["slashing"]
    resistant.die()
    assert.equal(resistant.target.currentHP,118)
    const immune=burst("steam-mephit")
    immune.target.immunities=["fire"]
    immune.die()
    assert.equal(immune.target.currentHP,120)
})

test("a magmin's blast can hit allies, ignite loose objects and trigger another burst without recursion",()=>{
    const c=burst("magmin",false,{x:3})
    const b=burst("ice-mephit")
    const other=b.actor
    other.id="mephit"
    other.position.x=2
    other.currentHP=1
    other.saveBonuses={dex:-50}
    c.state.combatants.push(other)
    c.state.world.setTokens(c.state.combatants)
    const object={id:"book",position:{...other.position},flammable:true}
    c.state.srdObjects=[object,{...object,id:"pack",carried:true}]
    c.die()
    assert.ok(object.burning)
    assert.ok(!c.state.srdObjects[1].burning)
    assert.ok(other.dead)
    assert.equal(120-c.target.currentHP,13)
    assert.equal(c.actor.kills,1)
})

test("dust from a dead mephit blinds and allows a repeat Constitution save at the end of the victim's turn",()=>{
    const c=burst("dust-mephit")
    c.die()
    const {state,target}=c
    assert.ok(has(target,"blinded"))
    assert.equal(target.currentHP,120)
    state.srdTurn++
    target.saveBonuses.con=30
    srdEvent({...c,actor:target,roller:dice(.6)},"end")
    assert.ok(!has(target,"blinded"))
})

test("a summoned ice mephit bursts when killed but never on ordinary dismissal",()=>{
    for (const killed of [false,true]) {
        const c=prepare("conjure-minor-elementals",{profile:"ice-mephit",count:1,scene:{x:7}})
        assert.ok(c.finish())
        const member=c.party()[0]
        const {target,sim,state,roundStats}=c
        assert.ok(member && sim.distance(state,member,target)<=5)
        target.saveBonuses.dex=-50
        if (killed) sim.applyDamage(state,target,member,attack(5),100,roundStats,{roller:dice(.6)})
        else detach(c,member.srdCommand)
        assert.equal(member.excluded,true)
        assert.equal(120-target.currentHP,killed?5:0)
    }
})

test("heated bodies punish a close melee hit once, including absorbed hits, but not a miss or ranged attack",()=>{
    for(const [kind,loss] of [["azer-sentinel",7],["salamander",8],["fire-elemental",7]]) {
        const c=power(kind,"",{x:4})
        const {actor,target,sim,state,roundStats}=c
        target.position.x=1+actor.size.width
        actor.tempHP=60
        const blade=attack(5)
        sim.resolveAttackDamage(state,target,actor,blade,dice(.6),roundStats)
        assert.equal(120-target.currentHP,loss,kind)
        sim.resolveAttackDamage(state,target,actor,blade,dice(.01),roundStats)
        sim.resolveAttackDamage(state,target,actor,attack(),dice(.6),roundStats)
        target.position.x++
        sim.resolveAttackDamage(state,target,actor,attack(10),dice(.6),roundStats)
        assert.equal(120-target.currentHP,loss)
    }
})
