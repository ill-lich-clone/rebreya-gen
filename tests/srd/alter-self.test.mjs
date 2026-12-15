import assert from "node:assert/strict"
import test from "node:test"
import {setup,item} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {resolveSrdAction,srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"
import {detach,effect} from "../../scripts/srd/core.mjs"
import {monkAttack} from "../../scripts/srd/monk.mjs"
import {aquaticRespiration} from "../../scripts/scene/water.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"

const key="alter-self",invocation="master-of-myriad-forms"
const lake={id:"lake",flags:{"rebreya-gen":{water:{depth:40,surface:10}}},shapes:[{type:"rectangle",x:600,y:0,width:1700,height:1400}]}
const natural=a=>a.actions.find(t=>t.id.endsWith("-natural"))
const change=a=>a.actions.find(t=>t.srd?.key===key && t.srd.follow)
function trial({mode,grant=key,water=false}={}) {
    const c=verticalScene([grant],{x:9,regions:[lake]})
    const {sim,state,actor,roller,roundStats}=c
    if (mode) c.action.srd.alterMode=mode
    const move=wet=>actor.position={...actor.position,x:wet?7:2}
    if (water) move(true)
    const reset=()=>{
        actor.turnSpellCast=null
        actor.turnActionSpent=actor.bonusSpent=false
        actor.actionSlotsRemaining=1
    }
    reset()
    const cast=(action=c.action)=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    const next=()=>{reset();state.round++;state.srdTurn++}
    return {...c,cast,move,next}
}
test("ordinary casting and at-will invocation create one ongoing link, changing modes is an action without a second cast",()=>{
    for(const grant of [key,invocation]){
        const c=trial({grant}),a=c.actor
        const slots=a.spellSlots[2].value
        assert.ok(c.cast())
        assert.equal(a.spellSlots[2].value,slots-Number(grant===key))
        assert.equal(a.actionSlotsRemaining,0)
        const initial=natural(a),link=effect(a,key),control=change(a),concentration=a.concentration
        assert.ok(control?.executable)
        assert.equal(control.actionSlot,"action")
        assert.equal(link.remaining,600)
        assert.equal(control.consumesSpellSlot,false)
        assert.ok(!control.tags.includes("spell"))
        assert.ok(initial)
        link.remaining=381
        c.move(true)
        c.next()
        a.srdSilenced=true
        a.srdBreath={out:true}
        const before=structuredClone(a.spellSlots)
        assert.ok(c.cast(control))
        assert.equal(a.actionSlotsRemaining,0)
        assert.ok(!a.bonusSpent)
        assert.ok(aquaticRespiration(a))
        assert.equal(a.srdBreath,undefined)
        assert.equal(a.movement.swim,a.movement.walk)
        assert.ok(!natural(a))
        assert.ok(effect(a,key)===link && a.concentration===concentration)
        assert.equal(link.remaining,381)
        assert.deepEqual(a.spellSlots,before)
        c.next()
        assert.equal(srdTargets({...c,action:control}).length,0)
        assert.ok(!c.cast(control))
        assert.equal(a.actionSlotsRemaining,1)
        c.move(false)
        assert.ok(c.cast(control))
        assert.ok(!aquaticRespiration(a))
        assert.ok(!a.movement.swim)
        assert.equal(a.actions.filter(t=>t.id===initial.id).length,1)
        assert.ok(a.concentration===concentration)
        assert.deepEqual(a.spellSlots,before)
        c.sim.endConcentration(c.state,a)
        assert.ok(!natural(a) && !change(a))
        c.next()
        assert.ok(!c.cast(control))
        assert.equal(a.actionSlotsRemaining,1)
    }
})
test("all natural weapon choices keep attack count, proficiency and typed magical damage",()=>{
    for(const mode of ["piercing","bludgeoning","slashing"]){
        const c=trial({mode}),a=c.actor
        a.srd.unarmedAttacks=3
        a.abilityMods.str=-2
        assert.ok(c.cast())
        const strike=natural(a)
        assert.equal(strike.attackBonus,a.proficiencyBonus-1)
        assert.equal(strike.attackCount,3)
        assert.ok(strike.tags.includes("magicWeapon") && strike.tags.includes("unarmed"))
        for(const p of strike.attacks) {
            assert.equal(p.damageParts[0].formula,"1d6-1")
            assert.equal(p.damageParts[0].type,mode)
        }
        c.target.srd.magicBypass={dr:true}
        c.target.resistances=[mode]
        c.target.position={...a.position,x:2}
        c.roller.d20Result=()=>({value:18,rolls:[18]})
        const hp=c.target.currentHP
        c.sim.resolveAttackDamage(c.state,a,c.target,strike,c.roller,c.roundStats,strike.attacks[0])
        assert.equal(hp-c.target.currentHP,1)
    }
})
test("martial arts and the monk's additional blows retain the larger die and the spell bonus",()=>{
    const c=trial({mode:"piercing"}),a=c.actor
    a.srd.martialArts=true
    a.srd.classes.monk=11
    a.abilityMods.dex=4
    assert.ok(c.cast())
    const primary=natural(a)
    assert.equal(primary.attackBonus,a.proficiencyBonus+5)
    assert.equal(primary.attacks[0].damageParts[0].formula,"1d8+5")
    for(const k of ["martial-arts","flurry-of-blows"]){
        const bonus=monkAttack({...c,key:k,action:{id:k}})
        assert.equal(bonus.attackBonus,primary.attackBonus)
        assert.equal(bonus.damageType,"piercing")
        assert.equal(bonus.damageParts[0].formula,"1d8+5")
        assert.ok(bonus.tags.includes("magicWeapon"))
    }
})
test("cosmetic changes grant no combat, movement or social status bonus and a real mode switch costs an action",()=>{
    const c=trial({mode:"appearance"}),a=c.actor
    const original=JSON.stringify([a.abilityMods,a.AC,a.movement,a.team,a.srd.sizeRank,a.conditions,a.size])
    assert.equal(srdActionScore(c),0)
    assert.ok(c.cast())
    assert.ok(!natural(a) && !aquaticRespiration(a))
    assert.equal(JSON.stringify([a.abilityMods,a.AC,a.movement,a.team,a.srd.sizeRank,a.conditions,a.size]),original)
    const follow=change(a)
    c.next()
    follow.srd.alterMode="bludgeoning"
    assert.ok(c.cast(follow))
    assert.equal(natural(a).damageType,"bludgeoning")
    assert.equal(a.actionSlotsRemaining,0)
    c.next()
    follow.srd.alterMode="appearance"
    assert.ok(c.cast(follow))
    assert.equal(a.actionSlotsRemaining,0)
    assert.ok(!natural(a) && !aquaticRespiration(a))
})
test("aquatic adaptation preserves better innate swimming and an independent source of breathing",()=>{
    const c=trial({mode:"aquatic"}),a=c.actor
    a.srd.aquatic=true
    a.movement.swim=55
    assert.ok(c.cast())
    assert.ok(!natural(a))
    assert.equal(a.movement.swim,55)
    c.next()
    const control=change(a)
    control.srd.alterMode="slashing"
    assert.ok(c.cast(control))
    assert.ok(aquaticRespiration(a))
    assert.equal(a.movement.swim,55)
    c.sim.endConcentration(c.state,a)
    assert.ok(aquaticRespiration(a))
    assert.equal(a.movement.swim,55)
})
test("invalid declarations, stale links and changing another character's copy are rejected before payment",()=>{
    const c=trial({mode:"fire"}),a=c.actor
    a.hidden=true
    a.concentration={id:"preserve"}
    assert.ok(!c.cast())
    assert.equal(a.concentration.id,"preserve")
    assert.equal(a.actionSlotsRemaining,1)
    assert.equal(a.spellSlots[2].value,2)
    assert.ok(a.hidden)
    c.action.srd.alterMode="slashing"
    assert.ok(c.cast())
    c.next()
    c.move(true)
    const other=trial()
    assert.ok(other.cast())
    for (const link of [change(other.actor),new CombatActionModel(change(a))]) {
        assert.ok(!c.cast(link))
        assert.equal(a.actionSlotsRemaining,1)
    }
})
test("AI dives and returns to natural weapons without cycling or recasting",()=>{
    const c=trial(),{sim,state,actor,roller,roundStats}=c
    assert.ok(c.cast())
    const id=actor.concentration.id
    c.move(true)
    c.next()
    sim.runTurn(state,actor,roller,roundStats)
    assert.ok(aquaticRespiration(actor))
    assert.equal(actor.concentration.id,id)
    c.next()
    assert.equal(srdActionScore({...c,action:change(actor)}),0)
    c.move(false)
    c.target.position={...actor.position,x:3}
    assert.ok(srdActionScore({...c,action:change(actor)})>0)
    sim.runTurn(state,actor,roller,roundStats)
    assert.ok(natural(actor))
    assert.equal(actor.concentration.id,id)
    assert.equal(actor.spellSlots[2].value,1)
})
test("a different body cannot use or resurrect expired controls",()=>{
    const c=setup([key]),{actor,target,sim,state}=c
    assert.ok(resolveSrdAction(c))
    const control=change(actor)
    assert.ok(control)
    const ctx={...c,key:"polymorph",actor:target,rule:{rounds:10},action:{id:"shape",name:"shape",spellLevel:4,tags:["spell"],srd:{key:"polymorph"}}}
    assert.ok(transform(ctx,actor))
    assert.ok(!actor.actions.includes(control))
    sim.endConcentration(state,actor)
    detach(c,actor.srdForm)
    assert.ok(!change(actor) && !natural(actor))
})

test("a spell check cannot pass with a label, a missing natural attack or a failed change of mode",async()=>{
    const {testEncounter,snapshot,outcomes,expectedOutcome,trigger}=await import("../../tools/combat-spell-checks.mjs")
    const {actor,action}=setup([key])
    const c=testEncounter(actor,action,key),before=snapshot(c)
    assert.equal(expectedOutcome(key),"effect")
    const hp=c.target.currentHP
    assert.ok(trigger(c,[],{}))
    assert.ok(c.target.currentHP<hp)
    const e=effect(actor,key)
    assert.ok(e?.aquatic)
    assert.ok(outcomes(c,before).includes("effect"))
    const saved=actor.movement.swim
    actor.movement.swim=0
    assert.ok(!outcomes(c,before).includes("effect"))
    actor.movement.swim=saved
    e.aquatic=false
    assert.ok(!outcomes(c,before).includes("effect"))
    const second=trial()
    const raw=second.sim.resolveTurnAction.bind(second.sim)
    second.sim.resolveTurnAction=(...args)=>{
        const ok=raw(...args)
        second.actor.actions=second.actor.actions.filter(a=>!a.tags.includes("unarmed"))
        return ok
    }
    assert.ok(!trigger({...second,key},[],{}))
})

test("a queued natural strike is invalid before payment and before rolling after a change, even if the same type returns",()=>{
    const c=trial(),a=c.actor
    assert.ok(c.cast())
    const old=natural(a)
    c.next()
    change(a).srd.alterMode="aquatic"
    assert.ok(c.cast(change(a)))
    for (const mode of ["aquatic","slashing"]){
        c.next()
        if (mode==="slashing") {
            change(a).srd.alterMode="slashing"
            assert.ok(c.cast(change(a)))
            c.next()
            assert.ok(natural(a)!==old)
        }
        c.target.position={...a.position,x:2}
        a.hidden=true
        assert.equal(c.sim.isActionAvailable(old,c.state.options,a),false)
        assert.ok(!c.cast(old))
        assert.ok(a.hidden)
        assert.equal(a.actionSlotsRemaining,1)
        c.roller.d20Result=()=>{throw Error("rolled a stale strike")}
        assert.equal(c.sim.resolveAttackDamage(c.state,a,c.target,old,c.roller,c.roundStats,old.attacks[0]),false)
    }
})
test("a concentration loss on the first hit leaves only an ordinary second strike, including Flurry of Blows",()=>{
    for(const flurry of [true,false]){
        const c=setup([key,...(flurry?["flurry-of-blows",item("monks-focus",{uses:{max:4,spent:0}})]:[])],["fire-shield"])
        const {actor:a,target:t,sim,state,roller,roundStats}=c
        a.srd.unarmedAttacks=2
        a.saveBonuses.con=-20
        a.actionSlotsRemaining=t.actionSlotsRemaining=1
        assert.ok(resolveSrdAction(c))
        assert.ok(resolveSrdAction({...c,actor:t,action:t.actions.find(x=>x.srd?.key==="fire-shield")}))
        const strike=natural(a)
        state.round++
        state.srdTurn=a.srdAttackTurn=2
        a.actionSlotsRemaining=1
        a.turnActionSpent=a.bonusSpent=false
        a.turnSpellCast=null
        let throws=0
        roller.d20Result=()=>{++throws;return {value:17,rolls:[17],mode:"normal"}}
        roller.d20=()=>1
        roller.rng=()=>.5
        const action=flurry?a.actions.find(t=>t.srd?.key==="flurry-of-blows"):strike
        const hp=t.currentHP
        assert.ok(sim.resolveTurnAction(state,a,action,roller,roundStats))
        assert.equal(a.concentration,null)
        assert.equal(throws,2)
        // 1d6 (4) + Str (1) + magic (1) followed by ordinary 1 + Str (1).
        assert.equal(hp-t.currentHP,8,flurry?"flurry":"multiattack")
        assert.equal(a.actionSlotsRemaining,Number(flurry))
        assert.equal(a.bonusSpent,flurry)
        if(flurry) assert.equal(a.pools["uses:monks-focus"],3)
    }
})

test("after exchanging one of four strikes, all remaining attacks lose the natural weapon on a failed save",()=>{
    const c=setup([key],["fire-shield"])
    const {actor,target,sim,state,roller}=c
    actor.srd.unarmedAttacks=4
    actor.actionSlotsRemaining=target.actionSlotsRemaining=1
    actor.saveBonuses.con=-20
    assert.ok(resolveSrdAction(c))
    assert.ok(resolveSrdAction({...c,actor:target,action:target.actions.find(x=>x.srd?.key==="fire-shield")}))
    state.srdTurn=2
    state.round++
    actor.turnSpellCast=null
    actor.turnActionSpent=true
    roller.d20Result=()=>({value:17,rolls:[17],mode:"normal"})
    roller.d20=()=>1
    roller.rng=()=>.5
    const hp=target.currentHP
    sim.finishAttackAction(c,target)
    assert.equal(actor.concentration,null)
    assert.equal(hp-target.currentHP,10)
    assert.equal(actor.actionSlotsRemaining,0)
})
