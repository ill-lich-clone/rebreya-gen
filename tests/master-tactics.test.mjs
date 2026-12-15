import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel,CombatActionModel,EncounterSimulator,SimulationState,DiceRoller} from "../scripts/combat-simulator.mjs"
import {fighter} from "./srd/duel.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {startEncounter} from "../scripts/combat/scene-combat.mjs"
import {srdTargets,srdActionScore} from "../scripts/srd/targets.mjs"

const strike=(name="strike",more={})=>new CombatActionModel({id:name,name,type:"attack",damageFormula:"10",attackBonus:7,
    tags:["melee","weaponAttack","mwak"],range:5,...more})
const other=team=>team==="party"?"enemy":"party"
const pos=(x,y=2)=>({x,y,elevation:0,levelId:""})
const unit=(id,team,x,props={})=>new CombatantModel({id,name:id,team,tokenId:id,maxHP:65,AC:15,start:true,
    position:pos(x),speed:30,actions:[strike()],...props})
const gate={id:"door",c:[400,0,400,500],door:1,ds:0,move:1,sight:1,sound:1,light:1}
function setup(combatants,rating=10,walls){
    const scene=walls && captureScene({id:"room",width:1600,height:500,grid:{type:1,distance:5,size:100,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}},walls})
    const actor=combatants[0],action=actor.actions[0]
    const sim=new EncounterSimulator({scene,combatants,options:{seed:"master",showDebugRun:true,showDecisionReasons:true,
        useTacticalVariance:false,partyTacticalIntelligence:rating,enemyTacticalIntelligence:rating}})
    const fail=()=>assert.fail("a preview rolled dice")
    const state=new SimulationState({combatants,options:sim.options,rng:fail,tacticalRng:fail})
    state.round=1
    actor.actionSlotsRemaining=1
    if(scene) startEncounter(sim,state,scene)
    const move=()=>sim.prepareMovementForAction(state,actor,action,new DiceRoller(()=>.5),sim.createRoundStats(state))
    const pick=()=>sim.chooseTargets(state,actor,action)[0]?.id
    return {state,actor,action,sim,pick,move}
}

test("only an engaged enemy on ten follows a hidden moving hero rather than a stale sighting",()=>{
    for(const team of ["party","enemy"])for(const rating of [9,10]){
        const actor=unit("seeker",team,8),foe=unit("foe",other(team),13,{hidden:true})
        const c=setup([actor,foe],rating,[])
        actor.memory.set(foe.id,{id:foe.id,position:pos(2),size:foe.size})
        c.move()
        assert.equal(actor.position.x>8,team==="enemy" && rating===10,team+rating)
        assert.equal(c.pick(),undefined)
        assert.notEqual(actor.memory.get(foe.id)?.position?.x,13)
    }
})

test("master navigates a closed door before attacking and cannot see through locked or secret passages",()=>{
    for(const props of [{},{ds:2},{door:2},{door:0}]){
        const actor=unit("hunter","enemy",2),foe=unit("hero","party",6)
        const c=setup([actor,foe],10,[{...gate,...props}])
        assert.equal(c.pick(),undefined)
        c.move()
        assert.equal(c.pick(),Object.keys(props).length?undefined:foe.id)
        assert.equal(actor.actionSlotsRemaining,1)
    }
})

for(const team of ["party","enemy"]){
    test(team+" 10 reads the available slot and prefers to stop the loaded caster",()=>{
        const a=unit("attacker",team,2),guard=unit("guard",other(team),1)
        const nuke=new CombatActionModel({name:"blast",type:"save",damageFormula:"8d6",spellLevel:3,
            tags:["spell"],consumesSpellSlot:true,saveAbility:"dex",saveDC:17,range:60})
        const mage=unit("mage",other(team),3,{actions:[strike(),nuke],spellSlots:{3:{value:1,max:1}}})
        const c=setup([a,guard,mage])
        const before=JSON.stringify(mage)
        c.state.options[team+"TacticalIntelligence"]=9
        assert.equal(c.pick(),"guard")
        c.state.options[team+"TacticalIntelligence"]=10
        assert.equal(c.pick(),"mage")
        assert.equal(JSON.stringify(mage),before)
        mage.spellSlots[3].value=0
        assert.equal(c.pick(),"guard")
    })
    test(team+" 10 respects shield reactions and reevaluates after the reaction is spent",()=>{
        const a=unit("attacker",team,2),guard=unit("guard",other(team),1)
        const mage=unit("mage",other(team),3,{AC:13,actions:[strike(),new CombatActionModel({type:"reaction",
            actionSlot:"reaction",name:"Shield",reaction:{kind:"shield",acBonus:5}})]})
        const c=setup([a,guard,mage])
        assert.equal(c.pick(),"guard")
        assert.equal(mage.reactionAvailable,true)
        mage.reactionAvailable=false
        assert.equal(c.pick(),"mage")
    })
    test(team+" 10 spends a single-target save cantrip on the weaker save, even at higher HP",()=>{
        const a=fighter("caster",team,["sacred-flame"],{position:pos(2)})
        const hard=unit("hard",other(team),1,{currentHP:36,saveBonuses:{dex:14}})
        const easy=unit("easy",other(team),3,{saveBonuses:{dex:-2}})
        const c=setup([a,hard,easy],9)
        assert.equal(srdTargets(c)[0],hard)
        c.state.options[team+"TacticalIntelligence"]=10
        assert.equal(srdTargets(c)[0]?.id,easy.id)
        const score=srdActionScore(c)
        easy.saveBonuses.dex=14
        assert.ok(srdActionScore(c)<score)
    })
}

