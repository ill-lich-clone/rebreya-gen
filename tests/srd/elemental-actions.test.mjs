import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {has,push,releaseGrips} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {igniteCreature} from "../../scripts/srd/elemental-body.mjs"
import {underwater} from "../../scripts/scene/water.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"

const wind="elemental-whirlwind",water="elemental-whelm"
const at=(x=9,y=7)=>({x,y,elevation:0,levelId:"base"})
function setup(key=water,opts={}) {
    const c=power(key===wind?"air-elemental":"water-elemental",key,{x:8,...opts})
    Object.assign(c.actor,{position:at(),movementSpent:0})
    c.target.position=at(10)
    c.target.saveBonuses={str:-30,dex:-30}
    c.state.world.setTokens(c.state.combatants)
    return c
}
const extra=(id,x,y=7,team="enemy")=>{
    const t=fighter(id,team)
    t.position=at(x,y)
    t.saveBonuses={str:-30,dex:-30}
    return t
}
const move=(c,x)=>travelStep(c.sim,c.state,c.actor,{...at(x),cost:5},dice(.6),c.roundStats,()=>30)

test("each elemental has one rechargeable action, no direct collision option and no remote cast",()=>{
    for(const key of [wind,water]) {
        const c=setup(key)
        const {actor,action,state,sim}=c
        assert.ok(c.available(),key)
        assert.equal(action.recharge,4)
        assert.equal(action.saveDC,key===wind?13:14)
        assert.equal(actor.actions.filter(a=>a.sourceId===action.sourceId).length,1)
        c.target.position=at(13)
        assert.equal(c.use(),false)
        assert.equal(action.rechargeCharged,true)
        actor.position=at(12)
        assert.ok(c.use())
        assert.equal(actor.actionSlotsRemaining,0)
        c.next()
        assert.equal(c.available(),false)
        sim.rollRecharges(actor,dice(.01),state.options,state)
        assert.equal(c.available(),false)
        sim.rollRecharges(actor,dice(.9),state.options,state)
        assert.ok(c.available())
    }
})

test("Whelm holds two medium victims and damages them again, follows movement and ends on release",()=>{
    const b=extra("second",10,8),outside=extra("out",13)
    const c=setup(water,{extra:[b,outside]})
    const {state,actor,target}=c
    assert.ok(c.action && c.use(.6))
    assert.ok(actor.srdHold && actor.srdSecondHold)
    for (const t of [target,b]) {
        assert.ok(has(t,"grappled") && has(t,"restrained") && underwater(t))
        assert.equal(120-t.currentHP,14)
    }
    assert.equal(outside.currentHP,120)
    assert.ok(move(c,10))
    assert.equal(target.position.x,11)
    assert.equal(b.position.x,11)
    srdEvent({...c,roller:dice(.6)},"start")
    assert.equal(120-b.currentHP,28)
    assert.equal(120-target.currentHP,28)
    srdEvent({...c,actor:target,roller:dice(.6)},"start")
    assert.ok(target.srdBreath)
    b.srd.aquatic=true
    srdEvent({...c,actor:b,roller:dice(.6)},"start")
    assert.ok(!b.srdBreath)
    releaseGrips(c,actor)
    for (const t of [target,b]) assert.ok(!has(t,"grappled") && !has(t,"restrained") && !underwater(t))
})

test("a Large target consumes both places, Huge targets take only damage, success pushes a victim outside",()=>{
    const b=extra("second",10,8)
    const c=setup(water,{extra:[b]})
    c.target.srd.sizeRank=3
    assert.ok(c.action && c.use())
    assert.ok(has(c.target,"grappled") && !has(b,"grappled"))
    assert.ok(120-b.currentHP>0)
    const huge=setup()
    huge.target.srd.sizeRank=4
    assert.ok(huge.use())
    assert.ok(!has(huge.target,"grappled") && huge.target.currentHP<120)
    const success=setup()
    success.target.saveBonuses.str=40
    assert.ok(success.use())
    assert.equal(success.target.currentHP,120)
    assert.ok(success.sim.distance(success.state,success.actor,success.target)>=5)
})

