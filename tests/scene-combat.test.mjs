import test from "node:test"
import assert from "node:assert/strict"
import {EncounterSimulator as Sim,CombatantModel as Fighter, SimulationState, DiceRoller, CombatActionModel} from "../scripts/combat-simulator.mjs"
import {sceneEncounter} from "../scripts/combat/scene-import.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {startEncounter,changeDoor,closeForCover,takeTurnSight} from "../scripts/combat/scene-combat.mjs"
const map = {id:"house",width:5000,height:500,grid:{type:1,size:100,units:"ft",distance:5},environment:{globalLight:{enabled:true,bright:true}}}
const gate = {id:"gate",c:[300,0,300,500],door:1,ds:0,move:1,sight:1,sound:1,light:1}
const hit = {type:"damage",name:"Strike",range:5,damageFormula:"30"}
const bolt = {type:"damage",name:"Bolt",range:20,damageFormula:"4"}
test("a fighter saves Action Surge until a second action has a real target on the scene",()=>{
    const fighter=()=>unit("hero",1,{pools:{surge:2},srd:{features:{"action-surge":true},poolKeys:{"action-surge":"surge"}}})
    const foe=(x,maxHP)=>unit("foe",x,{actions:[],speed:0,start:true,maxHP})
    assert.equal(run([fighter(),foe(2,20)]).party[0].resourcesUsed,0)
    assert.equal(run([fighter(),foe(5,20)],[{...gate,ds:2}]).party[0].resourcesUsed,0)
    for (const x of [2,10]) {
        const r=run([fighter(),foe(x,x===2?60:20)])
        assert.equal(r.rounds,1)
        assert.equal(r.party[0].resourcesUsed,1)
        assert.equal(r.party[0].actionUses.Strike,x===2?2:1)
    }
})
for (const team of ["party","enemy"]) {
    for (const speed of [0,30]) test(`${team} can switch to a legal action before Dodge or spending its main action on Dash at speed ${speed}`,()=>{
        const actor=unit("hero",0,{team,speed,actions:[hit,bolt,{...bolt,name:"Disabled",disabled:true,damageFormula:"9"}]})
        const other=unit("foe",speed ? 9 : 3,{team:team==="party"?"enemy":"party",start:true,speed:0,maxHP:4,actions:[]})
        const r=run([actor,other])
        const uses=(team==="party"?r.party:r.enemies)[0].actionUses
        assert.equal(uses.Bolt,1,JSON.stringify(uses))
        assert.equal(uses.Dash,undefined)
        assert.equal(r.rounds,1)
    })
}
test("a bonus dash preserves the intended stronger attack and a blocked alternative cannot replace Dash",()=>{
    for(const bonus of [true,false]) {
        const actor=unit("hero",0,{actions:[hit,{...bolt,disabled:!bonus}],srd:{features:{"cunning-action":bonus}}})
        const r=run([actor,unit("foe",9,{actions:[],speed:0})])
        assert.equal(r.party[0].actionUses.Dash,1)
        assert.equal(r.party[0].actionUses.Strike,1)
        assert.equal(r.rounds,bonus?1:2)
    }
})
const unit = (id,x,props={})=>new Fighter({id,tokenId:id,name:id,team:id==="hero"?"party":"enemy",speed:30,maxHP:20,position:{x,y:2,levelId:"",elevation:0},initiativeBonus:id==="hero"?10:0,actions:[hit],...props})
function run(combatants, walls=[], extra={}) {
    const scene = captureScene({...map,walls,...extra})
    const sim = new Sim({scene,combatants,options:{useInitiative:false,useTacticalVariance:false,maxRounds:3,seed:"doors",showDebugRun:true}})
    const before=structuredClone(scene), r=sim.runOnce(4)
    assert.deepEqual(r,sim.runOnce(4))
    assert.deepEqual(scene,before)
    return r
}
test("all source tokens have independent identities, preserve exact coordinates and never write to Foundry",()=>{
    const actor={name:"x",id:"orc",uuid:"Actor.orc",type:"npc",items:[],system:{attributes:{hp:{max:20,value:18}}}}
    const source={...map,tokens:[{id:"a",actor,x:20,y:125,disposition:1},{id:"b",actor,x:380,y:125,disposition:-1},{id:"c",actor,x:700,y:200,disposition:0}]}
    const before=structuredClone(source)
    const {scene,combatants}=sceneEncounter(source)
    assert.equal(scene.tokens.length,3)
    assert.deepEqual(combatants.map(c=>c.team),["party","enemy","neutral"])
    assert.equal(new Set(combatants.map(c=>c.baseId)).size,3)
    assert.equal(combatants[0].cloneForRun().position.y,1.25)
    assert.deepEqual(source,before)
})
test("no contact through closed door, darkness or an unseen invisible hero",()=>{
    for(const [walls,extra,conditions] of [[[gate],{},[]],[[],{environment:{globalLight:{enabled:false}}},[]],[[],{},["invisible"]]]) {
        const r=run([unit("hero",1,{conditions}),unit("wait",5)],walls,extra)
        assert.deepEqual([r.winner,r.rounds,r.enemies.length],["noContact",0,0])
    }
})
test("a known starting foe behind an ordinary door requires opening it before striking for free",()=>{
    const r=run([unit("hero",1),unit("enemy",5,{start:true})],[gate])
    assert.equal(r.winner,"party")
    assert.equal(r.rounds,1)
    const open=r.events.findIndex(e=>e.type==="door"&&e.open)
    assert.ok(open>=0 && r.events.findIndex(e=>e.type==="damage")>open)
    assert.ok(r.events.some(e=>e.type==="move" && e.position.x>=3))
    assert.ok(r.events.some(e=>e.visible?.length))
})
test("locked and secret passages, walls and windows stop attacks and never turn into doors",()=>{
    for(const props of [{ds:2},{door:2},{door:0},{door:0,sight:0}]){
        const r=run([unit("hero",1,{actions:[{...hit,range:90}]}),unit("enemy",4,{start:true})],[{...gate,...props}])
        assert.equal(r.winner,"timeout")
        assert.equal(r.events.some(e=>["door","damage"].includes(e.type)),false)
    }
})
test("reinforcement hearing the final impact arrives before victory, isolated room is left alone",()=>{
    const r=run([unit("hero",1),unit("guard",2),unit("hear",6,{conditions:["blinded"]}),unit("sleep",20)],[{...gate,door:0,c:[1200,0,1200,500]}])
    assert.deepEqual(r.enemies.map(e=>e.name),["guard","hear"])
    assert.ok(r.events.some(e=>e.type==="join" && e.actorId.startsWith("hear")))
    assert.ok(r.rounds>=2)
})
test("neutral outside the affected area never acts, direct hostility recruits against the source",()=>{
    const actors=[unit("hero",1),unit("guard",2),unit("neutral",4,{team:"neutral"})]
    const scene=captureScene(map)
    const sim=new Sim({scene,combatants:actors})
    const state=new SimulationState({combatants:actors,options:sim.options})
    startEncounter(sim,state,scene)
    assert.equal(sim.getTurnOrder(state).length,2)
    sim.applyDamage(state,actors[0],actors[2],new CombatActionModel(hit),1,sim.createRoundStats(state))
    assert.equal(actors[2].team,"enemy")
    assert.equal(sim.getTurnOrder(state).length,3)
})
test("Cunning Action and Step of the Wind can use bonus dash before a melee action",()=>{
    for(const key of ["cunning-action","step-of-the-wind"]) {
        const actor=unit("hero",0,{pools:{ki:1},srd:{features:{[key]:true},poolKeys:{"monks-focus":"ki"}}})
        const r=run([actor,unit("foe",9)])
        assert.equal(r.rounds,1,key)
        assert.equal(r.party[0].resourcesUsed,key==="step-of-the-wind"?1:0)
        assert.equal(r.party[0].actionUses.Dash,1)
    }
})
test("Thief's Reflexes is one extra turn at initiative minus ten in round one only",()=>{
    const actor=unit("hero",0,{srd:{features:{"thiefs-reflexes":true}},initiativeBonus:6})
    const r=run([actor,unit("foe",1,{start:true})],[{...gate,c:[100,0,100,500],door:0}])
    assert.deepEqual(r.events.filter(e=>e.type==="turn"&&e.round===1).map(e=>e.actorId),["hero-0","foe-0","hero-0"])
    assert.equal(r.party[0].turns,4)
})
test("a wounded combatant may shut an adjacent open door when it blocks a threat",()=>{
    const r=run([unit("hero",2,{currentHP:6,actions:[{...hit,range:20,damageFormula:"1"}]}),unit("foe",4)],[{...gate,ds:1}])
    assert.ok(r.events.some(e=>e.type==="door"&&!e.open))
})
test("a wounded ally does not immediately shut a passage another ally just opened to advance",()=>{
    const hero=unit("hero",4), guard=unit("guard",2,{start:true,currentHP:5})
    const scout=unit("scout",2,{position:{x:2,y:1},start:true})
    const combatants=[hero,guard,scout]
    const scene=captureScene({...map,walls:[gate]})
    const sim=new Sim({combatants,scene})
    const state=new SimulationState({combatants,options:sim.options})
    state.round=2
    startEncounter(sim,state,scene)
    assert.ok(changeDoor(sim,state,scout,"gate",true))
    closeForCover(sim,state,guard)
    assert.ok(state.world.doors.get("gate"))
})
test("last contact is cleared when the remembered square is visibly empty without learning the unseen position",()=>{
    const hero=unit("hero",2),foe=unit("guard",1,{start:true})
    const combatants=[hero,foe]
    const scene=captureScene({...map,walls:[gate]})
    const sim=new Sim({combatants,scene})
    const state=new SimulationState({combatants,options:sim.options})
    startEncounter(sim,state,scene)
    takeTurnSight(sim,state,foe)
    assert.ok(foe.memory.has(hero.id))
    hero.position.x=6
    takeTurnSight(sim,state,foe)
    assert.equal(foe.memory.size,0)
    assert.equal(state.world.canSee(foe,hero),false)
})

