import test from "node:test"
import assert from "node:assert/strict"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"

const brush=(x,width=1)=>({id:"brush",shapes:[{type:"rectangle",x:x*100,y:0,width:width*100,height:1500}],
    behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["plants"]}}]})
const wall=(x,ds=0)=>({id:"door",c:[x*100,0,x*100,1500],door:1,ds,move:20,sight:20})
const route=({state,actor,target})=>state.world.path(actor,target,5,state.combatants)
const cost=c=>route(c).reduce((sum,s)=>sum+s.cost,0)
const cast=({sim,state,actor,action,roller,roundStats})=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
function lane(keys,x,width,extra={}) {
    const c=verticalScene(keys,{regions:[brush(x,width)],x:x+width+1,...extra})
    c.actor.abilityMods.str=0
    c.actor.abilityMods.dex=5
    c.actor.movementSpent=c.actor.diagonalSteps=0
    return c
}

test("a jump requires a real landing, cannot jump into occupied space or operate a door mid-air",()=>{
    const c=lane(["jump"],2,2)
    assert.equal(cost(c),25)
    assert.ok(cast(c))
    assert.deepEqual(route(c).map(s=>[s.x,s.cost,s.jump]),[[4,15,true]])
    c.target.position.x=4
    assert.equal(cost(c),20)
    const sealed=lane(["jump"],2,2,{walls:[wall(3,2)]})
    assert.ok(cast(sealed))
    assert.deepEqual(route(sealed),[])
    const closed=lane(["jump"],2,2,{walls:[wall(3)]})
    assert.ok(cast(closed))
    assert.ok(route(closed).some(s=>s.doorId==="door"))
    assert.ok(!route(closed).some(s=>s.jump && s.x===4))
})

test("a running leap needs ten feet on foot and uses the actual Strength score plus class bonuses",()=>{
    const still=lane([],2,1)
    const run=lane([],4,1)
    assert.equal(cost(still),15)
    assert.equal(cost(run),20)
    assert.equal(route(run).at(-1).jump,true)
    const thief=lane(["second-story-work"],4,2)
    assert.equal(cost(thief),25)
    thief.actor.abilityMods.dex=0
    assert.ok(cost(thief)>25)
    const champion=lane(["remarkable-athlete"],4,3)
    champion.actor.abilityMods.str=4
    assert.equal(cost(champion),30)
    const npc=FoundryActorAdapter.fromActor({type:"npc",id:"odd",system:{abilities:{str:{value:15,mod:2}}}})
    const {state,actor,target}=lane([],4,2)
    const copy=npc.cloneForRun(0)
    copy.position=actor.position
    assert.equal(state.world.path(copy,target,5,[copy,target]).at(-1).jump,true)
})
test("Otherworldly Leap is self-only, at will, and running distance is tripled just like Jump",()=>{
    const c=lane(["otherworldly-leap"],4,4)
    c.actor.spellSlots={}
    assert.ok(cast(c))
    assert.equal(cost(c),35)
    assert.equal(route(c).at(-1).jump,true)
    assert.equal(c.actor.resourcesUsed,0)
    assert.ok(!cast(c))
})

test("a jump consumes the full distance at once and cannot leave an actor suspended midway",()=>{
    const c=lane(["jump"],2,2)
    assert.ok(cast(c))
    const {sim,state,actor,roller,roundStats}=c
    const move=()=>sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    actor.movementSpent=20
    move()
    assert.equal(actor.position.x,1)
    actor.movementSpent=15
    move()
    assert.equal(actor.position.x,4)
    assert.equal(actor.movementSpent,30)
})
test("high jumps reach authored ledges with the same run-up and never tunnel between unrelated floors",()=>{
    const ledge={id:"rise",levels:["base","upper"],shapes:[{type:"rectangle",x:300,y:0,width:100,height:100}],
        behaviors:[{type:"changeLevel",system:{movementActions:["climb"]}}]}
    const world=createSceneRuntime(captureScene({width:1000,height:100,grid:{type:1,size:100,distance:5,units:"ft"},regions:[ledge],
        levels:[{id:"base",elevation:{bottom:0}},{id:"upper",elevation:{bottom:10}}]}))
    const a={id:"a",speed:30,position:{x:0,y:0,levelId:"base"},abilityMods:{str:1}}
    const b={id:"b",position:{x:4,y:0,levelId:"upper",elevation:10}}
    const last=()=>world.path(a,b,5,[a,b]).at(-1)
    assert.equal(last().cost,20)
    a.srdEffects=[{key:"jump"}]
    assert.equal(last().cost,10)
    assert.equal(last().jump,true)
    a.position.x=3
    assert.equal(last().cost,20)
})

test("Step of the Wind doubles jump distance only after paying the bonus action and ki",()=>{
    const c=lane(["step-of-the-wind"],2,1)
    const {actor,sim}=c
    const key=actor.srd.poolKeys["monks-focus"]="ki"
    actor.pools[key]=1
    assert.equal(cost(c),15)
    assert.ok(sim.bonusMovement(actor,true))
    assert.equal(cost(c),10)
    assert.equal(actor.pools[key],0)
    assert.equal(actor.resourcesUsed,1)
    assert.ok(!sim.bonusMovement(actor,true))
})

test("a jump-only ledge can require a short run-up that revisits an earlier square",()=>{
    const ledge={id:"rise",levels:["base","upper"],shapes:[{type:"rectangle",x:300,y:0,width:100,height:100}],
        behaviors:[{type:"changeLevel",system:{movementActions:["jump"]}}]}
    const world=createSceneRuntime(captureScene({width:500,height:100,grid:{type:1,size:100,distance:5,units:"ft"},regions:[ledge],
        levels:[{id:"base",elevation:{bottom:0}},{id:"upper",elevation:{bottom:5}}]}))
    const a={id:"a",speed:30,position:{x:2,y:0,levelId:"base"},abilityMods:{str:2}}
    const b={id:"b",position:{x:4,y:0,levelId:"upper",elevation:5}}
    const path=world.path(a,b,5,[a,b])
    assert.equal(path.at(-1)?.jump,true)
    assert.equal(path.reduce((s,p)=>s+p.cost,0),20)
})