test("ten values a ready charged attack only while its cost and recharge are available",()=>{
    const a=unit("attacker","party",2),plain=unit("plain","enemy",1)
    const blast=new CombatActionModel({type:"damage",name:"nova",range:60,recharge:5,rechargeCharged:true,
        damageFormula:"40",costs:[{key:"charge",remaining:2,cost:2}]})
    const boss=unit("boss","enemy",3,{actions:[strike(),blast],pools:{charge:2}})
    const c=setup([a,plain,boss])
    assert.equal(c.pick(),"boss")
    assert.equal(boss.pools.charge,2)
    boss.pools.charge=1
    assert.equal(c.pick(),"plain")
    boss.pools.charge=2
    boss.actions[1].rechargeCharged=false
    assert.equal(c.pick(),"plain")
    c.state.options.useRecharge=false
    assert.equal(c.pick(),"boss")
})

test("an available Shield changes the chosen action, a spent reaction restores the attack",()=>{
    const save=new CombatActionModel({id:"save",type:"save",damageFormula:"10",saveDC:11,range:30})
    const a=unit("a","party",2,{actions:[strike(),save]})
    const mage=fighter("mage","enemy",["shield"],{position:pos(3),AC:15,saveBonuses:{dex:0}})
    const c=setup([a,mage])
    assert.ok(c.sim.findReactionAction([mage],"shield"))
    const choose=()=>c.sim.chooseAction(c.state,a).type
    assert.equal(choose(),"save")
    mage.reactionAvailable=false
    assert.equal(choose(),"attack")
})

test("a controller reads Wisdom and remaining legendary resistance before committing",()=>{
    const mage=fighter("mage","party",["hold-monster"],{position:pos(3)})
    const boss=unit("boss","enemy",2,{currentHP:44,saveBonuses:{wis:-2},srd:{monster:{legendaryResistance:true}},pools:{"legendary-resistance":1}})
    const soldier=unit("soldier","enemy",4,{saveBonuses:{wis:5}})
    const c=setup([mage,boss,soldier])
    assert.equal(srdTargets(c)[0]?.id,"soldier")
    assert.equal(boss.pools["legendary-resistance"],1)
    boss.pools["legendary-resistance"]=0
    assert.equal(srdTargets(c)[0]?.id,"boss")
    boss.saveBonuses.wis=16
    assert.equal(srdTargets(c)[0]?.id,"soldier")
})

test("enemy ten cannot start combat on behalf of unalerted reserves",()=>{
    const a=unit("watcher","enemy",2,{start:false}),b=unit("hero","party",9)
    const c=setup([a,b],10,[gate])
    assert.equal(a.engaged,false)
    assert.equal(c.state.noContact,true)
    assert.equal(c.pick(),undefined)
})

test("SRD missile prediction respects an unused Shield and a spent slot, without consuming either",()=>{
    const mage=fighter("mage","party",["magic-missile"],{position:pos(2)})
    const ward=fighter("ward","enemy",["shield"],{position:pos(3),currentHP:4,maxHP:40})
    const open=unit("open","enemy",5)
    const c=setup([mage,ward,open])
    const before=JSON.stringify(ward)
    assert.equal(srdTargets(c)[0]?.id,"open")
    assert.equal(JSON.stringify(ward),before)
    c.state.combatants=[mage,ward]
    assert.equal(srdActionScore(c),0)
    for(const slot of Object.values(ward.spellSlots)) slot.value=0
    assert.ok(srdActionScore(c)>0)
})

test("a high-HP vulnerable target beats a wounded immune target for the actual cantrip",()=>{
    const a=fighter("mage","party",["sacred-flame"],{position:pos(2)})
    const immune=unit("immune","enemy",1,{currentHP:10,immunities:["radiant"]})
    const easy=unit("easy","enemy",3,{vulnerabilities:["radiant"]})
    const c=setup([a,immune,easy])
    assert.equal(srdTargets(c)[0]?.id,"easy")
    c.state.rng=()=>.2
    assert.ok(c.sim.resolveTurnAction(c.state,a,c.action,new DiceRoller(()=>.2),c.sim.createRoundStats(c.state)))
    assert.equal(immune.currentHP,10)
    assert.ok(easy.currentHP<65)
    assert.ok(c.state.log.some(s=>s.includes("easy") && s.includes("10/10")))
})