test("an unreachable remembered contact does not hide an adjacent reachable one",()=>{
    const lower={...gate,id:"south",c:[300,300,300,400]}
    const upper={...gate,id:"north",c:[300,100,300,200]}
    const wall=(i)=>({...gate,id:"wall"+i,door:0,c:[300,i*100,300,i*100+100]})
    const hero=unit("hero",2), ally=unit("fallen",2,{team:"party",position:{x:2,y:1},currentHP:0,lifeState:"unstable"})
    const first=unit("first",3,{start:true,position:{x:3,y:1}})
    const second=unit("second",3,{start:true,position:{x:3,y:3}})
    const combatants=[hero,ally,first,second]
    const scene=captureScene({...map,width:600,walls:[upper,lower,wall(0),wall(2),wall(4)]})
    const sim=new Sim({combatants,scene})
    const state=new SimulationState({combatants,options:sim.options})
    startEncounter(sim,state,scene)
    for (const foe of [first,second]) hero.memory.set(foe.id,{id:foe.id,position:{...foe.position},size:foe.size})
    assert.ok(!state.world.canSee(hero,second))
    sim.prepareMovementForAction(state,hero,hero.actions[0],{},sim.createRoundStats(state))
    assert.ok(state.world.doors.get("south"))
    assert.ok(sim.canActionAffectAnyTarget(state,hero,hero.actions[0]))
})
test("four-on-four runs on a partitioned map do not get stuck cycling stale leads or adjacent doors",()=>{
    const scene=captureScene({id:"keep",grid:map.grid,environment:{globalLight:{enabled:true}},width:5000,height:5000,
        walls:Array.from({length:50},(_,i)=>({id:"wall"+i,c:[200,i*100,200,i*100+100],
            door:[0,2,4,6].includes(i)?1:0,ds:0,move:1,sound:1,sight:1,light:1})),
        lights:[{x:240,y:200,config:{dim:30,bright:15}}]})
    const strike=new CombatActionModel({name:"Strike",type:"attack",attackBonus:5,damageFormula:"1d8",range:5,tags:["melee"]})
    const combatants=["party","enemy"].flatMap(team=>Array.from({length:4},(_,i)=>new Fighter({
        id:(team==="party"?"hero":"foe")+i,name:(team==="party"?"Hero":"Foe")+i,team,maxHP:23,AC:15,
        position:{x:team==="party"?0:3,y:i*2},actions:[strike],start:true})))
    const sim=new Sim({scene,combatants,options:{seed:"audit-perf",maxRounds:40,showDebugRun:false,useDeathSaves:false}})
    for(const i of [36,67]) assert.equal(sim.runOnce(i).timeout,false,"run "+i)
})
test("a hidden hero crossing a dark room is not tracked from the GM view",()=>{
    const r=run([unit("hero",1,{hidden:true}),unit("foe",3)])
    assert.equal(r.winner,"noContact")
})
test("Feral Instinct has advantage at initiative",()=>{
    const actor=unit("hero",0,{srd:{features:{"feral-instinct":true}},initiativeBonus:0})
    const sim=new Sim({combatants:[actor]})
    const state=new SimulationState({combatants:[actor],options:sim.options})
    sim.rollInitiative(state,{d20:mode=>mode?.advantage?19:3})
    assert.equal(actor.initiative,19)
})
test("scene magic can open an ordinary distant door and snuff a torch without changing the snapshot",()=>{
 const actors=[unit("hero",0,{senses:{darkvision:60}}),unit("foe",7,{start:true})]
 const scene=captureScene({...map,environment:{globalLight:{enabled:false}},walls:[{...gate,c:[500,0,500,500]}],
    lights:[{id:"torch",x:150,y:250,config:{bright:25,animation:{type:"torch"}}},{id:"lamp",x:700,y:250,config:{bright:5}}]})
 const sim=new Sim({scene,combatants:actors})
 const state=new SimulationState({combatants:actors,options:sim.options})
 startEncounter(sim,state,scene)
 const actor=actors[0],initial=structuredClone(scene)
 for (const key of ["mage-hand","unseen-servant","thaumaturgy"]) {
    const action=new CombatActionModel({type:"srd",srd:{key},range:30})
    assert.equal(state.world.door("gate",true,actor,actors),false)
    assert.equal(sim.sceneDoorForSpell(state,actor,action),"gate")
    assert.ok(sim.resolveSceneSpell({state,actor,action}))
    assert.ok(state.world.doors.get("gate"))
    assert.ok(state.world.door("gate",false,actor,actors,30))
 }
 assert.equal(state.world.illumination(actor),"bright")
 const action=new CombatActionModel({type:"srd",srd:{key:"prestidigitation"},range:10})
 assert.ok(sim.resolveSceneSpell({state,actor,action}))
 assert.equal(state.world.illumination(actor),"dark")
 assert.equal(state.world.illumination(actors[1]),"bright")
 assert.deepEqual(scene,initial)
})
test("all beneficiaries of an entrancing distraction have a reduced passive Perception against other creatures",()=>{
 const target=unit("guard",2,{passivePerception:13})
 const sim=new Sim()
 target.srdEffects=[{key:"enthrall",actorId:"mage"}]
 assert.equal(sim.perception(target,{id:"mage"}),13)
 assert.equal(sim.perception(target,{id:"ally"}),8)
})
test("duplicate manual rows form up locally while a token never multiplies",()=>{
    const hero=unit("hero",1,{quantity:4})
    const foe=unit("foe",7,{tokenId:"",start:true,quantity:3})
    const r=run([hero,foe])
    const positions=r.events.find(e=>e.type==="start").tokens.map(t=>[t.position.x,t.position.y].join(","))
    assert.equal(positions.length,4)
    assert.equal(new Set(positions).size,4)
})
test("summons cannot avert defeat when their whole party has fallen and death saves are off",()=>{
    const dead=unit("hero",1,{currentHP:0})
    const sim=new Sim({combatants:[dead]})
    const state=new SimulationState({combatants:[dead,unit("foe",4)],options:sim.options})
    sim.addCombatant(state,unit("ally",0,{team:"party"}),dead)
    assert.equal(sim.getWinner(state),"enemy")
})
test("a status set and a configured sanctuary are included even without embedded effects",()=>{
    const actor={type:"npc",name:"Mage",id:"m",system:{},items:[],statuses:new Set(["blinded"]),flags:{"rebreya-gen":{refuge:{sceneId:"house",x:9,y:7,elevation:10,levelId:"roof"}}}}
    const {combatants:[hero]}=sceneEncounter({...map,tokens:[{id:"m",actor,x:500,y:200,disposition:1}]})
    assert.ok(hero.conditions.some(c=>c.id==="blinded"))
    assert.equal(hero.cloneForRun().refuge.x,9)
})
test("the simulation cannot share a mutable spell or token state between runs",()=>{
    const c=unit("hero",1,{pools:{ki:2},srd:{features:{"cunning-action":true}},light:{bright:5,dim:10}})
    const other=c.cloneForRun()
    other.pools.ki=0
    other.srd.features["cunning-action"]=false
    other.light.bright=0
    assert.equal(c.pools.ki,2)
    assert.equal(c.srd.features["cunning-action"],true)
    assert.equal(c.light.bright,5)
})
test("charm does not waste a ranged action on its source while another enemy is reachable",()=>{
    const actor=unit("hero",1,{actions:[hit,bolt],conditions:[{id:"charmed",sourceCombatantId:"caster"}]})
    const r=run([actor,unit("caster",2,{actions:[]}),unit("other",6,{actions:[],maxHP:4})])
    assert.equal(r.enemies.find(c=>c.name==="other").currentHP,0)
    assert.equal(r.enemies.find(c=>c.name==="caster").currentHP,20)
    assert.equal(r.party[0].actionUses.Bolt,undefined)
})
test("frightened actors on a scene stay back and use a ranged option",()=>{
    const actor=unit("hero",1,{actions:[hit,bolt],conditions:[{id:"frightened",sourceCombatantId:"source"}]})
    const r=run([actor,unit("source",4,{actions:[],maxHP:4})])
    assert.equal(r.party[0].actionUses.Bolt,1)
    assert.equal(r.events.find(e=>e.type==="action").position.x,1)
})
test("an out-of-range variant cannot inflate a weaker fallback",()=>{
    const weak={...bolt,name:"Weak",damageFormula:"1",alternatives:[hit]}
    const actor=unit("hero",1,{actions:[{...hit,damageFormula:"100"},weak,bolt],speed:0})
    const r=run([actor,unit("foe",4,{actions:[],maxHP:4})])
    assert.equal(r.party[0].actionUses.Bolt,1)
    assert.equal(r.rounds,1)
})
for(const team of ["party","enemy"]) {
    test(`${team} evaluates intervening cover when selecting a ranged target`,()=>{
        const other=team==="party"?"enemy":"party"
        const shooter=unit("hero",1,{team,start:true,actions:[{type:"attack",name:"Shot",range:60,damageFormula:"1d8",attackBonus:5}]})
        const covered=unit("a",5,{team:other,start:true})
        const clear=unit("b",1,{team:other,start:true,position:{x:1,y:0}})
        const actors=[shooter,covered,clear,unit("block",3,{team,start:true})]
        const scene=captureScene(map)
        const sim=new Sim({scene,combatants:actors,options:{useTacticalVariance:false,[team+"TacticalIntelligence"]:10}})
        const state=new SimulationState({combatants:actors,options:sim.options})
        startEncounter(sim,state,scene)
        assert.equal(state.world.cover(shooter,covered),2)
        assert.equal(state.world.cover(shooter,clear),0)
        assert.equal(sim.chooseTargets(state,shooter,shooter.actions[0])[0]?.id,"b")
        state.options[team+"TacticalIntelligence"]=1
        assert.equal(sim.chooseTargets(state,shooter,shooter.actions[0])[0]?.id,"a")
    })
}
test("a tactical melee actor closes on a wounded target within walking range without chasing a distant one",()=>{
    const actor=unit("hero",8,{actions:[{...hit,damageFormula:"6"}]})
    const actors=[actor,unit("near",5),unit("wounded",12,{currentHP:4}),unit("distant",20,{currentHP:1})]
    const scene=captureScene(map)
    const sim=new Sim({scene,combatants:actors,options:{partyTacticalIntelligence:10}})
    const state=new SimulationState({combatants:actors,options:sim.options})
    startEncounter(sim,state,scene)
    assert.equal(sim.chooseMovementTarget(state,actor,actor.actions[0]).id,"wounded")
    state.options.partyTacticalIntelligence=1
    assert.equal(sim.chooseMovementTarget(state,actor,actor.actions[0]).id,"near")
})
test("a nearer foe behind an impassable window does not prevent engaging a reachable enemy",()=>{
    const guard=unit("window",3,{actions:[],start:true})
    const accessible=unit("outside",1,{position:{x:1,y:7},actions:[]})
    const r=run([unit("hero",1),guard,accessible],[{...gate,door:0,sight:0,c:[300,0,300,1000]}],{height:1000})
    assert.equal(r.enemies.find(c=>c.name==="outside").currentHP,0)
    assert.equal(r.enemies.find(c=>c.name==="window").currentHP,20)
})
test("a disabled or dead participant cannot warn unseen guards by movement",()=>{
    const r=run([unit("hero",1),unit("foe",2,{conditions:["incapacitated"]}),unit("blind",11,{conditions:["blinded"]})])
    assert.equal(r.enemies.length,0)
})
test("a dead foe does not disappear from the map but cannot become an active participant",()=>{
    const r=run([unit("hero",1),unit("foe",2),unit("corpse",4,{currentHP:0,dead:true})])
    assert.equal(r.enemies.length,1)
    assert.equal(r.events.at(-1).tokens.length,3)
})
test("counterspell on teleport observes origin, charges one slot to each and consumes only one bonus action",()=>{
    const step={name:"Misty Step",type:"effect",effect:{kind:"misty-step"},tags:["spell","misty-step"],range:30,actionSlot:"bonus",spellLevel:2,consumesSpellSlot:true}
    const counter={name:"Counterspell",type:"srd",srd:{key:"counterspell"},tags:["spell"],actionSlot:"reaction",spellLevel:3,consumesSpellSlot:true}
    const hero=unit("hero",7,{actions:[step],spellSlots:{2:{max:2,value:2}}})
    const foe=unit("foe",8,{actions:[counter],srd:{features:{counterspell:true}},spellSlots:{3:{max:2,value:2}}})
    const scene=captureScene(map),sim=new Sim({combatants:[hero,foe],scene})
    const state=new SimulationState({combatants:[hero,foe],options:sim.options})
    startEncounter(sim,state,scene)
    sim.teleport(state,hero,{x:2,y:2},hero.actions[0])
    assert.deepEqual([hero.position.x,hero.bonusSpent,hero.spellSlots[2].value,foe.reactionAvailable,foe.spellSlots[3].value],[7,true,1,false,1])
})
test("an immobilizing opportunity hit cancels the pending step without knocking out the mover",()=>{
    const hero=unit("hero",2,{actions:[hit]})
    const enemy=unit("foe",1,{actions:[{...hit,type:"attack",tags:["melee"],attackBonus:20,damageFormula:"1",conditionPayload:{id:"restrained",durationRounds:2}}]})
    const scene=captureScene(map),sim=new Sim({combatants:[hero,enemy],scene})
    const state=new SimulationState({combatants:[hero,enemy],options:sim.options})
    startEncounter(sim,state,scene)
    sim.resolveOpportunityAttacks(state,hero,hero.position,{...hero.position,x:3},{d20Result:()=>({value:14,rolls:[14]}),roll:()=>1},sim.createRoundStats(state))
    assert.equal(hero.currentHP,19)
    assert.ok(hero.conditions.some(c=>c.id==="restrained"))
    assert.equal(hero.position.x,2)
})
test("noise through an opaque door is only a direction and not a reachable threat",async()=>{
    const {observe}=await import("../scripts/combat/scene-combat.mjs")
    const hero=unit("hero",2)
    const enemy=unit("foe",3,{start:true,actions:[{...hit,type:"attack",tags:["melee"]}]})
    const scene=captureScene({...map,walls:[{...gate,sound:0}]})
    const sim=new Sim({scene,combatants:[hero,enemy]}),state=new SimulationState({combatants:[hero,enemy],options:sim.options})
    startEncounter(sim,state,scene)
    observe(sim,state,enemy,30)
    assert.ok(!state.world.canSee(hero,enemy))
    assert.equal(hero.memory.has(enemy.id),false)
    assert.notDeepEqual(hero.rally?.position,enemy.position)
    assert.deepEqual(sim.getReachThreats(state,hero),[])
})
test("a token retains class senses, actions and pools from the saved actor",async()=>{
    const {FoundryActorAdapter}=await import("../scripts/foundry-actor-adapter.mjs")
    const source="Compendium.dnd5e.classfeatures.Item.fjsBk7zxoAbLf8ZI"
    const actor={id:"r",uuid:"Actor.r",name:"Rogue",type:"character",system:{details:{level:14}},items:[
        {id:"id",name:"Blindsense",type:"feat",_stats:{compendiumSource:source},system:{}}]}
    const preview=FoundryActorAdapter.fromActor(actor)
    assert.equal(preview.senses.blindsense,10)
    assert.equal(preview.senses.blindsight,0)
    const {combatants:[c]}=sceneEncounter({...map,tokens:[{id:"actor",actor,x:50,y:50,disposition:1}]})
    assert.deepEqual(c.senses,preview.senses)
    assert.equal(c.srd.features.blindsense,true)
    assert.deepEqual(c.actions.map(a=>a.id),preview.actions.map(a=>a.id))
    assert.deepEqual(c.pools,preview.pools)
})