test("the victim can escape and a nearby ally can spend an action to pull it out",()=>{
    const c=setup()
    assert.ok(c.action && c.use())
    c.target.abilityMods.str=30
    assert.ok(srdEvent({...c,actor:c.target,roller:dice(.7)},"escape"))
    assert.ok(!has(c.target,"grappled") && !underwater(c.target))
    const friend=extra("friend",11)
    friend.abilityMods.str=30
    const b=setup(water,{extra:[friend]})
    assert.ok(b.use())
    b.sim.runTurn(b.state,friend,dice(.7),b.roundStats)
    assert.ok(!has(b.target,"grappled") && !underwater(b.target))
    assert.ok(b.sim.distance(b.state,b.actor,b.target)>=5)
    assert.equal(friend.actionSlotsRemaining,0)
})

test("the air elemental throws in a reproducible direction with a single damage roll and a half save",()=>{
    const trial=roll=>{
        const c=setup(wind)
        assert.ok(c.action && c.use(roll))
        assert.ok(has(c.target,"prone"))
        assert.equal(120-c.target.currentHP,3*(Math.floor(roll*8)+1))
        const {x,y}=c.target.position
        assert.equal(Math.max(Math.abs(x-10),Math.abs(y-7)),4)
        return [x,y]
    }
    assert.deepEqual(trial(.22),trial(.22))
    assert.notDeepEqual(trial(.05),trial(.85))
    const c=setup(wind)
    c.target.saveBonuses.str=30
    assert.ok(c.use(.6))
    assert.equal(120-c.target.currentHP,7)
    assert.deepEqual(c.target.position,at(10))
    assert.ok(!has(c.target,"prone"))
})

test("a wall stops the throw after ten feet and an intervening creature makes its own save",()=>{
    const walls=[{id:"stone",c:[1300,0,1300,1500],move:1,sight:1}]
    const wall=setup(wind,{walls})
    assert.ok(wall.action && wall.use(.01))
    assert.equal(wall.target.position.x,12)
    assert.equal(120-wall.target.currentHP,4)
    for(const dex of [-30,30]) {
        const other=extra("other",13)
        other.saveBonuses.dex=dex
        const c=setup(wind,{extra:[other]})
        assert.ok(c.use(.01))
        assert.equal(c.target.position.x,12)
        assert.equal(120-other.currentHP,dex<0?1:0)
        assert.equal(has(other,"prone"),dex<0)
    }
})

test("AI can move first and use an actual body action when starting outside the target",()=>{
    for(const key of [wind,water]) {
        const other=extra("other",10,8)
        const c=setup(key,{extra:[other]})
        c.actor.position=at(5)
        const {sim,state,actor,target,action,roundStats}=c
        assert.ok(action && c.score()>0)
        sim.runTurn(state,actor,dice(.6),roundStats)
        assert.equal(actor.actionUses[action.name],1)
        assert.ok(target.currentHP<120)
        assert.equal(action.rechargeCharged,false)
    }
})

test("an edited Whelm keeps damage, recharge and its own escape check without borrowing another source",
    {skip:!existsSync(packDirectory)},async()=>{
        const m=await rawMonster("Water Elemental")
        const i=m.items.find(i=>i.system.identifier==="whelm")
        const [check,save]=["check","save"].map(k=>Object.values(i.system.activities).find(a=>a.type===k))
        save.save.dc.formula="19"
        save.damage.parts[0].number=4
        check.check.dc.formula="16"
        i.system.uses.recovery[0].formula="5"
        i.system.identifier="local"
        const ability=()=>FoundryActorAdapter.fromActor(m).actions.find(a=>a.srd?.key===water)
        const a=ability()
        assert.ok(a)
        assert.equal(a.saveDC,19)
        assert.equal(a.srd.escapeDC,16)
        assert.equal(a.srd.hit.formula,"4d8 + 4")
        assert.equal(a.recharge,5)
        m._stats={compendiumSource:"Compendium.other.monsters.Actor."+m.id}
        assert.ok(!ability())
    })

