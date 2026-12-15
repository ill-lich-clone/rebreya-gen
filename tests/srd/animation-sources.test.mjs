import test from "node:test"
import assert from "node:assert/strict"
import {prepare} from "./summon-fixture.mjs"
import {fighter} from "./duel.mjs"
import {srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {heldObject} from "../../scripts/srd/objects.mjs"

const objects="animate-objects",dead="animate-dead"
const tile=(x,y,size,more={},cells=1)=>({id:x+"-"+y,x:x*100,y:y*100,width:cells*100,height:cells*100,
    flags:{"rebreya-gen":{object:{weight:20,size,...more}}}})
const corpse=(id,x,y,rank=2,kind="humanoid")=>{
    const t=fighter(id,"enemy",[],{position:{x,y,levelId:"base",elevation:0}})
    Object.assign(t,{dead:true,currentHP:0,lifeState:"dead"})
    Object.assign(t.srd,{sizeRank:rank,kind})
    return t
}
const make=(tiles,options={})=>prepare(objects,{scene:{tiles},...options})
const attack=(c,t,amount)=>c.sim.applyDamage(c.state,c.target,t,{name:"hit"},amount,c.roundStats,{roller:c.roller})

test("only exposed, unsecured or fixed nonmagical objects in range can animate and a failed attempt is free",()=>{
    for (const tiles of [[],[tile(4,4,"grg")],[tile(1,2,"med")],[tile(4,4,"sm",{magical:true})],
        [{...tile(4,4,"tiny"),hidden:true}]]) {
        const c=make(tiles)
        const before=c.actor.spellSlots[5].value
        assert.equal(c.cast(),false)
        assert.equal(c.actor.spellSlots[5].value,before)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.party().length,0)
    }
    const c=make([tile(4,2,"tiny")],{scene:{tiles:[tile(4,2,"tiny")],walls:[
        {id:"wall",c:[300,0,300,1500],sight:20,move:20}]}})
    assert.equal(c.cast(),false)
    assert.ok(heldObject({system:{properties:new Set(["mgc"])}}).magical)
})

test("the five 2014 stat lines use original locations, walking legs, flight and anchors",()=>{
    for(const [size,rank,hp,ac,bonus,damage,cells] of [
        ["tiny",0,20,18,8,"1d4+4",.5],["sm",1,25,16,6,"1d8+2",1],["med",2,40,13,5,"2d6+1",1],
        ["lg",3,50,10,6,"2d10+2",2],["huge",4,80,10,8,"2d12+4",3]
    ]) {
        const c=make([tile(9,4,size,{legs:rank===1,anchored:rank===2},cells)])
        const before=structuredClone(c.state.scene.objects)
        assert.ok(c.cast())
        const [body]=c.party()
        assert.equal(c.party().length,1)
        assert.equal(c.state.srdObjects.length,0)
        assert.equal(body.srd.sizeRank,rank)
        assert.equal(body.maxHP,hp)
        assert.equal(body.AC,ac)
        assert.equal(body.size.width,cells)
        assert.equal(body.actions[0].attackBonus,bonus)
        assert.equal(body.actions[0].damageFormula,damage)
        assert.equal(body.movement.walk,rank===1?30:0)
        assert.equal(body.speed,rank===2?0:30)
        assert.equal(body.senses.blindsight,30)
        assert.equal(body.flying,![1,2].includes(rank))
        assert.ok(!c.state.world.canSee(body,c.actor))
        assert.equal(body.position.x,9)
        assert.deepEqual(c.state.scene.objects,before)
        assert.equal(c.actor.bonusSpent,true)
        assert.equal(body.srdCommand.ordered,true)
    }
})