test("a hidden GM token reveals itself even on a miss, retaining advantage only on its first shot",()=>{
    const foe=unit("archer",2,{hidden:true,actions:[{type:"attack",name:"Shot",attackBonus:-40,range:30,damageFormula:"1",tags:["ranged"]}]})
    const result=run([foe,unit("hero",1)])
    assert.equal(result.winner,"party")
    const shot=result.debugLog.find(line=>line.includes("[attack] archer"))
    assert.match(shot,/advantage/)
    assert.match(shot,/miss/)
    assert.equal(foe.hidden,true)
    assert.equal(result.events.filter(e=>e.type==="reveal").length,1)
    assert.ok(result.events.some(e=>e.type==="reveal" && e.actorId===result.enemies[0].id))
})
test("automatic damage breaks GM hiding but preserves magical invisibility and exact input state",()=>{
    const foe=unit("mage",2,{hidden:true,actions:[bolt]})
    assert.equal(run([foe,unit("hero",1)]).winner,"party")
    const invisible=unit("mage",2,{hidden:true,actions:[bolt],conditions:[{id:"invisible"}]})
    const result=run([invisible,unit("hero",1)])
    assert.ok(result.events.find(e=>e.type==="reveal"))
    assert.ok(invisible.hidden)
    assert.equal(result.enemies[0].damageTaken,0)
})
test("manually added or moved units must fit on a free cell, including level and wall constraints",()=>{
    const hero=unit("hero",1,{tokenId:""})
    const pos={x:1,y:2,levelId:"ground",elevation:0}
    const extra={levels:[{id:"ground",elevation:{bottom:0,top:20}}]}
    for(const edit of [{x:-1},{y:5},{x:4},{levelId:"ceiling"},{elevation:NaN},{elevation:30},{x:2.5}]) {
        const foe=unit("foe",4,{position:{...pos,x:4}})
        hero.position={...pos,...edit}
        assert.throws(()=>run([hero,foe],[gate],extra),/позиц|расстановк|разместить/i,JSON.stringify(edit))
    }
})
test("unaltered positions of authored tokens are preserved even if overlapping, a drag into an occupied cell is rejected",()=>{
    const tokens=["hero","foe"].map(id=>({id,disposition:id==="hero"?1:-1,x:100,y:200}))
    const one=unit("hero",1),two=unit("foe",1)
    assert.doesNotThrow(()=>run([one,two],[],{tokens}))
    tokens[0].x=300
    assert.throws(()=>run([one,two],[],{tokens}),/позиц|расстановк|разместить/i)
    one.position.x=2
    assert.doesNotThrow(()=>run([one,two],[],{tokens}))
})

