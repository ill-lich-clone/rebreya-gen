import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {effect,detach,originalTeam} from "../../scripts/srd/core.mjs"
import {srdActionScore,srdTargets,srdEvent} from "../../scripts/srd/effects.mjs"
import {orderFollowers} from "../../scripts/srd/summon-control.mjs"

const key="giant-insect",cancel="dismiss-giant-insect"
const p=(i=0)=>({x:3+(i%4),y:3+Math.floor(i/4),elevation:0,levelId:"base"})
const giant=t=>effect(t,key)
const command=t=>t.actions.find(a=>a.srd?.key===cancel)
function bug(species,i=0,team="party") {
    const t=fighter("bug"+i,team,[],{position:p(i),size:{width:.5,height:.5},depth:.5,maxHP:1})
    Object.assign(t.srd,{kind:"beast",species})
    return t
}
function trial(...bugs) {
    const c=verticalScene([key],{extra:bugs,x:12})
    const {actor,action,state,sim,roller,roundStats}=c
    actor.actionSlotsRemaining=1
    actor.bonusSpent=false
    const turn=t=>sim.runTurn(state,t,roller,roundStats)
    const cast=(a=action)=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    const next=()=>{
        state.round++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        actor.turnSpellCast={}
        srdEvent(c,"start")
    }
    return {...c,turn,cast,next}
}

const check=existsSync(packDirectory)?test:test.skip
check("localized Spider and Scorpion use their SRD origin, a custom wasp or centipede requires an exact identifier or subtype",async()=>{
    for (const [name,species] of [["Spider","spider"],["Scorpion","scorpion"],["Spider","centipede"],["Scorpion","wasp"]]) {
        const doc=await rawMonster(name),real=name.toLowerCase()===species
        if(real) doc._stats={compendiumSource:"Compendium.dnd5e.monsters.Actor."+doc._id}
        doc.id=doc._id="custom"
        doc.name="Существо"
        doc.system.identifier=species==="wasp" ? species : "local-id"
        if(species==="centipede") doc.system.details.type.subtype=species
        const t=FoundryActorAdapter.fromActor(doc,{team:"party"})
        t.position=p()
        const c=trial(t)
        assert.ok(c.cast(),species)
        assert.equal(giant(t)?.profile,"giant-"+species)
        assert.ok(t.actions.some(a=>a.hitSave?.damageParts?.some(d=>d.type==="poison")))
        if(species==="spider") assert.ok(t.actions.some(a=>a.srd?.key==="monster-web"))
        if(species==="scorpion") assert.ok(t.actions.some(a=>a.srd?.twoClaws))
        if(species==="wasp") assert.ok(t.movement.fly)
    }
})
check("an insect swarm stays a swarm even with a misleading individual identifier",async()=>{
    const swarm=await rawMonster("Swarm of Insects")
    swarm.system.identifier="wasp"
    const t=FoundryActorAdapter.fromActor(swarm,{team:"party"})
    t.position=p()
    assert.ok(!trial(t).cast())
})

test("only real individual beasts on the reachable side of a wall qualify before payment",()=>{
    const t=bug("spider"),q=bug("large-spider",1),r=bug("spider",2)
    t.srd.kind="monstrosity"
    q.name="Spider"
    r.position={...p(),x:11}
    const c=trial(t,q,r)
    assert.equal(srdTargets(c).length,0)
    assert.ok(!c.cast())
    assert.equal(c.actor.spellSlots[4].value,2)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.state.combatants.length,5)
    const j=verticalScene([key],{extra:[bug("wasp")],x:12,walls:[{id:"a",c:[250,0,250,1500],sight:0,move:20}]})
    assert.equal(srdTargets(j).length,0)
})

test("one casting picks one species and no more than its cap, without overlapping footprints",()=>{
    for (const [species,n] of [["centipede",10],["spider",3],["wasp",5],["scorpion",1]]) {
        const bugs=Array.from({length:n+1},(_,i)=>bug(species,i))
        if(species==="spider") bugs.forEach((t,i)=>t.position=p(i%2*2+Math.floor(i/2)*8))
        const c=trial(...bugs)
        assert.ok(srdActionScore(c)>0,species)
        assert.equal(srdTargets(c).length,n,species)
        assert.ok(c.cast())
        assert.equal(bugs.filter(giant).length,n)
        for(const t of bugs.filter(giant)) {
            assert.equal(giant(t).remaining,100)
            assert.equal(giant(t).concentrationId,c.actor.concentration.id)
            assert.ok(giant(t).ordered)
            assert.ok(c.state.world.canPlace(t,t.position,c.state.combatants))
        }
        assert.equal(c.actor.spellSlots[4].value,1)
        assert.equal(c.actor.bonusSpent,false)
        assert.equal(c.state.combatants.length,n+3)
    }
    const all=["spider","wasp","wasp","centipede","scorpion"].map((s,i)=>bug(s,i))
    const c=trial(...all)
    assert.ok(c.cast())
    assert.equal(new Set(all.filter(giant).map(t=>giant(t).profile)).size,1)
})

test("an explicit species can override the automatic choice, empty selection preserves the slot",()=>{
    const a=bug("spider"),b=bug("scorpion",2)
    const c=trial(a,b)
    c.action.srd.formProfile="giant-centipede"
    assert.ok(!c.cast())
    c.action.srd.formProfile="giant-spider"
    assert.ok(c.cast())
    assert.ok(giant(a) && !giant(b))
})