test("weighted budget, natural tile size, ordinary upcasting and one order for the entire group",()=>{
    for(const [slot,expected] of [[5,[0,0,2,3]],[6,[0,0,2,3,3]]]) {
        const c=make([tile(3,3,"tiny"),tile(5,3,"tiny"),tile(8,3,"med"),tile(10,4,undefined,{},2),tile(13,4,"lg",{},2)],{slot})
        assert.ok(c.cast())
        assert.deepEqual(c.party().map(t=>t.srd.sizeRank).sort(),expected)
        assert.equal(c.actor.bonusSpent,true)
        assert.ok(c.party().every(t=>t.srdCommand.ordered))
        assert.equal(c.actor.srdFollowers.size,expected.length)
        assert.equal(c.state.srdObjects.length,5-expected.length)
    }
    const old=prepare(objects,{slot:6})
    assert.ok(old.cast())
    assert.equal(old.party().length,12)
})

test("without a bonus action the animated objects wait for a mental order, even in silence",()=>{
    const c=make([tile(4,3,"tiny"),tile(5,3,"tiny")])
    c.actor.bonusSpent=true
    assert.ok(c.cast())
    const [first,second]=c.party()
    assert.equal(first.srdCommand.ordered,false)
    c.next()
    c.actor.actions=[]
    c.actor.conditions.push({id:"silenced"})
    c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(first.srdCommand.ordered,true)
    assert.equal(second.srdCommand.ordered,true)
    assert.equal(c.actor.bonusSpent,true)
})

test("reversion restores an original just once at the last position, with excess damage only",()=>{
    const c=make([tile(3,3,"tiny",{hp:12}),tile(5,3,"tiny",{hp:6}),tile(7,3,"tiny",{hp:10})])
    assert.ok(c.cast())
    const [a,b,d]=c.party().sort((a,b)=>a.position.x-b.position.x)
    a.position.x=11
    attack(c,a,25)
    assert.equal(c.state.srdObjects.length,1)
    const restored=c.state.srdObjects[0]
    assert.equal(restored.id,"tile:3-3")
    assert.equal(restored.hp,7)
    assert.equal(restored.position.x+restored.size.width/2,a.position.x+a.size.width/2)
    assert.ok(c.actor.concentration)
    attack(c,b,35)
    assert.equal(c.state.srdObjects.length,1)
    attack(c,d,8)
    c.sim.endConcentration(c.state,c.actor)
    assert.equal(c.state.srdObjects.length,2)
    assert.equal(c.state.srdObjects[1].hp,10)
    assert.equal(c.state.scene.objects[0].hp,12)
})

test("a minute raises one distinct Small or Medium humanoid or pile per credit, never an invalid corpse",()=>{
    const small=corpse("small",2,3,1), medium=corpse("medium",2,1)
    const gone=corpse("gone",1,3)
    gone.disintegrated=true
    const c=prepare(dead,{slot:4,scene:{tiles:[tile(3,2,"med",{bones:true})]},
        extra:[small,medium,gone,corpse("large",1,1,3),corpse("wolf",0,1,2,"beast")]})
    assert.ok(c.finish())
    assert.equal(c.actor.concentration,null)
    assert.ok(small.srdAnimated && medium.srdAnimated)
    assert.deepEqual(c.party().map(t=>t.summonProfile).sort(),["skeleton","zombie","zombie"])
    assert.equal(c.state.srdObjects.length,0)
    assert.equal(c.actor.bonusSpent,true)
    assert.ok(!gone.srdAnimated)
    assert.ok(c.party().every(t=>t.srdCommand.ordered && t.srdCommand.remaining===14400))
    c.next()
    assert.deepEqual(srdTargets(c),[])
})

test("renewing control extends existing undead only. Expiration severs orders without destroying a body",()=>{
    const c=prepare(dead,{extra:[corpse("corpse",2,0)]})
    assert.ok(c.finish())
    const [z]=c.party()
    const entry=z.srdCommand
    entry.remaining=12
    c.next()
    c.action.srd.summonMode="renew"
    assert.ok(c.finish())
    assert.equal(c.party().length,1)
    assert.equal(entry.remaining,14400)
    entry.remaining=1
    c.next()
    srdEvent({...c,actor:z},"end")
    assert.equal(z.dead,false)
    assert.equal(z.currentHP,z.maxHP)
    assert.equal(z.team,"enemy")
    assert.equal(z.srdCommand,undefined)
    assert.deepEqual(srdTargets(c),[])
})