test("metric steps spend exactly 9 and 12 metres, an extra cell requires dashing",()=>{
    for(const steps of [6,8]) for(const x of [steps+2,steps+3]) {
        const hero=unit("hero",1,{movement:{units:"m",speeds:{walk:steps*1.5}}})
        const result=run([hero,unit("foe",x)],[],{grid:{...map.grid,units:"m",distance:1.5}})
        const first=result.debugLog.filter(line=>line.startsWith("Раунд 1: "))
        assert.equal(first.some(line=>line.includes("[dash] hero")),x===steps+3)
        assert.equal(result.winner,x===steps+2?"party":"enemy")
    }
})

test("one unreadable synthetic actor leaves its token and one warning without rereading any actor getter",()=>{
    const hero={id:"hero",type:"character",items:[],system:{attributes:{hp:{max:30,value:27}}}}
    const reads=[0,0]
    const tokens=[{id:"a",name:"Hero",disposition:1,get actor(){reads[0]++;return hero}},
        {id:"b",name:"Damaged",x:200,get actor(){reads[1]++;throw Error("invalid delta")}}]
    const {combatants,scene,warnings}=sceneEncounter({...map,tokens})
    assert.deepEqual(reads,[1,1])
    assert.deepEqual(combatants.map(c=>c.tokenId),["a"])
    assert.deepEqual(scene.tokens.map(t=>t.id),["a","b"])
    assert.equal(warnings.filter(s=>s.includes("Damaged")).length,1)
    assert.ok(!("actor" in scene.tokens[0]))
    assert.deepEqual(structuredClone(scene),scene)
})

test("a guard follows a sixty-foot alert through a remote ordinary door after its ally falls",()=>{
    const door={...gate,c:[800,0,800,500],sound:0}
    const r=run([unit("alarm",2,{speed:0,actions:[],initiativeBonus:12}),unit("hero",1,{maxHP:80}),unit("reserve",13)],[door])
    assert.ok(r.events.some(e=>e.type==="join" && e.actorId.startsWith("reserve")))
    assert.ok(r.events.some(e=>e.type==="door" && e.actorId.startsWith("reserve") && e.open))
    assert.equal(r.winner,"party")
    assert.equal(r.enemies.length,2)
})
test("following an alert never updates its bearing from an unseen token or tracks it past the hearing range",async()=>{
    const {observe}=await import("../scripts/combat/scene-combat.mjs")
    const once=x=>{
        const hero=unit("hero",5), guard=unit("reserve",16,{start:true}), combatants=[hero,guard]
        const scene=captureScene({...map,walls:[{...gate,door:0,c:[500,0,500,500],sound:0}]})
        const sim=new Sim({scene,combatants})
        const state=new SimulationState({combatants,options:sim.options})
        startEncounter(sim,state,scene)
        hero.hidden=true
        observe(sim,state,hero,60)
        assert.equal(guard.rally.position.x,13)
        hero.position.x=x
        const arrivals=[]
        for(let i=0;i<4;i++) {
            guard.movementSpent=guard.movementBonusFeet=0
            sim.prepareMovementForAction(state,guard,guard.actions[0],{},sim.createRoundStats(state))
            arrivals.push(guard.position.x)
        }
        assert.ok(guard.position.x<13 && guard.position.x>=4,JSON.stringify(arrivals))
        assert.equal(guard.memory.size,0)
        return arrivals
    }
    assert.deepEqual(once(0),once(2))
})
test("a nearer door across a solid wall does not mask a reachable passage when searching for contact",()=>{
    const walls=[
        {...gate,id:"bogus",c:[100,0,100,500]},
        {...gate,id:"stone",door:0,c:[200,0,200,500]},
        {...gate,id:"right",c:[700,0,700,500]}
    ]
    const r=run([unit("hero",2),unit("enemy",8,{start:true,speed:0,actions:[]})],walls)
    assert.ok(r.events.some(e=>e.type==="door" && e.open))
    assert.equal(r.winner,"party")
})