test("neutral scene insects defend until they hear a free order and recover original allegiance and position in initiative",()=>{
    const t=bug("wasp",1,"neutral")
    const c=trial(t)
    t.initiative=17
    t.conditions.push({id:"deafened"})
    assert.equal(t.engaged,false)
    assert.ok(c.cast())
    assert.equal(originalTeam(t),"neutral")
    assert.equal(t.team,"party")
    assert.ok(t.engaged)
    assert.ok(!giant(t).ordered)
    assert.ok(t.srdCommand===giant(t))
    c.turn(t)
    assert.equal(t.turns,0)
    c.turn(c.actor)
    assert.equal(t.turns,1)
    assert.equal(t.damageDealt,0)
    t.conditions=[]
    c.actor.srdSilenced=true
    orderFollowers(c)
    assert.ok(!giant(t).ordered)
    delete c.actor.srdSilenced
    orderFollowers(c)
    assert.ok(giant(t).ordered)
    c.sim.endConcentration(c.state,c.actor)
    assert.equal(t.team,"neutral")
    assert.equal(t.engaged,false)
    assert.equal(t.initiative,17)
    assert.ok(!t.srdCommand && !giant(t) && !command(c.actor) && !c.actor.srdFollowers.size)
})

test("no additional turn if a slot was used before casting or restored after the caster moved the group",()=>{
    const early=bug("wasp"),late=bug("wasp",2)
    const c=trial(early,late)
    c.turn(early)
    assert.equal(early.turns,1)
    assert.ok(c.cast())
    c.turn(c.actor)
    assert.equal(early.turns,1)
    assert.equal(late.turns,1)
    c.turn(late)
    assert.equal(late.turns,1)
    c.state.round++
    c.turn(early)
    assert.equal(early.turns,1)
    c.turn(c.actor)
    assert.equal(early.turns,2)
    assert.equal(late.turns,2)
    c.sim.endConcentration(c.state,c.actor)
    c.turn(late)
    assert.equal(late.turns,2)
    c.state.round++
    c.turn(late)
    assert.equal(late.turns,3)
})

test("one action can end the effect for a chosen individual without destroying another or paying a new slot",()=>{
    const t=bug("centipede"),other=bug("centipede",1)
    const c=trial(t,other)
    assert.ok(c.cast())
    const end=command(c.actor)
    assert.ok(end)
    c.next()
    end.srd.recipient=other.id
    assert.ok(c.cast(end))
    assert.ok(giant(t) && !giant(other))
    assert.equal(other.currentHP,1)
    assert.ok(!other.srdCommand && command(c.actor) && c.actor.concentration)
    assert.equal(c.actor.actionSlotsRemaining,0)
    c.next()
    assert.ok(!c.cast(end))
    end.srd.recipient=t.id
    assert.ok(c.cast(end))
    assert.ok(!giant(t) && !command(c.actor) && !c.actor.concentration)
    assert.equal(c.actor.spellSlots[4].value,1)
})

test("a fallen giant reverts at zero, without Polymorph overflow, other insects expire independently",()=>{
    const t=bug("centipede"),other=bug("centipede",1)
    const c=trial(t,other)
    assert.ok(c.cast())
    t.tempHP=3
    const hp=t.currentHP
    c.sim.applyDamage(c.state,c.target,t,{name:"impact",tags:[]},hp+12,c.roundStats,{roller:c.roller})
    assert.ok(!t.dead && !giant(t) && !t.srdCommand)
    assert.equal(t.currentHP,1)
    assert.equal(t.tempHP,0)
    assert.equal(t.damageTaken,hp+3)
    assert.ok(c.actor.concentration && c.actor.srdFollowers.size===1)
    giant(other).remaining=1
    c.next()
    assert.ok(!giant(other) && !c.actor.concentration && !command(c.actor))
    assert.equal(c.actor.srdFollowers.size,0)
})

test("a transformed opponent can be restored when all other opposition falls, preserving ownership and initiative",()=>{
    const enemy=bug("wasp",0,"enemy")
    enemy.start=true
    const c=trial(enemy)
    assert.ok(c.cast())
    assert.equal(originalTeam(enemy),"enemy")
    assert.equal(enemy.team,"party")
    const finish=command(c.actor)
    assert.equal(srdActionScore({...c,action:finish}),0)
    c.next()
    c.target.dead=true
    c.target.currentHP=0
    assert.ok(srdActionScore({...c,action:finish})>0)
    assert.ok(c.cast(finish))
    assert.equal(enemy.team,"enemy")
    assert.ok(enemy.engaged)
    assert.equal(srdActionScore(c),0)
})

test("commanded giant damage is credited to the controlling side, original casualties to the initial side",()=>{
    for (const team of ["neutral","enemy"]) {
        const t=bug("wasp",1,team)
        t.start=true
        const c=trial(t)
        assert.ok(c.cast())
        const hit=who=>c.sim.applyDamage(c.state,t,who,{name:"sting",tags:[]},4,c.roundStats,{roller:c.roller})
        hit(c.target)
        assert.equal(c.roundStats.partyDamage,4)
        assert.equal(c.roundStats.enemyDamage,0)
        assert.equal(originalTeam(t),team)
        detach(c,giant(t))
        if (team==="enemy") {
            hit(c.actor)
            assert.equal(c.roundStats.partyDamage,4)
            assert.equal(c.roundStats.enemyDamage,4)
        }
    }
})