test("lost, already raised and oversized bodies never start a cast or cost a slot",()=>{
    const c=prepare(dead,{extra:[corpse("giant",2,2,3)]})
    assert.equal(c.cast(),false)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.spellSlots[3].value,2)
    assert.ok(!c.actor.concentration)
})

test("a caster reasserts control over at most four prior creations per base slot by origin, never a stranger",()=>{
    const group=Array.from({length:6},(_,i)=>{
        const t=fighter("old-"+i,"party",[],{position:{x:i%3,y:Math.floor(i/3)}})
        t.srd.kind="undead"
        t.srd.summonOrigin="Actor."+(i?"owner":"other")+".Item.dead"
        return t
    })
    const c=prepare(dead,{extra:group})
    c.action.sourceUuid="Actor.owner.Item.dead"
    c.action.srd.summonMode="renew"
    assert.ok(c.finish())
    assert.ok(!group[0].srdCommand)
    assert.equal(group.filter(t=>t.srdCommand?.ordered).length,4)
    assert.equal(c.state.combatants.length,8)
    assert.equal(c.actor.spellSlots[3].value,1)
    const body=group[1]
    attack(c,body,body.maxHP)
    assert.ok(body.dead)
    assert.equal(c.actor.srdFollowers.size,3)
})

test("no mental command reaches past its range and an incapacitated owner cannot order when the targets return",async()=>{
    const {orderFollowers}=await import("../../scripts/srd/summon-control.mjs")
    for(const key of [dead,objects]){
        const c=prepare(key,{extra:key===dead?[corpse("old",2,0)]:[]})
        if (key===dead) {
            for (let i=0;i<9;++i) {assert.ok(c.cast());c.next()}
        }
        c.actor.bonusSpent=true
        assert.ok(c.cast())
        const group=c.party(), first=group[0]
        c.next()
        for (const t of group) t.position.x=150
        orderFollowers(c)
        assert.equal(c.actor.bonusSpent,false)
        first.position.x=c.actor.position.x+(key===dead?12:100)
        first.position.y=c.actor.position.y
        c.actor.conditions.push({id:"incapacitated"})
        orderFollowers(c)
        assert.equal(first.srdCommand.ordered,false)
        c.actor.conditions=[]
        orderFollowers(c)
        assert.equal(first.srdCommand.ordered,true)
        assert.equal(c.actor.bonusSpent,true)
    }
})

test("the zombie of Finger of Death enters the same turn queue with permanent verbal control",()=>{
    const c=prepare("finger-of-death")
    c.target.currentHP=3
    c.target.srd.kind="humanoid"
    assert.ok(c.cast())
    c.next()
    srdEvent(c,"start")
    const [z]=c.party()
    assert.equal(z.summonProfile,"zombie")
    assert.equal(z.summonSource,"finger-of-death")
    assert.equal(z.srdCommand.remaining,Infinity)
    assert.equal(z.srdCommand.ordered,true)
    assert.equal(c.actor.bonusSpent,false)
    assert.ok(Number.isFinite(z.initiative))
})
test("the spell audit cannot credit a mere change in the number of combatants",async()=>{
    const {snapshot,outcomes}=await import("../../tools/combat-spell-checks.mjs")
    const c=make([tile(3,4,"tiny")])
    c.key=objects
    const before=snapshot(c)
    c.state.combatants.push(fighter("unrelated","party"))
    assert.ok(!outcomes(c,before,false).includes("summon"))
    c.state.combatants.pop()
    assert.ok(c.cast())
    assert.ok(outcomes(c,before,false).includes("summon"))
})

test("the fixed initiative includes an animated object's own Dexterity modifier",()=>{
    const c=make([tile(3,4,"tiny")])
    c.state.options.useInitiative=false
    c.actor.initiative=12
    assert.ok(c.cast())
    const [t]=c.party()
    assert.equal(t.initiative,14)
    assert.equal(t.firstTurnRound,2)
})