test("a fighter crosses an allied space only when it can reach the free exit, paying before it attacks",()=>{
    for (const [speed,slots,distance,spent,dash] of [[5,1,0,0,0],[10,0,0,0,0],[10,1,2,15,1],[15,1,2,15,0]]) {
        const pos=x=>({x,y:0,elevation:0,levelId:""})
        const hero=unit("hero",0,{position:pos(0),speed})
        const ally=unit("ally",1,{team:"party",position:pos(1)})
        const foe=unit("foe",3,{start:true,position:pos(3)})
        const combatants=[hero,ally,foe]
        const scene=captureScene({...map,height:100,width:500})
        const sim=new Sim({combatants,scene})
        const state=new SimulationState({combatants,options:sim.options})
        startEncounter(sim,state,scene)
        hero.actionSlotsRemaining=slots
        hero.movementSpent=hero.movementBonusFeet=0
        sim.prepareMovementForAction(state,hero,hero.actions[0],{},sim.createRoundStats(state))
        assert.equal(hero.position.x,distance,speed+"/"+slots)
        assert.equal(ally.position.x,1)
        assert.equal(hero.movementSpent,spent)
        assert.equal(hero.actionUses.Dash ?? 0,dash)
        assert.equal(hero.actionSlotsRemaining,slots-dash)
        assert.ok(state.world.canPlace(hero,hero.position,combatants))
    }
})
test("opening a door during the crossing never leaves the mover stacked with an ally when the target becomes visible",()=>{
    const along=(id,team,x)=>unit(id,x,{team,position:{x,y:0},start:true})
    const hero=along("hero","party",0)
    hero.actions=[new CombatActionModel(bolt)]
    const ally=along("ally","party",1)
    const foe=along("foe","enemy",3)
    const combatants=[hero,ally,foe]
    const scene=captureScene({...map,height:100,width:500,walls:[{...gate,c:[200,0,200,100]}]})
    const sim=new Sim({combatants,scene})
    const state=new SimulationState({combatants,options:sim.options})
    startEncounter(sim,state,scene)
    hero.movementSpent=0
    sim.prepareMovementForAction(state,hero,hero.actions[0],{},sim.createRoundStats(state))
    assert.ok(state.world.doors.get("gate"))
    assert.equal(hero.position.x,2)
    assert.equal(hero.movementSpent,15)
    assert.equal(ally.position.x,1)
})

test("an alert bearing respects square diagonal cost and reaches a door in the last quarter of the signal radius",async()=>{
    const {observe}=await import("../scripts/combat/scene-combat.mjs")
    for (const [diagonals,span] of [[0,12],[1,8],[2,8],[4,8],[5,8],[3,6]]) {
        const hero=unit("hero",2)
        const guard=unit("reserve",2+span,{start:true,position:{x:2+span,y:2+span}})
        const combatants=[hero,guard]
        const scene=captureScene({...map,width:1700,height:1700,grid:{...map.grid,diagonals},
            walls:[{...gate,sound:0,c:[400,0,400,1700]}]})
        const sim=new Sim({combatants,scene})
        const state=new SimulationState({combatants,options:sim.options})
        startEncounter(sim,state,scene)
        hero.hidden=true
        observe(sim,state,hero,60)
        assert.ok(guard.rally)
        for (let i=0;i<3 && !state.world.doors.get("gate");i++) {
            guard.movementSpent=guard.movementBonusFeet=0
            guard.actionSlotsRemaining=1
            sim.prepareMovementForAction(state,guard,guard.actions[0],{},sim.createRoundStats(state))
        }
        assert.ok(state.world.doors.get("gate"),String(diagonals))
        assert.equal(guard.memory.size,0)
    }
})

test("visual reinforcements remember the last visible square through a closing door without tracking movement behind it",()=>{
    const hero=unit("hero",2),guard=unit("guard",10)
    const combatants=[hero,guard,unit("sentinel",22,{start:true})]
    const scene=captureScene({...map,walls:[gate]})
    const sim=new Sim({combatants,scene})
    const state=new SimulationState({combatants,options:sim.options})
    startEncounter(sim,state,scene)
    assert.equal(guard.engaged,false)
    assert.ok(changeDoor(sim,state,hero,"gate",true))
    assert.ok(guard.engaged)
    assert.ok(changeDoor(sim,state,hero,"gate",false))
    hero.position.x=0
    takeTurnSight(sim,state,guard)
    assert.equal(guard.memory.get(hero.id)?.position.x,2)
    assert.ok(!guard.rally)
    assert.equal(state.world.canSee(guard,hero),false)
    sim.prepareMovementForAction(state,guard,guard.actions[0],null,sim.createRoundStats(state))
    assert.ok(guard.position.x<10)
})

test("a reinforcement can take a pending initiative slot but never recovers a slot which already passed",()=>{
    for(const [bonus,round] of [[5,1],[15,2]]) {
        const first=unit("hero",2,{initiativeBonus:10,actions:[{...hit,damageFormula:"1"}]})
        const reserve=unit("reserve",6,{initiativeBonus:bonus,actions:[{...bolt,damageFormula:"1"}],maxHP:90})
        const witness=unit("witness",14,{initiativeBonus:1,start:true,actions:[],speed:0})
        const result=run([first,reserve,witness],[gate])
        const joins=result.events.filter(e=>e.type==="join" && e.actorId==="reserve-0")
        assert.equal(joins.length,1)
        assert.equal(joins[0].round,1)
        const turns=result.events.filter(e=>e.type==="turn" && e.actorId==="reserve-0").map(e=>e.round)
        assert.equal(turns[0],round)
        assert.equal(new Set(turns).size,turns.length)
    }
})
test("old wounds do not count as HP lost in this fight, including a scene without enemy contact",()=>{
    const actor=unit("hero",1,{maxHP:30,currentHP:12,speed:0,actions:[]})
    const guard=unit("guard",5,{actions:[bolt],speed:0})
    for (const [walls,loss] of [[[gate],0],[[],4]]) {
        const scene=captureScene({...map,walls})
        const sim=new Sim({combatants:[actor,guard],scene,options:{maxRounds:1,useInitiative:false,seed:"wounds"}})
        const result=sim.runMany({iterations:2})
        assert.equal(result.partyStats[0].averageRemainingHP,12-loss)
        assert.equal(result.partyStats[0].averageHpLost,loss)
        assert.equal(result.partyStats[0].averageDamageTaken,loss)
    }
})

function alarmScene(sound=0,x=13) {
    const sentry=unit("sentry",2,{start:true})
    const reserve=unit("reserve",x),hero=unit("hero",1)
    const combatants=[sentry,reserve,hero]
    const scene=captureScene({...map,walls:[{...gate,door:0,c:[800,0,800,500],sound}]})
    const sim=new Sim({scene,combatants,options:{showDebugRun:true,seed:"alarm"}})
    const state=new SimulationState({combatants,options:sim.options})
    startEncounter(sim,state,scene)
    assert.ok(!reserve.engaged && sentry.engaged)
    return {state,sentry,reserve,hero,call:()=>takeTurnSight(sim,state,sentry),
        alarms:()=>state.events.filter(e=>e.type==="alert")}
}

