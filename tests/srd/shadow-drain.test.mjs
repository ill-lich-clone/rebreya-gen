import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {fighter} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {frameLabel} from "../../scripts/combat/replay-labels.mjs"
import {strengthScore} from "../../scripts/srd/giant-strength.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {attach,detach,effect,heal} from "../../scripts/srd/core.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {CombatantModel} from "../../scripts/combat-simulator.mjs"

const key="strength-drain", weaponId="2OUOBIN4TJDoL0sJ"
const adapt=d=>FoundryActorAdapter.fromActor(d,{team:"enemy"})
const action=(t,key)=>t.actions.find(a=>a.srd?.key===key)
const hit=(c,t=c.target,attack=c.action)=>c.sim.resolveAttackDamage(c.state,c.actor,t,attack,c.roller,c.roundStats)
async function battle(str=12){
    const c=await encounter("Shadow","Strength Drain")
    const t=c.target
    t.strength=t.srd.strength=str
    t.saveBonuses.str=t.abilityMods.str=Math.floor((str-10)/2)
    c.state.options.showDebugRun=true
    c.state.options.useDeathSaves=true
    c.roller.d20Result=()=>({value:17,rolls:[17]})
    return c
}
function restore(c,target=c.target){
    const mage=fighter("mage","party",["greater-restoration"],{position:{...target.position,y:target.position.y+1}})
    c.state.combatants.push(mage)
    const used=resolveSrdAction({...c,actor:mage,action:action(mage,"greater-restoration")})
    assert.equal(mage.spellSlots[5].value,used?1:2)
    c.state.combatants.pop()
    return used
}

check("only the original 2014 Shadow's actual hit carries Strength Drain, independent of language",async()=>{
    const d=await rawMonster("Shadow")
    const blade=d=>d.items.find(i=>i.id===weaponId)
    blade(d).name="Другое название"
    blade(d).system.description.value=""
    const pick=d=>adapt(d).actions.find(a=>a.sourceId===weaponId)
    const before=structuredClone(d)
    const a=pick(d)
    assert.ok(a.srd?.strengthDrain)
    assert.equal(a.damageFormula,"2d6 + 2")
    assert.deepEqual(d,before)
    for (const edit of [
        d=>d.system.source.rules="2024",
        d=>d._stats.compendiumSource="Compendium.other.monsters.Actor."+d.id,
        d=>d.id="notShadow",
        (d,i)=>i.system.source.rules="2024",
        (d,i)=>i._stats.compendiumSource="Compendium.other.weapons.Item."+weaponId,
        (d,i)=>i.system.identifier="other",
        (d,i,a)=>a._id="notOriginal",
        (d,i,a)=>a.activation.type="bonus",
        (d,i,a)=>a.disabled=true
    ]){
        const clone=structuredClone(d)
        edit(clone,blade(clone),blade(clone).system.activities.dnd5eactivity000)
        assert.ok(!pick(clone)?.srd?.strengthDrain,String(edit))
    }
})

check("a miss costs no d4, a hit and a critical drain once apiece despite damage immunity",async()=>{
    const c=await battle(15)
    const {target,roller}=c
    let d4=0,face=1
    const die=roller.die.bind(roller)
    roller.die=n=>{if(n!==4)return die(n);d4++;return 3}
    roller.d20Result=()=>({value:face,rolls:[face]})
    target.immunities=["necrotic"]
    hit(c)
    assert.equal(d4,0)
    face=17
    hit(c)
    assert.equal(strengthScore(target),12)
    assert.equal(target.currentHP,120)
    face=20
    hit(c)
    assert.equal(strengthScore(target),9)
    assert.equal(target.saveBonuses.str,-1)
    assert.equal(target.abilityMods.str,-1)
    assert.equal(d4,2)
    const events=c.state.events.filter(e=>e.type==="strengthDrain")
    assert.deepEqual(events.map(e=>[e.loss,e.strength]),[[3,12],[3,9]])
    assert.match(frameLabel(events[1]),/Сил.*9/)
})

check("a reaction hit lowers Strength through temporary HP, Greater Restoration removes all loss as one choice",async()=>{
    const c=await battle(10)
    const {actor,target,sim,state}=c
    target.tempHP=50
    sim.resolveOpportunityAttacks(state,target,target.position,{...target.position,x:0},c.roller,c.roundStats)
    assert.equal(strengthScore(target),9)
    assert.ok(!actor.reactionAvailable && target.currentHP===120)
    hit(c)
    assert.equal(target.strength,8)
    target.currentHP=100
    heal(c,target,10)
    assert.equal(target.strength,8)
    target.conditions.push({id:"exhaustion",level:1})
    assert.ok(restore(c))
    assert.ok(target.conditions.some(t=>t.id==="exhaustion"))
    assert.equal(target.strength,10)
    assert.equal(target.saveBonuses.str,0)
    target.conditions=[]
    assert.ok(!restore(c))
})

check("reaching zero Strength kills a living party member regardless of death saves and ends its concentration",async()=>{
    const c=await battle(1)
    const {state,target,actor}=c
    target.concentration={id:"old"}
    hit(c)
    assert.equal(target.strength,0)
    assert.ok(target.dead && target.lifeState==="dead" && target.currentHP===0)
    assert.equal(actor.kills,1)
    assert.equal(state.firstPartyDropRound,1)
    assert.equal(state.events.filter(e=>e.type==="death").length,1)
    assert.ok(!target.concentration && !target.deathFailures)
})

check("Death Ward prevents one lethal reduction, unless the same hit already spent it on damage",async()=>{
    for(const hp of [120,1]){
        const c=await battle(1)
        const {target}=c
        target.currentHP=hp
        const ward=attach({...c,actor:target},target,{key:"death-ward",remaining:20})
        hit(c)
        assert.ok(ward.removed && !effect(target,"death-ward"))
        assert.equal(target.dead,hp===1)
        if (hp===120){
            assert.equal(strengthScore(target),1)
            assert.equal(target.currentHP,114) // 2d6 + 2 at a fixed 0.2 rolls 2 + 2 + 2.
            hit(c)
            assert.ok(target.dead)
        }
    }
})

check("raw combatants and a separate repeat retain isolated scores",async()=>{
    const c=await battle()
    const input=new CombatantModel({id:"manual",team:"party",position:c.target.position,maxHP:40,AC:12})
    const t=input.cloneForRun()
    c.state.combatants[1]=t
    hit(c,t)
    assert.equal(strengthScore(t),9)
    assert.equal(t.abilityMods.str,-1)
    assert.equal(strengthScore(input.cloneForRun()),10)
    assert.equal(strengthScore(input),10)
})

check("draining one body never edits another and a hit breaking a form cannot drain the returned body",async()=>{
    const c=await battle(14)
    const t=c.target
    hit(c)
    const wild={...c,actor:t,key:"wild-shape",action:{id:"shape",name:"shape",srd:{key:"wild-shape"}}}
    assert.ok(transform(wild,t))
    const animal=strengthScore(t)
    t.tempHP=30
    hit(c)
    assert.equal(strengthScore(t),animal-1)
    detach(c,t.srdForm)
    assert.equal(strengthScore(t),13)
    assert.ok(transform(wild,t))
    t.currentHP=1
    t.tempHP=0
    hit(c)
    assert.ok(!t.srdForm)
    assert.equal(strengthScore(t),13)
    assert.ok(restore(c))
    assert.equal(strengthScore(t),14)
})
