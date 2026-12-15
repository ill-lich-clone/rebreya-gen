import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {srdTargets,srdEvent,srdActionScore,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"

const key="tree-stride"
const point=(x,y=2,elevation=0)=>({x,y,elevation,levelId:"base"})
const tree=(x,y=2,props={},extra={})=>({id:"tree-"+x+"-"+y,flags:{"rebreya-gen":{tree:{species:"oak",width:10,...props}}},
    shapes:[{type:"rectangle",x:x*100,y:y*100,width:100,height:100}],...extra})
const wall=(x,y=0,h=15)=>({id:"wall-"+x+"-"+y,c:[x*100,y*100,x*100,(y+h)*100],move:20,sight:20,sound:20})
const pair=()=>[tree(2),tree(11)]
function journey(options={}) {
    const c=verticalScene([key],{x:13,regions:pair(),...options})
    const {sim,actor,state,action,roller,roundStats}=c
    state.options.useTacticalVariance=false
    actor.actionSlotsRemaining=1
    actor.movementSpent=0
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    const next=()=>{++state.round;actor.movementSpent=0;actor.actionSlotsRemaining=1;srdEvent(c,"start")}
    const turn=()=>sim.runTurn(state,actor,roller,roundStats)
    return {...c,cast,turn,next}
}
function refuse(c) {
    const {actor}=c
    const slots=structuredClone(actor.spellSlots)
    const from={...actor.position},spent=actor.movementSpent
    const old=actor.concentration={id:"prior"}
    actor.hidden=true
    assert.equal(srdTargets(c).length,0)
    assert.ok(!c.cast())
    assert.deepEqual(actor.spellSlots,slots)
    assert.equal(actor.movementSpent,spent)
    assert.deepEqual(actor.position,from)
    assert.ok(actor.hidden && actor.concentration===old)
    assert.equal(actor.actionSlotsRemaining,1)
}
test("stride selects the useful living tree rather than the most remote and never auto-bounces back",()=>{
    const c=journey({regions:[...pair(),tree(21,12)]})
    const {state,actor,sim,target}=c,source=JSON.stringify(state.scene)
    const start=actor.spellSlots[5].value
    let scans=0
    const placement=state.world.placement
    state.world.placement=(...args)=>{++scans;return placement(...args)}
    c.turn()
    assert.equal(actor.spellSlots[5].value,start-1)
    assert.equal(actor.treeStrideRound,state.round)
    assert.equal(actor.movementSpent,10)
    assert.ok(sim.distance(state,actor,target)<=10)
    assert.ok(state.world.distance(actor,{position:point(11)})<=5)
    assert.ok(actor.position.x!==11 || actor.position.y!==2)
    assert.ok(scans<=2)
    const pos={...actor.position}
    c.next()
    assert.deepEqual(actor.position,pos)
    assert.equal(actor.movementSpent,0)
    assert.equal(actor.spellSlots[5].value,start-1)
    assert.equal(JSON.stringify(state.scene),source)
})
test("a better exit after the target moves costs ten more feet once per round, no action or slot",()=>{
    const c=journey({regions:[...pair(),tree(19)]})
    const {actor,state,target}=c
    assert.ok(c.cast())
    const entry=effect(actor,key),slots=structuredClone(actor.spellSlots)
    assert.ok(entry && actor.concentration)
    const pos={...actor.position}
    target.position=point(21)
    srdEvent(c,"start")
    assert.deepEqual(actor.position,pos)
    c.next()
    assert.ok(actor.position.x>=18 && actor.position.x<=20)
    assert.equal(actor.movementSpent,10)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.deepEqual(actor.spellSlots,slots)
    assert.ok(effect(actor,key)===entry)
    const last={...actor.position}
    c.sim.endConcentration(state,actor)
    target.position=point(4)
    c.next()
    assert.deepEqual(actor.position,last)
    assert.equal(actor.movementSpent,0)
})
test("blocked, too small, dead or different trees do not consume a spell slot, stealth or concentration",()=>{
    for (const invalid of [{living:false},{width:4.9},{species:""},{species:"ash"}]) {
        refuse(journey({regions:[tree(2),tree(10,2,invalid)]}))
        refuse(journey({regions:[tree(2,2,invalid),tree(10)]}))
    }
    refuse(journey({walls:[wall(2)]}))
    refuse(journey({regions:[tree(2),tree(11,2,{}, {levels:["elsewhere"]})]}))
    refuse(journey({regions:[tree(2),tree(11,2,{}, {elevation:{bottom:149,top:170}})]}))
    const big=journey({regions:[tree(2,2,{width:10}),tree(12,2,{width:5})]})
    big.actor.size={width:2,height:2}
    refuse(big)
})
test("the trunk is not a destination square and a sealed exit cannot send a traveler through its enclosing wall",()=>{
    const walls=[wall(11,2,1),wall(12,2,1),{c:[1100,200,1200,200]},{c:[1100,300,1200,300]}]
    refuse(journey({walls}))
    const c=journey({walls,regions:[...pair(),tree(8)]})
    assert.ok(c.cast())
    assert.ok(c.actor.position.x<=9 && c.actor.position.x>=7)
})
test("movement uses actual speed, restrictions and remaining Dash rather than the unmodified sheet",()=>{
    for (const id of ["grappled","restrained","paralyzed","stunned"]) {
        const c=journey()
        c.actor.conditions.push({id})
        refuse(c)
    }
    for (const id of ["prone","exhaustion"]) {
        const c=journey()
        c.actor.conditions.push({id,level:2})
        c.actor.movementSpent=10
        refuse(c)
    }
    const busy=journey()
    busy.actor.movementSpent=21
    refuse(busy)
    const sprint=journey()
    sprint.actor.movementSpent=30
    sprint.actor.movementBonusFeet=10
    assert.ok(sprint.cast())
    assert.equal(sprint.actor.movementSpent,40)
    const held=journey()
    held.actor.conditions.push({id:"grappled"})
    held.actor.movementBonusFeet=40
    refuse(held)
})
test("an unseen target grants no exit information and a remembered location is not updated through a wall",()=>{
    const c=journey({regions:[...pair(),tree(20)],walls:[wall(5)]})
    c.target.position=point(22)
    assert.equal(srdActionScore(c),0)
    assert.equal(srdTargets(c).length,1)
    c.actor.memory.set(c.target.id,{id:c.target.id,position:point(13),size:{width:1,height:1}})
    assert.ok(srdActionScore(c)>0)
    c.turn()
    assert.ok(c.actor.position.x>=10 && c.actor.position.x<=12)
    const fresh=journey({regions:[...pair(),tree(20)],walls:[wall(5)]})
    fresh.actor.rally={position:point(13)}
    assert.ok(srdActionScore(fresh)>0)
    fresh.turn()
    assert.ok(fresh.actor.position.x>=10 && fresh.actor.position.x<=12)
})
test("a hidden or uninvolved opponent cannot lure a traveler and the AI stays with a target in reach",()=>{
    for (const patch of [{hidden:true},{engaged:false},{team:"neutral"},{dead:true},{currentHP:0}]) {
        const c=journey()
        Object.assign(c.target,patch)
        assert.equal(srdActionScore(c),0,JSON.stringify(patch))
    }
    const c=journey({x:2})
    assert.equal(srdActionScore(c),0)
    const afraid=journey()
    afraid.actor.conditions.push({id:"frightened",sourceCombatantId:afraid.target.id})
    refuse(afraid)
})
test("an early adjacent tree with no valid exit cannot hide a second tree and the 500-foot limit is inclusive",()=>{
    for (const x of [102,103]) {
        const c=journey()
        const scene=captureScene({id:"scene",width:12000,height:900,grid:{type:1,size:100,distance:5,units:"ft"},
            environment:{globalLight:{enabled:true,bright:true}},levels:[{id:"base",elevation:{bottom:0,top:20}}],
            regions:[tree(1,3,{species:"ash"}),tree(2),tree(x)]})
        c.state.scene=scene
        c.state.world=createSceneRuntime(scene)
        c.state.world.setTokens(c.state.combatants)
        c.target.position=point(110)
        if (x===103) refuse(c)
        else {
            assert.ok(c.cast())
            assert.ok(c.actor.position.x>=101)
        }
    }
})
test("a ward on the receiving tree prohibits arrival until its field ends",()=>{
    const c=journey({x:11,enemy:["antimagic-field"]})
    const action=c.target.actions.find(a=>a.srd?.key==="antimagic-field")
    assert.ok(resolveSrdAction({...c,actor:c.target,action}))
    refuse(c)
    c.actor.hidden=false
    c.actor.concentration=null
    c.sim.endConcentration(c.state,c.target)
    assert.ok(c.cast())
})
test("a failed cage escape consumes the attempt and movement without incorrectly relocating the actor",()=>{
    for (const bonus of [-20,30]) {
        const c=verticalScene(["forcecage"],{x:9,enemy:[key],regions:[tree(9),tree(18)]})
        c.action.srd.forceMode="box"
        assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
        const a=c.target
        a.saveBonuses.cha=bonus
        const action=a.actions.find(s=>s.srd?.key===key)
        a.actionSlotsRemaining=1
        const before={...a.position}
        assert.ok(c.sim.resolveTurnAction(c.state,a,action,c.roller,c.roundStats))
        assert.equal(a.movementSpent,10)
        assert.equal(a.treeStrideRound,c.state.round)
        if (bonus<0) assert.deepEqual(a.position,before)
        else assert.ok(a.position.x>=17)
    }
})

test("landing and payment on a verified scene require both a useful exit and the exact movement cost",async()=>{
    const {snapshot,outcomes,expectedOutcome,testEncounter}=await import("../../tools/combat-spell-checks.mjs")
    const {actor,action}=journey()
    const c=testEncounter(actor,action,key)
    const before=snapshot(c)
    assert.equal(expectedOutcome(key),"movement")
    assert.ok(!outcomes(c,before).includes("movement"))
    assert.ok(srdActionScore(c)>0)
    assert.ok(resolveSrdAction(c))
    assert.ok(outcomes(c,before).includes("movement"))
    const pos={...actor.position}
    actor.position=point(22,5)
    assert.ok(!outcomes(c,before).includes("movement"))
    actor.position=pos
    actor.movementSpent=5
    assert.ok(!outcomes(c,before).includes("movement"))
    actor.movementSpent=10
    actor.treeStrideRound=0
    assert.ok(!outcomes(c,before).includes("movement"))
})
test("disabling a blocked landing before the next round cannot spend movement or break concentration",()=>{
    const c=journey({regions:[...pair(),tree(19)]})
    assert.ok(c.cast())
    const pos={...c.actor.position}
    c.target.position=point(21)
    c.actor.conditions.push({id:"restrained"})
    c.next()
    assert.equal(c.actor.movementSpent,0)
    assert.ok(c.actor.concentration)
    assert.deepEqual(c.actor.position,pos)
    c.actor.conditions.length=0
    c.next()
    assert.ok(c.actor.position.x>=18)
})
test("a seeded series keeps the chosen exits private to each fight and the replay repeats the same route",()=>{
    const c=journey({regions:[...pair(),tree(21,12)]})
    const {sim,actor,state,target}=c
    sim.scene=state.scene
    sim.options.maxRounds=2
    sim.options.seed="trees"
    sim.options.showDebugRun=true
    target.actions=[]
    const before=JSON.stringify({actor,scene:sim.scene})
    const first=sim.runOnce(4)
    sim.runOnce(1)
    const again=sim.runOnce(4)
    assert.deepEqual(again,first)
    assert.equal(JSON.stringify({actor,scene:sim.scene}),before)
    assert.equal(first.party[0].actionUses[c.action.name],1)
    assert.equal(first.party[0].resourceUses["Ячейка 5 ур."],1)
})

test("a ten-round concentration cannot carry the druid to an eleventh exit on the expiring turn",()=>{
    const c=journey({regions:[...pair(),tree(19)]})
    assert.ok(c.cast())
    for(let i=0;i<9;i++) c.next()
    assert.equal(effect(c.actor,key)?.remaining,1)
    const from={...c.actor.position}
    c.target.position=point(21)
    c.next()
    assert.equal(c.actor.movementSpent,0)
    assert.deepEqual(c.actor.position,from)
    assert.ok(!effect(c.actor,key) && !c.actor.concentration)
})
test("an optional stride cannot break a useful concentration or overrule protection at low HP",()=>{
    const c=journey({walls:[wall(5)]})
    c.actor.memory.set(c.target.id,{id:c.target.id,position:point(14),size:c.target.size})
    const old=c.actor.concentration={id:"guard"}
    assert.equal(srdActionScore(c),0)
    assert.ok(c.actor.concentration===old)
    c.actor.concentration=null
    c.actor.currentHP=Math.floor(c.actor.maxHP/3)
    assert.equal(srdActionScore(c),6)
    c.actor.currentHP=c.actor.maxHP
    assert.ok(srdActionScore(c)>18)
    const seen=journey()
    assert.equal(srdActionScore(seen),6)
})

test("fear uses the last known position behind a wall and never follows the real hidden token",()=>{
    for (const actual of [8,22]) {
        const c=journey({x:actual,walls:[wall(5)]})
        c.actor.conditions.push({id:"frightened",sourceCombatantId:c.target.id})
        c.actor.memory.set(c.target.id,{id:c.target.id,position:point(14),size:c.target.size})
        refuse(c)
    }
})
test("only an isolated remembered enemy can make the druid prioritize a stride over preparation",()=>{
    const visible=journey({walls:[{...wall(5),sight:0}]})
    assert.ok(visible.state.world.canSee(visible.actor,visible.target))
    assert.equal(srdActionScore(visible),6)
    const c=journey({walls:[wall(5)]})
    c.actor.rally={position:point(14)}
    assert.equal(srdActionScore(c),6)
    c.actor.rally=null
    c.actor.memory.set(c.target.id,{id:c.target.id,position:point(14),size:c.target.size})
    assert.ok(srdActionScore(c)>18)
    c.actor.memory.set("another",{id:"another",position:point(15),size:c.target.size})
    assert.equal(srdActionScore(c),6)
})