test("loss of control is not dismissal. Actual expiry frees the victim and clears the underwater clock",async()=>{
    const {prepare}=await import("./summon-fixture.mjs")
    const region={id:"lake",elevation:{bottom:0,top:10},flags:{"rebreya-gen":{element:"water"}},
        shapes:[{type:"rectangle",x:300,y:300,width:300,height:300}]}
    const c=prepare("conjure-elemental",{scene:{regions:[region]},profile:"water-elemental",element:"water"})
    const original=JSON.stringify(c.state.scene)
    assert.ok(c.finish())
    const {state,sim,target,actor,roundStats}=c
    const a=c.party()[0],entry=a.srdCommand
    assert.ok(entry.ordered && sim.distance(state,a,target)>0)
    state.options.useTacticalVariance=false
    target.saveBonuses.str=-30
    c.next()
    sim.runTurn(state,a,dice(.6),roundStats)
    assert.ok(a.srdHold && target.srdWhelm)
    srdEvent({...c,actor:target},"start")
    assert.ok(target.srdBreath)
    sim.endConcentration(state,actor)
    assert.ok(a.srdUncontrolled && target.srdWhelm)
    entry.remaining=1
    sim.runTurn(state,a,dice(.6),roundStats)
    assert.ok(a.dead && a.excluded)
    assert.ok(!has(target,"restrained") && !has(target,"grappled"))
    assert.ok(!target.srdWhelm && !target.srdBreath)
    assert.equal(state.srdWhelmed.size,0)
    assert.equal(JSON.stringify(state.scene),original)
})

test("a second copy cannot take over an existing Whelm and never pays the first copy's recharge",()=>{
    const c=setup()
    const b=setup()
    b.actor.id="other"
    // A successful save now ejects this copy, which would remove it from the test.
    c.actor.saveBonuses.str=b.actor.saveBonuses.str=-30
    b.actor.position=at(10)
    c.state.combatants.push(b.actor)
    c.state.world.setTokens(c.state.combatants)
    assert.ok(c.use(.6))
    assert.equal(c.action.rechargeCharged,false)
    assert.equal(b.action.rechargeCharged,true)
    assert.deepEqual(b.actor.position,at(10))
    assert.equal(b.actor.currentHP,b.actor.maxHP-7) // resistance to bludgeoning
    assert.ok(c.sim.resolveTurnAction(c.state,b.actor,b.action,dice(.65),c.roundStats))
    assert.ok(c.target.srdWhelm.actor===c.actor)
    assert.ok(!b.actor.srdHold)
    assert.equal(c.state.srdWhelmed.size,1)
})

test("a forced push separates the whelming elemental from its victim but cannot pass a third body",()=>{
    const friend=extra("friend",14,7,"enemy"),stop=extra("stop",5,7)
    const c=setup(water,{extra:[friend,stop]})
    assert.ok(c.use())
    assert.ok(c.target.srdWhelm)
    push({...c,actor:friend,roller:dice(.6)},c.actor,25,{vector:{x:-1,y:0}})
    assert.equal(c.actor.position.x,6)
    assert.equal(c.target.position.x,10)
    assert.ok(!c.target.srdWhelm && !has(c.target,"restrained"))
})

test("Whelm extinguishes and prevents fire even without a scene water region",()=>{
    const c=setup()
    const ignite=()=>igniteCreature(c,c.target,{formula:"1d6",type:"fire"})
    ignite()
    assert.ok(c.target.srdBurn)
    assert.ok(c.use() && c.target.srdWhelm)
    assert.ok(!c.target.srdBurn)
    ignite()
    assert.ok(!c.target.srdBurn)
    releaseGrips(c,c.actor)
    ignite()
    assert.ok(c.target.srdBurn)
})

for (const key of [water,wind]) test(key+" still acts on a living hero reduced to zero HP",()=>{
    const c=setup(key)
    c.state.options.useDeathSaves=true
    c.actor.team="enemy"
    c.target.team="party"
    c.target.currentHP=4
    assert.ok(c.use())
    assert.ok(!c.target.dead && c.target.currentHP===0)
    if (key===water) {
        assert.ok(c.target.srdWhelm && has(c.target,"restrained"))
        srdEvent({...c,roller:dice(.5)},"start")
        assert.equal(c.target.deathFailures,1)
    } else {
        assert.notDeepEqual(c.target.position,at(10))
        assert.ok(has(c.target,"prone"))
    }
})
