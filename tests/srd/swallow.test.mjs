import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {prepare} from "./summon-fixture.mjs"
import {leavePlane} from "../../scripts/srd/planes.mjs"
import {attack} from "./vertical-scene.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {canSee,has,effect,attach,detach,srdCanTarget} from "../../scripts/srd/core.mjs"
import {srdEvent,srdTargets,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {selectTargets} from "../../scripts/srd/targets.mjs"

const pack=existsSync(packDirectory)?test:test.skip
const data=[
    ["Giant Frog",1,"2d6",5,11],
    ["Giant Toad",2,"3d6",5,13],
    ["Behir",2,"6d6",15,16,30,14],
    ["Remorhaz",2,"6d6",15,17,30,15],
    ["Tarrasque",3,"16d6",30,20,60,20]
]
const pos=(x,y=2)=>({x,y,elevation:0,levelId:"base"})
const swallowed=t=>effect(t,"swallowed")

function scenario(npc,rank,opts={}) {
    const c=power(npc,"swallow",{x:5,...opts})
    const {actor,target,state,sim,roundStats}=c
    const x=actor.position.x+actor.size.width
    target.position=pos(x)
    target.srd.sizeRank=rank
    target.maxHP=target.currentHP=1000
    const roller=dice(.75)
    const grip=actor.actions.find(a=>a.srd?.constrictDC && a.actionSlot==="action")
    const bite=actor.actions.find(a=>a.type==="attack" && a.actionSlot==="action" && !a.components.length &&
        a.sourceId===c.action?.srd.biteId)
    const hold=(t=target)=>{
        assert.ok(grip && sim.resolveAttackDamage(state,actor,t,grip,roller,roundStats))
        assert.equal(actor.srdHold?.target?.id,t.id)
        c.next()
    }
    const eat=(t=target)=>{
        hold(t)
        assert.ok(c.use(.75))
        assert.ok(swallowed(t))
    }
    const phase=(phase,t=actor,r=dice(.01))=>srdEvent({...c,actor:t,roller:r},phase)
    const hurt=(n,t=target)=>sim.applyDamage(state,t,actor,attack(5),n,roundStats,{roller,adjusted:true})
    return {...c,grip,bite,hold,eat,phase,hurt}
}

for (const [name,maxRank,acid,exitCost,dc] of data) {
    pack(name+" uses a second bite on its own grip, preserves it on a miss and digests at start only",async()=>{
        const c=scenario(await monster(name),maxRank)
        const {actor,target,state,grip,action,bite}=c
        const before=structuredClone(state.scene)
        assert.ok(action && c.available())
        assert.equal(action.srd.acid,acid)
        assert.equal(grip.srd.constrictDC,dc)
        assert.ok(bite)
        assert.equal(action.actionSlot,"action")
        assert.ok(!actor.actions.some(a=>a.sourceId===action.sourceId && a.actionSlot==="special"))
        assert.equal(c.use(.8),false)
        assert.equal(actor.actionSlotsRemaining,1)
        c.hold()
        target.srd.sizeRank=maxRank+1
        assert.equal(c.score(),0)
        assert.ok(!c.use(.8))
        assert.equal(actor.actionSlotsRemaining,1)
        target.srd.sizeRank=maxRank
        const first=target.currentHP
        assert.ok(c.score()>0)
        assert.ok(c.use(.01))
        assert.equal(target.currentHP,first)
        assert.ok(has(target,"grappled") && !swallowed(target))
        assert.equal(actor.actionSlotsRemaining,0)
        c.next()
        assert.ok(c.use(.75))
        assert.ok(target.currentHP<first)
        assert.ok(!has(target,"grappled") && !actor.srdHold)
        assert.ok(has(target,"restrained") && has(target,"blinded"))
        assert.ok(swallowed(target) && !c.candidates().length)
        const at=target.currentHP
        c.phase("end")
        c.phase("start",target)
        assert.equal(target.currentHP,at)
        c.phase("start")
        assert.equal(target.currentHP,at-Number(acid.split("d")[0]))
        c.phase("move")
        assert.equal(target.currentHP,at-Number(acid.split("d")[0]))
        assert.deepEqual(state.scene,before)
    })

    pack(name+" stops restraining on death, applies the exit movement only once and leaves the survivor prone",async()=>{
        const c=scenario(await monster(name),maxRank)
        const {actor,target,sim,state}=c
        c.eat()
        target.speed=40
        state.options.useDeathSaves=true
        sim.applyDamage(state,target,actor,attack(5),5000,c.roundStats,{roller:dice(.5),adjusted:true})
        assert.ok(actor.dead)
        assert.ok(!has(target,"restrained"))
        assert.ok(swallowed(target))
        c.phase("start",target)
        assert.equal(target.movementSpent,exitCost)
        assert.ok(!target.srdIsolated && !swallowed(target))
        assert.ok(has(target,"prone") && !has(target,"blinded"))
        assert.equal(state.world.canPlace(target,target.position),true)
        c.phase("move",target)
        assert.equal(target.movementSpent,exitCost)
    })
}

for(const [kind,rank] of [["giant-frog",1],["giant-toad",2]]) {
    test(kind+" as a summon can swallow, its victim attacks from inside and is freed on dismissal",()=>{
        const c=scenario(kind,rank)
        const {actor,target,sim,state}=c
        assert.ok(c.available())
        c.hold()
        assert.equal(sim.chooseAction(state,actor)?.srd?.key,"swallow")
        assert.ok(c.use(.8))
        assert.ok(swallowed(target))
        actor.maxHP=actor.currentHP=100
        target.actions=[attack(5)]
        const before=actor.currentHP
        assert.ok(sim.playTurn(state,target,dice(.7),c.roundStats))
        assert.ok(actor.currentHP<before)
        actor.excluded=true
        for(const e of state.srdEffects) if (e.actor===actor) detach(c,e)
        assert.ok(!target.srdIsolated && !swallowed(target) && !has(target,"blinded"))
        assert.ok(state.world.canPlace(target,target.position))
    })
}

pack("a swallowed creature travels inside its carrier, is protected from outside magic and can attack only its carrier",async()=>{
    const ally=fighter("other","party",["fireball"],{position:pos(10)})
    const c=scenario(await monster("Giant Toad"),2,{extra:[ally]})
    const {actor,target,sim,state}=c
    ally.engaged=true
    const glow=attach({...c,actor:target},target,{key:"light",zone:{kind:"light",position:pos(3),radius:20},
        follows:true,anchor:target})
    c.eat()
    const sword=attack(5)
    assert.ok(glow.zone.absent)
    assert.ok(!canSee(c,ally,target))
    assert.ok(!srdCanTarget(ally,target,sword) && !srdCanTarget(target,ally,sword))
    assert.ok(!sim.resolveAttackDamage(state,ally,target,sword,dice(.9),c.roundStats))
    const action=ally.actions.find(a=>a.srd?.key==="fireball")
    const enemy=fighter("enemy","enemy",[],{position:pos(4),engaged:true})
    state.combatants.push(enemy)
    state.world.setTokens(state.combatants)
    const cast={...c,actor:ally,action,up:0}
    const hits=selectTargets(cast,srdTargets(cast))
    assert.ok(hits.includes(enemy) && !hits.includes(target))
    actor.position=pos(6)
    sim.moved(state,actor,c.roller,c.roundStats,25)
    assert.equal(target.position.x,6)
    assert.ok(sim.canTarget(state,target,actor,sword))
    assert.equal(sim.getWinner(state),null)
    detach(c,swallowed(target))
    assert.ok(!glow.zone.absent && !target.srdIsolated)
    assert.ok(!actor.srdStomach?.size)
})

pack("a disabled bite, forged source or exhausted action cannot swallow, and an authored digestion formula survives",async()=>{
    const base=await rawMonster("Giant Frog")
    const build=patch=>{
        const sheet=structuredClone(base)
        const bite=sheet.items.find(i=>i.system.identifier==="bite")
        const item=sheet.items.find(i=>i.system.identifier==="swallow")
        patch(bite,item,sheet)
        return scenario(FoundryActorAdapter.fromActor(sheet,{team:"enemy"}),1)
    }
    for(const corrupt of [
        bite=>bite.system.activities.yiKzL6VicJ1lkJTt.disabled=true,
        (b,i)=>i.system.activities.hjeShYMsNTvN1QF9.disabled=true,
        (b,i)=>i.system.activities.Tooheoh32mXfL0dj.activation.type="bonus",
        (b,i)=>i._stats.compendiumSource="Compendium.other.monsterfeatures.aH5ncM30tP8tPQ24",
        (b,i,d)=>d._stats={compendiumSource:"Compendium.other.monsters.Actor."+d._id},
        (b,i)=>i.system.source.rules="2024"
    ]) assert.ok(!build(corrupt).available())
    const c=build((b,i)=>{
        i.system.activities.hjeShYMsNTvN1QF9.damage.parts[0].number=4
        i.system.uses={max:"1",spent:0}
        i.system.activities.Tooheoh32mXfL0dj.consumption.targets=[{type:"itemUses",value:1}]
    })
    const {actor,action}=c
    assert.ok(action)
    assert.equal(action.srd.acid,"4d6")
    assert.ok(!c.use())
    assert.equal(actor.resourcesUsed,0)
    c.hold()
    assert.ok(c.use(.01))
    assert.equal(actor.resourcesUsed,1)
    c.next()
    assert.ok(!c.available())
})

for (const [name,maxRank,,, ,limit] of data.slice(2)){
    pack(name+" checks damage by one prisoner in the same turn only and regurgitates after a failed save",async()=>{
        const c=scenario(await monster(name),maxRank)
        const {actor,target,sim,state}=c
        actor.maxHP=actor.currentHP=1000
        if(actor.srd.monster) actor.srd.monster.legendaryResistance=false
        c.eat()
        const initial=target.currentHP
        c.phase("start",target)
        c.hurt(limit-1)
        c.phase("end",target)
        assert.ok(swallowed(target))
        c.phase("start",target)
        c.hurt(1)
        c.phase("end",target)
        assert.ok(swallowed(target))
        c.phase("start",target)
        c.hurt(limit)
        c.phase("end",target,dice(.99))
        assert.ok(swallowed(target))
        c.phase("start",target)
        c.hurt(limit-1)
        c.hurt(1)
        assert.ok(swallowed(target))
        c.phase("end",target)
        assert.ok(!swallowed(target) && !target.srdIsolated)
        assert.ok(has(target,"prone") && !has(target,"restrained"))
        assert.ok(sim.distance(state,actor,target)<=10)
        assert.ok(state.world.canPlace(target,target.position))
        assert.equal(target.currentHP,initial)
    })
}

pack("a single capacity stays occupied, while a tarrasque can eject several creatures at the end of one turn",async()=>{
    for(const [name,rank] of data){
        const next=fighter("second","enemy",[],{position:pos(5,3)})
        next.srd.sizeRank=rank
        next.currentHP=next.maxHP=1000
        const c=scenario(await monster(name),rank,{extra:[next]})
        const {actor,target}=c
        actor.maxHP=actor.currentHP=1000
        if(actor.srd.monster) actor.srd.monster.legendaryResistance=false
        next.position=pos(actor.position.x+actor.size.width,3)
        next.engaged=true
        c.eat()
        c.hold(next)
        if (["Giant Frog","Giant Toad","Behir"].includes(name)) {
            assert.ok(!c.use())
            assert.ok(swallowed(target) && has(next,"grappled"))
            continue
        }
        assert.ok(c.use(.8))
        assert.ok(swallowed(next) && swallowed(target))
        const dc=name==="Tarrasque"?60:30
        c.phase("start",target)
        c.hurt(dc-1)
        c.hurt(dc-1,next)
        c.phase("end",target)
        assert.ok(swallowed(next) && swallowed(target))
        c.phase("start",target)
        c.hurt(dc)
        c.phase("end",target)
        assert.ok(!swallowed(next) && !swallowed(target))
        assert.ok(has(next,"prone") && has(target,"prone"))
        assert.notDeepEqual(next.position,target.position)
    }
})

pack("a tarrasque replaces a bite in Multiattack or Chomp, without attacking its captive twice",async()=>{
    for(const kind of ["Multiattack","Chomp"]){
        const c=scenario(await monster("Tarrasque"),3)
        const {actor,target,sim,state}=c
        c.hold()
        const chosen=actor.actions.find(a=>a.name===kind)
        const roller=dice(.7),strike=sim.resolveAttackDamage.bind(sim)
        let strikes=0
        sim.resolveAttackDamage=(...args)=>{strikes++;return strike(...args)}
        if (kind==="Chomp") {
            actor.legendaryActionsRemaining=3
            sim.chooseLegendaryAction=()=>chosen
            sim.resolveLegendaryActions(state,target,roller,c.roundStats)
            assert.equal(actor.legendaryActionsRemaining,1)
            assert.equal(actor.actionSlotsRemaining,1)
        } else {
            assert.ok(sim.resolveTurnAction(state,actor,chosen,roller,c.roundStats))
            assert.equal(actor.actionSlotsRemaining,0)
        }
        assert.ok(swallowed(target),kind)
        assert.equal(strikes,1)
    }
})

pack("a carrier cannot eject captives through a closed door or into the occupied room",async()=>{
    const walls=[[100,200,100,500],[100,200,400,200],[100,500,400,500],[400,200,400,500]].map((c,i)=>
        ({id:"gate"+i,c,move:20,sight:20,door:i===3?1:0,ds:i===3?1:0}))
    const c=scenario(await monster("Behir"),2,{walls})
    const {actor,target,state}=c
    c.eat()
    assert.ok(state.world.door("gate3",false,actor))
    c.phase("start",target)
    c.hurt(30)
    c.phase("end",target)
    assert.ok(swallowed(target)?.waiting)
    assert.ok(state.world.door("gate3",true,actor))
    c.phase("start",target)
    assert.ok(!swallowed(target))
    assert.equal(target.position.x,4)
    assert.ok(state.world.canPlace(target,target.position))
})

test("a toad cannot hold its victim after the druid loses its beast form",()=>{
    const c=prepare("wild-shape",{scene:{x:5}})
    const {actor,target,state}=c
    actor.srd.classes.druid=8
    actor.level=8
    c.action.srd.formProfile="giant-toad"
    assert.ok(c.cast())
    target.position=pos(actor.position.x+actor.size.width,actor.position.y)
    eatAs(c,actor)
    const hp=target.currentHP
    detach(c,actor.srdForm)
    assert.ok(!actor.srdStomach && !target.srdIsolated && !swallowed(target))
    srdEvent(c,"start")
    assert.equal(target.currentHP,hp)
    assert.ok(state.world.canPlace(target,target.position))
})

function eatAs(c,t) {
    const {state,sim,target,roundStats}=c
    target.maxHP=target.currentHP=500
    target.srd.sizeRank=1
    const bite=t.actions.find(a=>a.srd?.swallowBite)
    const roller=dice(.8)
    assert.ok(sim.resolveAttackDamage(state,t,target,bite,roller,roundStats))
    c.next()
    t.actionSlotsRemaining=1
    t.turnActionSpent=false
    assert.ok(sim.playTurn(state,t,roller,roundStats))
    assert.ok(swallowed(target))
}

for(const method of ["dismiss","antimagic-field","banishment","leave-plane"]) {
    test("Conjure Animals frees the swallowed victim on "+method+" without clearing other conditions",()=>{
        const mage=fighter("other","enemy",["antimagic-field","banishment"],{position:pos(14,3)})
        const c=prepare("conjure-animals",{count:2,profile:"giant-toad",scene:{x:14},extra:[mage]})
        const {sim,state,target,actor}=c
        assert.ok(c.cast())
        const t=c.party()[0]
        target.conditions.push({id:"blinded",sourceCombatantId:"trap",sourceActionId:"flash"})
        eatAs(c,t)
        if (method==="dismiss") sim.endConcentration(state,actor,{reason:"voluntary"})
        else if (method==="leave-plane") leavePlane(c,t)
        else {
            const action=mage.actions.find(a=>a.srd?.key===method)
            mage.engaged=true
            mage.actionSlotsRemaining=1
            assert.ok(resolveSrdAction({...c,actor:mage,action,roller:dice(.01),declaredScene:[method==="banishment"?t:mage]}))
            assert.ok(t.srdIsolated)
        }
        assert.ok(!target.srdIsolated && !t.srdStomach && !swallowed(target))
        assert.deepEqual(target.conditions.filter(a=>a.id==="blinded").map(a=>a.sourceCombatantId),["trap"])
        assert.ok(state.world.canPlace(target,target.position))
        if (mage.concentration) sim.endConcentration(state,mage,{reason:"voluntary"})
        assert.ok(!swallowed(target))
        assert.ok(state.world.canPlace(target,target.position))
    })
}

test("only its own matching grapple allows the second bite and both costs are checked together",()=>{
    const c=scenario("giant-toad",2)
    const {actor,action,bite,target}=c
    c.hold()
    const own=target.conditions.find(a=>a.id==="grappled")
    own.sourceCombatantId="someone-else"
    assert.ok(!c.use())
    own.sourceCombatantId=actor.id
    const cost={key:"uses:common",cost:1,label:"shared",remaining:1}
    bite.costs=[cost]
    action.costs=[cost]
    actor.pools[cost.key]=1
    assert.ok(!c.use())
    assert.equal(actor.pools[cost.key],1)
    assert.equal(actor.actionSlotsRemaining,1)
    actor.pools[cost.key]=2
    assert.ok(c.use(.01))
    assert.equal(actor.pools[cost.key],0)
    assert.ok(!swallowed(target) && has(target,"grappled"))
})

test("blindness immunity, acid resistance and zero hit points are handled per captive",()=>{
    const c=scenario("giant-toad",2)
    const {target,state}=c
    target.conditionImmunities.push("blinded")
    target.resistances.push("acid")
    state.options.useResistances=true
    c.eat()
    assert.ok(!has(target,"blinded") && has(target,"restrained"))
    const hp=target.currentHP
    c.phase("start")
    assert.equal(target.currentHP,hp-1)
    target.currentHP=1
    c.phase("start")
    assert.ok(target.dead && !swallowed(target) && !target.srdIsolated)
    assert.ok(!c.actor.srdStomach)
})

pack("a ward on a behir's captive never transfers the swallowing bite to a free bystander",async()=>{
    const bystander=fighter("bystander","enemy",[],{position:pos(4,4)})
    const c=scenario(await monster("Behir"),2,{extra:[bystander]})
    bystander.engaged=true
    const {actor,target}=c
    c.hold()
    const hp=bystander.currentHP
    attach({...c,actor:target,action:{id:"ward",saveDC:42,tags:["spell"]}},target,{key:"sanctuary"})
    assert.ok(c.use(.8))
    assert.equal(bystander.currentHP,hp)
    assert.equal(actor.srdHold?.target?.id,target.id)
    assert.ok(!swallowed(target))
})

test("one action buys one attempt, and a swallowed creature cannot open an adjacent door",()=>{
    const c=scenario("giant-frog",1,{walls:[{id:"door",c:[100,0,100,900],door:1,ds:0,move:20,sight:20}]})
    c.hold()
    assert.ok(c.use(.01))
    assert.ok(!c.use(.9))
    c.next()
    assert.ok(c.use(.9))
    const {target,state,actor}=c
    assert.ok(!state.world.canDoor("door",true,target))
    assert.ok(state.world.canDoor("door",true,actor))
})