test("Silence prevents the first alarm without spending it, the next opportunity warns reinforcements once",()=>{
    for (const reason of ["silenced","silence","field","source"]) {
        const {state,sentry,reserve,hero,call,alarms}=alarmScene()
        if (reason==="field") state.world.setZones([{id:"hush",kind:"silence",position:{...sentry.position},radius:5}])
        else if (reason==="source") sentry.srdSilenced=true
        else sentry.conditions.push({id:reason})
        call()
        assert.ok(sentry.memory.has(hero.id))
        assert.ok(!sentry.alerted,reason)
        assert.ok(!reserve.engaged)
        assert.equal(alarms().length,0)
        state.world.setZones([])
        sentry.conditions=[]
        sentry.srdSilenced=false
        state.round++
        call()
        assert.ok(sentry.alerted)
        assert.equal(alarms().length,1)
        assert.ok(reserve.engaged && reserve.rally?.alert)
        call()
        assert.equal(alarms().length,1)
    }
})

test("a deaf speaker still raises the alarm, a distant, shielded or deaf listener cannot hear it",()=>{
    for (const mode of ["deaf","wall","far","boundary","intervening"]) {
        const {state,sentry,reserve,call,alarms}=alarmScene(mode==="wall"?1:0,mode==="far"?15:14)
        sentry.conditions.push({id:"deafened"})
        if (mode==="deaf") reserve.conditions.push({id:"deafened"})
        if (mode==="intervening") state.world.setZones([{id:"hush",kind:"silence",position:{x:5,y:2},radius:5}])
        call()
        assert.equal(alarms().length,1,mode)
        assert.equal(reserve.engaged,mode==="boundary",mode)
        call()
        assert.equal(alarms().length,1)
    }
})

const lane={...gate,door:0,c:[1100,300,1100,500]}
const shot={type:"attack",tags:["ranged","weaponAttack"],name:"Shot",attackBonus:80,damageFormula:"40",range:100}
function reinforcements(conditions=[],x=13,y=3){return [unit("hero",1,{actions:[shot]}),unit("guard",13),unit("reserve",x,{position:{x,y,levelId:"",elevation:0},conditions})]}

function impactTrial(conditions=[],extra=[],debug=true,units=reinforcements(conditions)){
    const [actor,guard,reserve]=units
    const scene=captureScene({...map,walls:[lane,...extra]})
    const sim=new Sim({scene,combatants:units,options:{showDebugRun:debug,useDeathSaves:true}})
    const state=new SimulationState({combatants:units,options:sim.options,rng:()=>.6})
    startEncounter(sim,state,scene)
    state.round=1
    const hit=(action={},value=.6)=>{
        const roller=state.roller=new DiceRoller(()=>value)
        return sim.resolveAttackDamage(state,actor,guard,new CombatActionModel({...shot,damageFormula:"2",
            damageType:"piercing",...action}),roller,sim.createRoundStats(state))
    }
    assert.ok(!reserve.engaged && !state.world.canSee(reserve,actor) && !state.world.canHear(reserve,actor,30))
    return {sim,state,actor,guard,reserve,hit}
}

test("the last shot reaches nearby witnesses before victory even when the shooter is around a corner",()=>{
    for (const conditions of [[],["deafened"],["blinded"],["blinded","deafened"]]){
        const result=run(reinforcements(conditions),[lane])
        const expected=conditions.length<2
        assert.equal(result.enemies.length,expected?2:1,conditions.join())
        const joins=result.events.filter(e=>e.type==="join" && e.actorId==="reserve-0")
        assert.equal(joins.length,Number(expected))
        assert.equal(result.events.filter(e=>e.type==="turn" && e.actorId==="reserve-0" && e.round===1).length,Number(expected))
        if (expected) assert.ok(joins[0].round===1 && result.rounds>1)
        if (expected && !conditions.includes("blinded")) {
            const step=result.events.find(e=>e.type==="move" && e.actorId==="reserve-0")
            assert.ok(step && step.position.x===13 && step.position.y===2)
            assert.ok(step.visible.includes("hero-0"))
        }
    }
})

test("a witness sees only the wounded ally's position, a listener gets a bearing and neither learns the shooter",()=>{
    for (const saw of [true,false]){
        const {reserve,guard,actor,state,hit}=impactTrial([saw?"deafened":"blinded"])
        assert.ok(hit())
        assert.ok(reserve.engaged && reserve.joinedRound===1)
        assert.equal(reserve.memory.size,0)
        assert.notDeepEqual(reserve.rally.position,actor.position)
        const first=structuredClone(reserve.rally)
        assert.equal(first.position.y===guard.position.y,saw)
        assert.ok(hit())
        guard.position.y=0
        assert.deepEqual(reserve.rally,first)
        assert.equal(state.events.filter(e=>e.type==="join" && e.actorId===reserve.id).length,1)
    }
})

test("an actual physical hit has sound through immunity but no visible wound, misses and a silent spell have no impact noise",()=>{
    for (const hears of [true,false]){
        const c=impactTrial([hears?"blinded":"deafened"])
        c.guard.immunities=["piercing"]
        c.hit({},0)
        assert.ok(!c.reserve.engaged)
        c.hit({tags:["spell","ranged","rsak"]})
        assert.ok(!c.reserve.engaged)
        c.hit()
        assert.equal(c.guard.currentHP,c.guard.maxHP)
        assert.equal(c.reserve.engaged,hears)
    }
})

test("no impact alert through closed doors, silence, incapacity, extreme distance or neutral allegiance",()=>{
    const door={...gate,id:"second",c:[1100,300,5000,300]}
    const closed=impactTrial([],[door])
    closed.hit()
    assert.ok(!closed.reserve.engaged)
    for (const [name,patch] of [["silence",{srdSilenced:true}],["neutral",{team:"neutral"}],
        ["stunned",{conditions:[{id:"stunned"}]}],["too far",{position:{x:22,y:3,elevation:0,levelId:""}}]]) {
        const c=impactTrial(["blinded"])
        Object.assign(c.reserve,patch)
        c.hit()
        assert.ok(!c.reserve.engaged,name)
    }
    const c=impactTrial(["blinded"])
    c.sim.applyDamage(c.state,c.actor,c.guard,{...shot,environmental:true},2,c.sim.createRoundStats(c.state))
    c.sim.applyDamage(c.state,c.guard,c.guard,shot,2,c.sim.createRoundStats(c.state))
    assert.ok(!c.reserve.engaged)
})

test("recording a scene frame never consumes a creature's Hide or changes the next observation",()=>{
    for (const debug of [true,false]){
        const {sim,state,actor,guard}=impactTrial([],[],debug)
        actor.sneaking=true
        actor.sneakingFrom=new Set([guard.id])
        sim.emit(state,"turn",guard)
        if (debug) assert.ok(state.events.at(-1).visible.includes(actor.id))
        assert.ok(actor.sneaking)
        assert.deepEqual([...actor.sneakingFrom],[guard.id])
        assert.ok(state.world.canSee(guard,actor))
        assert.ok(!actor.sneaking && !actor.sneakingFrom)
    }
})

test("a reserve whose turn passed waits for next round and the replay matches the non-recorded resolution",()=>{
    const combatants=reinforcements()
    combatants[2].initiativeBonus=20
    const scene=captureScene({...map,walls:[lane]})
    const original=structuredClone({scene,combatants})
    const simulate=showDebugRun=>new Sim({scene,combatants,options:{showDebugRun,seed:"doors",
        maxRounds:4,useTacticalVariance:false,useInitiative:false}}).runOnce(4)
    const {events,debugLog,...replay}=simulate(true)
    const {events:none,debugLog:log,...batch}=simulate(false)
    assert.deepEqual(batch,replay)
    assert.equal(events.filter(e=>e.actorId==="reserve-0" && e.type==="join").length,1)
    assert.equal(events.find(e=>e.actorId==="reserve-0" && e.type==="turn")?.round,2)
    assert.deepEqual(structuredClone({scene,combatants}),original)
})