test("a loaded legendary resistance redirects single-target damaging saves without spending it",()=>{
    const a=fighter("mage","party",["sacred-flame"],{position:pos(2)})
    const boss=unit("boss","enemy",1,{currentHP:35,saveBonuses:{dex:-1},srd:{monster:{legendaryResistance:true}},pools:{"legendary-resistance":1}})
    const guard=unit("guard","enemy",3,{saveBonuses:{dex:2}})
    const c=setup([a,boss,guard])
    assert.equal(srdTargets(c)[0]?.id,"guard")
    assert.equal(boss.pools["legendary-resistance"],1)
    boss.pools["legendary-resistance"]=0
    assert.equal(srdTargets(c)[0]?.id,"boss")
})

test("ten prefers a reliable hit over massive overkill with a low chance of hitting",()=>{
    const weak=strike("accurate",{attackBonus:14,damageFormula:"5"})
    const strong=strike("risky",{attackBonus:0,damageFormula:"40"})
    const a=unit("a","party",2,{actions:[strong,weak]})
    const b=unit("b","enemy",3,{currentHP:3})
    const c=setup([a,b])
    assert.equal(c.sim.chooseAction(c.state,a)?.name,"accurate")
    b.currentHP=60
    assert.equal(c.sim.chooseAction(c.state,a)?.name,"risky")
})

test("ten cannot use a hidden sheet behind a wall to alter a visible duel",()=>{
    const a=unit("a","party",2,{actions:[strike(),new CombatActionModel({name:"cold",type:"damage",damageFormula:"4",damageType:"cold",range:60})]})
    const b=unit("b","enemy",3)
    const d=unit("d","enemy",6,{vulnerabilities:["cold"],actions:[strike("huge",{damageFormula:"100"})]})
    const c=setup([a,b,d],10,[{...gate,door:0}])
    assert.equal(c.sim.chooseAction(c.state,a)?.name,"strike")
    assert.equal(c.pick(),"b")
    assert.ok(!c.state.log.some(s=>s.includes("huge")))
})

test("master falls back from an impassable window to a reachable hidden hero",()=>{
    const a=unit("a","enemy",3),seen=unit("seen","party",5),hidden=unit("other","party",0,{hidden:true})
    const c=setup([a,seen,hidden],10,[{...gate,door:0,sight:0}])
    assert.ok(c.state.world.canSee(a,seen))
    c.move()
    assert.ok(a.position.x<3)
    assert.equal(c.pick(),undefined)
})

test("a threatening lone target does not inflate ranged damage over a stronger attack after movement",()=>{
    const a=unit("a","party",1,{actions:[strike("close",{damageFormula:"14"}),
        strike("ranged",{range:60,tags:["rwak"],damageFormula:"10"})]})
    const b=unit("b","enemy",5,{actions:[strike("heavy",{damageFormula:"50"})]})
    const c=setup([a,b],10,[])
    assert.equal(c.sim.chooseAction(c.state,a)?.name,"close")
})

test("ten still finishes a one-hit-point opponent when a healthy peer is in reach",()=>{
    const actor=unit("actor","party",2)
    const c=setup([actor,unit("healthy","enemy",1),unit("weak","enemy",3,{currentHP:1})])
    assert.equal(c.pick(),"weak")
})

test("map knowledge never sends an enemy after a hero its declared action cannot target",()=>{
    const a=unit("a","enemy",1,{actions:[strike("pin",{srd:{proneOnly:true}})]})
    const b=unit("b","party",6,{hidden:true})
    const c=setup([a,b],10,[])
    c.move()
    assert.equal(a.position.x,1)
})

test("a higher slot for hold monster values only the additional targets in its actual group",()=>{
    const a=fighter("a","party",["hold-monster"],{position:pos(7)})
    const b=unit("b","enemy",2,{saveBonuses:{wis:-2}})
    const d=unit("d","enemy",4,{saveBonuses:{wis:4}})
    const c=setup([a,b,d])
    const one=srdActionScore(c)
    a.spellSlots[5].value=0
    const two=srdActionScore(c)
    assert.ok(two>one)
    d.saveBonuses.wis=14
    assert.ok(srdActionScore(c)<two)
    d.position=pos(14)
    assert.equal(srdActionScore(c),one)
    assert.equal(a.spellSlots[6].value,2)
})

for(const spells of [["sacred-flame"],["sacred-flame","guidance"]])
test("ten can burn a legendary resistance instead of idling or buffing an unneeded check: "+spells.join(", "),()=>{
    const a=fighter("a","party",spells,{position:pos(2)})
    const b=unit("b","enemy",4,{saveBonuses:{dex:-1},srd:{monster:{legendaryResistance:true}},pools:{"legendary-resistance":1}})
    const c=setup([a,b])
    assert.equal(c.sim.chooseAction(c.state,a)?.srd?.key,"sacred-flame")
    assert.equal(b.pools["legendary-resistance"],1)
    c.state.rng=()=>.2
    assert.ok(c.sim.resolveTurnAction(c.state,a,c.action,new DiceRoller(()=>.2),c.sim.createRoundStats(c.state)))
    assert.equal(b.currentHP,65)
    assert.equal(b.pools["legendary-resistance"],0)
})
