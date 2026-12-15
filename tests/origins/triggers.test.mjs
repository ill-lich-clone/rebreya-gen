import test from "node:test"
import assert from "node:assert/strict"


import {battle,breath} from "./battle.mjs"
import {add,rule,strike} from "./fixture.mjs"
import {effect,has,attach,applyCondition} from "../../scripts/srd/core.mjs"
import {jumpProfile} from "../../scripts/scene/jump.mjs"
import {srdTargets} from "../../scripts/srd/effects.mjs"

function mode(c,actor=c.actor,target=c.target){
    const mode={reasons:[]}
    c.event({...c,actor},"attackMode",{mode,target,action:c.action,attackPart:c.action.attacks[0]})
    return mode
}
test("a roar checks hearing and immunity, expires at the source's next end and respects successful saves",()=>{
    const c=battle(rule("daunting-roar",{range:"5pb",ability:"12pb",reb:true,uses:2}))
    const deaf=c.enemy("deaf",{conditions:[{id:"deafened"}]})
    const immune=c.enemy("immune",{conditionImmunities:["frightened"]})
    c.roll(0)
    assert.ok(c.resolve("daunting-roar"))
    assert.ok(has(c.target,"frightened"))
    assert.ok(!has(deaf,"frightened") && !has(immune,"frightened"))
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
    c.event(c,"end")
    assert.ok(has(c.target,"frightened"))
    c.next()
    c.event(c,"end")
    assert.ok(!has(c.target,"frightened"))
    c.next()
    c.roll(.99)
    const speed=c.target.speed
    assert.ok(c.resolve("daunting-roar"))
    assert.equal(c.target.speed,speed-10)
    c.next()
    c.event(c,"end")
    assert.equal(c.target.speed,speed)
})
test("grovel grants only allies advantage. Draconic cry includes the kobold itself",()=>{
    for(const k of ["grovel","draconic-cry"]){
        const c=battle(rule(k,{uses:1,range:10}))
        const friend=c.ally("friend")
        const far=c.enemy("far",{position:{x:10,y:2}})
        assert.ok(c.resolve(k))
        assert.equal(!!mode(c).advantage,k==="draconic-cry")
        assert.ok(mode(c,friend).advantage)
        assert.ok(!mode(c,friend,far).advantage)
        assert.equal(c.actor.bonusSpent,k==="draconic-cry")
        c.next()
        c.event(c,"end")
        assert.ok(!mode(c,friend).advantage)
    }
})
test("dragon fear competes with breath, permits a new save upon damage and cannot target the blind",()=>{
    const c=battle(breath({slot:"attack"}),rule("dragon-fear",{pool:"breath"}))
    const blind=c.enemy("blind",{conditions:[{id:"blinded"}]})
    c.roll(.1)
    assert.ok(c.resolve("dragon-fear"))
    assert.ok(has(c.target,"frightened") && !has(blind,"frightened"))
    c.next()
    assert.equal(c.resolve("breath"),false)
    c.roll(.99)
    c.hit(3)
    assert.ok(!has(c.target,"frightened"))
})
test("kender fear escape saves once and its taunt penalizes attacks against others",()=>{
    const c=battle(rule("overcome-fear",{uses:1}),rule("taunt",{range:60,ability:"choose",uses:"pb"}))
    const fail=condition=>c.event(c,"saveFailed",{ability:"wis",roll:1,dc:17,bonus:1,mode:{},action:{conditionPayload:{id:condition}}})
    assert.ok(!fail("poisoned"))
    assert.ok(fail("frightened"))
    assert.ok(!fail("frightened"))
    const friend=c.ally("friend")
    c.roll(.1)
    assert.ok(c.resolve("taunt"))
    assert.ok(mode(c,c.target,friend).disadvantage)
    assert.ok(!mode(c,c.target,c.actor).disadvantage)
})
test("Fey Gift helps one ally on the next attack, before losing the help even if they miss",()=>{
    const c=battle(rule("fey-gift",{uses:1}))
    const friend=c.ally("friend")
    c.roll(.05)
    assert.ok(c.resolve("fey-gift","hospitality"))
    assert.equal(friend.tempHP,4)
    assert.equal(c.actor.tempHP,4)
    assert.ok(mode(c,friend).advantage)
    c.sim.resolveAttackDamage(c.state,friend,c.target,c.action,c.roller,c.roundStats)
    assert.ok(!mode(c,friend).advantage)
})
test("Hidden Step keeps the unseen first attack advantage and ends even on a miss",()=>{
    const c=battle(rule("hidden-step",{uses:1}))
    assert.ok(c.resolve("hidden-step"))
    assert.ok(has(c.actor,"invisible"))
    const seen=[]
    const orig=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=m=>{seen.push(m);return orig(m)}
    c.attempt()
    assert.ok(seen[0].advantage)
    assert.ok(!has(c.actor,"invisible"))
})
test("a standing jump and Athletics apply on the actual scene jump profile",()=>{
    const c=battle(rule("jump",{distance:25}))
    let profile=jumpProfile(c.actor)
    assert.deepEqual([profile.standing,profile.long,profile.vertical,profile.high],[25,25,15,15])
    const a=battle(rule("rise-safe",{cost:5}))
    profile=jumpProfile(a.actor)
    assert.equal(profile.long,profile.standing)
    assert.equal(profile.high,profile.vertical)
})
test("a gnoll leaves a hold for five feet without an action and can free a neighbor with its bonus",()=>{
    const c=battle(rule("escape",{help:true,cost:5}))
    const friend=c.ally("friend")
    const ctx={...c,actor:c.target}
    for(const t of [c.actor,friend]){
        attach(ctx,t,{key:"grapple",condition:"grappled",remaining:10})
        applyCondition(ctx,t,"grappled")
    }
    c.turn(c.actor)
    assert.ok(!has(c.actor,"grappled"))
    assert.equal(c.actor.movementSpent,5)
    assert.ok(c.resolve("escape"))
    assert.ok(!has(friend,"grappled"))
    assert.equal(c.actor.actionSlotsRemaining,1)
})