test("a finished reserve list does not inspect the whole roster on further hits",()=>{
    const c=impactTrial([],[],false)
    let checks=0
    const sight=c.state.world.canSee
    c.state.world.canSee=(a,...rest)=>{
        if (a===c.reserve) ++checks
        return sight(a,...rest)
    }
    for(let i=0;i<5;i++)c.hit()
    assert.equal(checks,1)
})

const bend=(ds=1)=>[
    {...gate,id:"north",door:0,c:[700,0,700,300]},
    {...gate,ds,c:[700,300,700,500]},
    {...gate,id:"south",door:0,c:[700,500,700,1200]}
]
const corner=(x,y)=>({x,y,levelId:"",elevation:0})
test("an ordinary open passage is an investigation lead when a starting foe is around the bend",()=>{
    const routes=[]
    for (const ds of [1,0]) for (const y of [0,9]) {
        const hero=unit("hero",2,{position:corner(2,0)})
        const foe=unit("foe",11,{start:true,position:corner(11,y),actions:[],speed:0})
        const r=run([hero,foe],bend(ds),{height:1200})
        assert.equal(r.winner,"party",ds+"/"+y)
        const doors=r.events.filter(e=>e.type==="door")
        assert.deepEqual(doors.map(e=>e.open),ds?[]:[true])
        const steps=r.events.filter(e=>e.type==="move" && e.actorId.startsWith("hero"))
        assert.ok(steps.length>=8)
        assert.ok(steps.some(e=>e.position.x>=7 && [3,4].includes(e.position.y)))
        assert.ok(r.events.findIndex(e=>e.type==="damage")>r.events.indexOf(steps[0]))
        if(ds)routes.push(steps.slice(0,2).map(e=>e.position))
    }
    assert.deepEqual(routes[0],routes[1],"the unseen enemy's location cannot guide the first steps")
})

test("checking an open passage needs an active encounter, ordinary visibility and real movement",()=>{
    const hero=()=>unit("hero",2,{speed:5,position:corner(2,0)})
    const foe=start=>unit("foe",11,{start,position:corner(11,0),actions:[],speed:0})
    const ignored=run([hero(),foe(false)],bend(),{height:1200})
    assert.equal(ignored.winner,"noContact")
    for(const [walls,extra] of [
        [bend(),{environment:{globalLight:{enabled:false}}}],
        [bend().map(w=>w.door?{...w,door:2}:w),{}]
    ]) {
        const r=run([hero(),foe(true)],walls,{height:1200,...extra})
        assert.ok(r.timeout)
        assert.ok(r.events.every(e=>!["door","move","damage"].includes(e.type)))
    }
    const slow=run([hero(),foe(true)],bend(),{height:1200})
    const moves=slow.events.filter(e=>e.type==="move")
    assert.ok(moves.length>=3)
    assert.ok(moves.filter(e=>e.round===1).length<=2)
    assert.ok(moves.some(e=>e.round>1))
    assert.ok(slow.events.every(e=>!["door","damage"].includes(e.type)))
})

test("the first square past an open door may be transit through an ally but never a stopping square",()=>{
    const walls=bend()
    walls[1].c=[700,300,700,400]
    walls[2].c=[700,400,700,1200]
    const hero=unit("hero",2,{position:corner(2,0)})
    const foe=unit("foe",11,{start:true,speed:0,actions:[],position:corner(11,0)})
    const ally=unit("friend",7,{team:"party",actions:[],position:corner(7,3),speed:0})
    const r=run([hero,foe,ally],walls,{height:1200})
    assert.equal(r.winner,"party")
    const moves=r.events.filter(e=>e.type==="move" && e.actorId.startsWith("hero"))
    const crossing=moves.findIndex(e=>e.position.x===7 && e.position.y===3)
    assert.ok(crossing>=0)
    assert.equal(moves[crossing+1]?.round,moves[crossing].round)
    assert.ok(moves[crossing+1].position.x>=7)
    assert.ok(r.events.every(e=>e.type!=="door"))
})

test("a search for an unseen foe stops after checking open passages once",()=>{
    const walls=[...bend(),...bend().map(w=>({...w,id:w.id+"2",c:w.c.map((a,i)=>i%2?a:a+500)}))]
    const hero=unit("hero",2,{position:corner(2,0)})
    const foe=unit("foe",20,{start:true,speed:0,actions:[],position:corner(20,0),hidden:true})
    const snapshot=captureScene({...map,height:1200,walls})
    const sim=new Sim({scene:snapshot,combatants:[hero,foe],options:{maxRounds:9,seed:"inspections",showDebugRun:true}})
    const r=sim.runOnce(4)
    assert.ok(r.timeout)
    const moves=r.events.filter(e=>e.type==="move" && e.actorId.startsWith("hero"))
    for(const x of [7,12]) assert.equal(moves.filter(e=>e.position.x===x).length,1)
    assert.ok(moves.at(-1).round<5)
    assert.ok(r.events.every(e=>e.type!=="door" && e.type!=="damage"))
    assert.deepEqual(sim.runOnce(4),r)
})

test("a one-cell corridor beyond the opening is enough to see a foe along the wall",()=>{
    const walls=bend()
    walls[1].c=[700,300,700,400]
    walls[2].c=[700,400,700,1200]
    walls.push({...gate,id:"far",door:0,c:[800,0,800,1200]})
    const hero=unit("hero",2,{position:corner(2,0)})
    const foe=unit("foe",7,{start:true,speed:0,actions:[],position:corner(7,0)})
    const r=run([hero,foe],walls,{height:1200})
    assert.equal(r.winner,"party")
    assert.ok(r.events.some(e=>e.type==="move" && e.position.x===7 && e.position.y===3))
    assert.ok(r.events.every(e=>e.type!=="move" || e.position.x<=7))
})

test("a remembered flyer above a closed door can be pursued without granting vertical reach",()=>{
    for (const height of [20,0]) {
        const guard=unit("hero",2,{actions:[{...bolt,range:60},hit]})
        const foe=unit("dragon",9,{start:true,position:{x:9,y:2,levelId:"",elevation:height}})
        const combatants=[guard,foe]
        const scene=captureScene({...map,width:1200,walls:[{...gate,ds:1}]})
        const sim=new Sim({combatants,scene})
        const state=new SimulationState({combatants,options:sim.options})
        state.round=1
        startEncounter(sim,state,scene)
        takeTurnSight(sim,state,guard)
        assert.equal(guard.memory.get(foe.id)?.position.elevation,height)
        assert.ok(changeDoor(sim,state,guard,"gate",false))
        assert.ok(!state.world.canSee(guard,foe))
        state.round++
        sim.prepareMovementForAction(state,guard,guard.actions[0],{},sim.createRoundStats(state))
        assert.ok(state.world.doors.get("gate"),"reopen door for height "+height)
        assert.ok(sim.canTarget(state,guard,foe,guard.actions[0]))
        assert.ok(!sim.canTarget(state,guard,foe,guard.actions[1]))
        assert.equal(guard.position.elevation,0)
        assert.equal(guard.position.x,2)
        assert.equal(foe.position.elevation,height)
    }
})