test("worker results must reconcile a group with one paid casting and a feasible total budget",async()=>{
    const {expectedParticipants,validResult}=await import("../../scripts/combat/run-result.mjs")
    const {EncounterSimulator}=await import("../../scripts/combat-simulator.mjs")
    const c=make([tile(8,3,"huge",{},3)])
    const sim=new EncounterSimulator({combatants:[c.actor,c.target],scene:c.state.scene,options:{maxRounds:1,seed:"group"}})
    sim.runTurn=(state,t,roller,stats)=>{
        if (t.team==="party" && !t.summonedById) assert.ok(sim.resolveTurnAction(state,t,t.actions[0],roller,stats))
        return false
    }
    const run=sim.runOnce()
    const expected=expectedParticipants(sim)
    assert.equal(run.summons[0].summonProfile,"object-huge")
    assert.equal(validResult(run,1,expected),true)
    const extra={...run.summons[0],id:"extra",baseId:"extra"}
    run.summons.push(extra)
    assert.equal(validResult(run,1,expected),false)
    for (const t of run.summons) t.summonSize=2
    assert.equal(validResult(run,1,expected),false)
    extra.summonGroup=2
    for (const t of run.summons) t.summonSize=1
    assert.equal(validResult(run,1,expected),false)
    run.summons.pop()
    run.party[0].resourceUses={}
    assert.equal(validResult(run,1,expected),false)
})

test("an imported undead whose control was renewed is recorded separately from hero survival",async()=>{
    const {EncounterSimulator}=await import("../../scripts/combat-simulator.mjs")
    const {expectedParticipants,validResult}=await import("../../scripts/combat/run-result.mjs")
    const z=fighter("guard","party")
    z.srd.kind="undead"
    z.srd.summonOrigin="Actor.master.Item.dead"
    const c=prepare(dead,{extra:[z]})
    c.action.sourceUuid=z.srd.summonOrigin
    c.action.srd.summonMode="renew"
    const sim=new EncounterSimulator({combatants:[c.actor,c.target,z],options:{maxRounds:12,seed:"renew",useInitiative:false,useDeathSaves:true}})
    sim.runTurn=(state,t,roller,stats)=>{
        if (t.name!=="caster" || t.dead) return false
        t.actionSlotsRemaining=1
        t.turnActionSpent=false
        t.turnSpellCast={}
        assert.ok(sim.resolveTurnAction(state,t,t.actions[0],roller,stats))
        if (state.round===10) sim.applyDamage(state,state.combatants[1],t,{name:"hit"},300,stats,{roller})
        return false
    }
    const r=sim.runOnce()
    assert.equal(r.winner,"enemy")
    assert.equal(r.tpk,true)
    assert.equal(r.party.length,1)
    assert.equal(r.boundUndead[0].srdBoundUndeadOf,r.party[0].id)
    assert.ok(validResult(r,12,expectedParticipants(sim)))
    r.boundUndead[0].srdBoundUndeadOf=r.enemies[0].id
    assert.ok(!validResult(r,12,expectedParticipants(sim)))
})

test("a mixed summoning event names the actual members and allegiance in the replay",async()=>{
    const {frameLabel,sceneFrame}=await import("../../scripts/combat/controls.mjs")
    const c=prepare(dead,{slot:4,scene:{tiles:[tile(3,2,"med",{bones:true})]},
        extra:[corpse("first",2,3),corpse("second",2,1)]})
    c.state.options.showDebugRun=true
    assert.ok(c.finish())
    const event=c.state.events.find(e=>e.type==="summon")
    const label=frameLabel(event)
    assert.ok(label.includes("Zombie × 2"),label)
    assert.ok(label.includes("Skeleton × 1"),label)
    const map=sceneFrame(c.state.scene,event)
    assert.match(map,/владелец caster/i)
})