test("an engaged scout searches the door instead of chasing a visible ally's spells and steps",async()=>{
    const {observe}=await import("../scripts/combat/scene-combat.mjs")
    const scout=unit("hero",2)
    const ally=unit("mage",0,{team:"party"})
    const enemy=unit("foe",5,{start:true})
    const reserve=unit("guard",7)
    const scene=captureScene({...map,walls:[{...gate,sound:0}]})
    const combatants=[scout,ally,enemy,reserve]
    const sim=new Sim({scene,combatants})
    const state=new SimulationState({combatants,options:sim.options})
    startEncounter(sim,state,scene)
    assert.equal(reserve.engaged,false)
    observe(sim,state,enemy,30)
    assert.ok(reserve.engaged && reserve.rally,"same-side noise can still recruit a reserve")
    assert.ok(scout.rally && !scout.memory.size)
    const contact=structuredClone(scout.rally)
    assert.equal(state.world.canSense(scout,ally),true)
    for(const feet of [10,15,30,60]) {
        observe(sim,state,ally,feet)
        assert.deepEqual(scout.rally,contact)
    }
    scout.rally=null
    sim.observeSpell(state,ally,{type:"srd",srd:{vocal:true}})
    assert.ok(!scout.rally)
    observe(sim,state,ally,60,true)
    assert.ok(scout.rally?.alert)
    const signal=structuredClone(scout.rally)
    observe(sim,state,ally,10)
    assert.deepEqual(scout.rally,signal)
    scout.rally=null
    ally.position={...ally.position,x:4}
    state.world.setTokens(combatants)
    assert.equal(state.world.canSense(scout,ally),false)
    observe(sim,state,ally,30)
    assert.ok(scout.rally && !scout.rally.alert && !scout.memory.size)
})

test("after a free door opening an armed caster sees the troll before spending the action",async()=>{
    const {fighter}=await import("./srd/duel.mjs")
    for(const team of ["party","enemy"]) for(const mode of ["closed","visible","locked","resist","only","disabled"]) {
        const actor=fighter("mage",team,["chill-touch"],{position:{x:2,y:2,levelId:"",elevation:0},start:true})
        const touch=actor.actions.find(a=>a.srd?.key==="chill-touch")
        const shot=new CombatActionModel({type:"attack",name:"Bow",damageFormula:"1d6",range:60,
            tags:["ranged","weaponAttack","rwak"],attackBonus:6,uses:3})
        actor.actions.push(shot)
        const troll=unit("troll",6,{start:true,maxHP:70,currentHP:40,speed:0,actions:[],
            team:team==="enemy"?"party":"enemy",srd:{monster:{troll:true,regeneration:10}}})
        if(mode==="resist") {
            troll.srdRegenBlocked=true
            troll.immunities=["necrotic"]
        }
        if(mode==="only") actor.actions=[shot]
        if(mode==="disabled") touch.disabled=true
        const scene=captureScene({...map,walls:[{...gate,ds:mode==="locked"?2:1}]})
        const sim=new Sim({scene,combatants:[actor,troll],options:{useTacticalVariance:false,showDebugRun:true,seed:"ambush"}})
        const state=new SimulationState({combatants:[actor,troll],options:sim.options,rng:()=>.6})
        state.round=1
        const dice=state.roller=new DiceRoller(()=>.6)
        const slots=structuredClone(actor.spellSlots)
        const counts=[]
        const pick=sim.chooseAction
        sim.chooseAction=function(s,t,opts){
            const a=pick.call(this,s,t,opts)
            if(!opts?.slot || opts.slot==="action") counts.push([a?.name,!!opts?.immediate])
            return a
        }
        startEncounter(sim,state,scene)
        if(mode!=="locked" && mode!=="visible") {
            // The enemy needs a remembered contact to search beyond the gate.
            takeTurnSight(sim,state,actor)
            assert.ok(actor.memory.has(troll.id))
            assert.ok(changeDoor(sim,state,actor,"gate",false))
        }
        assert.equal(state.world.canSee(actor,troll),mode==="visible")
        sim.runTurn(state,actor,dice,sim.createRoundStats(state))
        const actions=state.events.filter(e=>e.type==="action" && e.actorId===actor.id)
        const label=team+"/"+mode+" "+JSON.stringify(counts)
        assert.deepEqual(actor.spellSlots,slots)
        if(mode==="locked"){
            assert.equal(actions.length,0,label)
            assert.equal(troll.currentHP,40)
            assert.equal(shot.usesRemaining,3)
            continue
        }
        const cast=mode==="visible" || mode==="closed"
        assert.deepEqual(actions.map(e=>e.name),[cast?touch.name:shot.name],label)
        if(mode!=="visible") {
            const door=state.events.findIndex(e=>e.type==="door" && e.open && e.actorId===actor.id)
            assert.ok(door>=0 && door<state.events.indexOf(actions[0]),label)
        }
        if(mode==="closed")assert.deepEqual(counts,[[shot.name,false],[touch.name,true]],label)
        if(mode==="visible")assert.deepEqual(counts,[[touch.name,false]],label)
        if(mode==="only" || mode==="disabled")assert.deepEqual(counts,[[shot.name,false]],label)
        assert.ok(troll.currentHP<40,label)
        assert.equal(shot.usesRemaining,cast?3:2,label)
        assert.equal(!!troll.srdEffects?.some(e=>e.key==="chill-touch"),cast,label)
    }
})

test("a blinded legendary creature uses only attacks that can reach a target located by tremorsense",()=>{
    for (const [x,sense,expected] of [[1,60,"Shot"],[6,60,"Claw"],[1,0,null]]) {
        const weapon={type:"attack",actionSlot:"legendary",legendaryCost:1,attackBonus:99}
        const claw={...weapon,name:"Claw",damageFormula:"12",tags:["weaponAttack","mwak","melee"],reach:5}
        const shot={...weapon,name:"Shot",damageFormula:"3",tags:["weaponAttack","rwak","ranged"],range:60,
            alternatives:[claw]}
        const actor=unit("hunter",7,{speed:30,start:true,conditions:["blinded"],senses:{tremorsense:sense},
            actions:[shot],legendaryActionsMax:1})
        const hero=unit("hero",x,{start:true,actions:[]})
        const combatants=[hero,actor]
        const scene=captureScene({...map,walls:[]})
        const sim=new Sim({scene,combatants,options:{useTacticalVariance:false,enemyTacticalIntelligence:10,showDebugRun:true}})
        const state=new SimulationState({combatants,options:sim.options,rng:()=>.6})
        state.round=1
        state.roller=new DiceRoller(()=>.6)
        startEncounter(sim,state,scene)
        assert.equal(state.world.canSee(actor,hero),false)
        assert.equal(state.world.canSense(actor,hero),!!sense)
        assert.equal(sim.chooseLegendaryAction(state,actor)?.name??null,expected)
        assert.equal(actor.legendaryActionsRemaining,1)
        sim.resolveLegendaryActions(state,hero,state.roller,sim.createRoundStats(state))
        assert.equal(actor.legendaryActionsRemaining,sense?0:1)
        assert.equal(hero.currentHP,expected==="Claw"?8:expected==="Shot"?17:20)
        assert.equal(actor.position.x,7)
        if (sense) assert.ok(state.log.some(line=>line.includes("[attack]") && line.includes("disadvantage")),state.log.join(" / "))
    }
})

test("direct tactics leave the passage open after a hit while tactical fighters can take cover",()=>{
    for (const team of ["party","enemy"]) for (const level of [0,1,2,3,4,5,6,8,10]) {
        const actor=unit("guard",2,{start:true,currentHP:5,team})
        const other=unit("hero",4,{start:true,team:team==="party"?"enemy":"party"})
        const combatants=[actor,other]
        const scene=captureScene({...map,walls:[gate]})
        const sim=new Sim({combatants,scene,options:{[team+"TacticalIntelligence"]:level}})
        const state=new SimulationState({combatants,options:sim.options})
        state.round=1
        startEncounter(sim,state,scene)
        assert.equal(changeDoor(sim,state,actor,"gate",true),true)
        closeForCover(sim,state,actor)
        assert.equal(state.world.doors.get("gate"),level<=5,team+" "+level)
        assert.equal(scene.walls[0].ds,0)
    }
})
