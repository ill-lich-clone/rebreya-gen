import test from "node:test"
import assert from "node:assert/strict"

import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {EncounterSimulator,DiceRoller,SimulationState} from "../../scripts/combat-simulator.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
import {fighter} from "../srd/duel.mjs"
import {strike,rule} from "./fixture.mjs"
import {battle} from "./battle.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const main=ix=>({id:"feat"+ix,name:"Черта",type:"feat",flags:{"rebreya-main":{managed:true,sourceType:"feat",
    featId:featByHeading.get(ix).id}},system:{}})
function archer({gear="handcrossbow",features=[1917],proficient=1,quantity=3,equipped=true,flags={}}={}){
    const props=["amm","lod"]
    if(gear==="lightcrossbow")props.push("two")
    const item={id:"bow",name:gear,type:"weapon",flags,system:{identifier:gear,properties:props,
        type:{baseItem:gear,value:"martialR"},range:{units:"ft",value:30,long:120},ammunition:{type:"bolt"},
        equipped,quantity:1,proficient,actionType:"rwak",damage:{parts:[["1d6+3","piercing"]]}}}
    const doc={id:"pc",name:"Ловкач",type:"character",items:[item,...features.map(main),
        {id:"attacks",type:"feat",name:"Extra Attack",system:{identifier:"extra-attack"}},
        {id:"class1",name:"Fighter",type:"class",system:{identifier:"fighter",levels:5}},
        {id:"bolts",type:"consumable",name:"Болты",system:{quantity,type:{value:"ammo",subtype:"bolt"}}}],
        system:{attributes:{hp:{max:44,value:44},ac:{value:16},prof:3},details:{level:5}}}
    const actor=FoundryActorAdapter.fromActor(doc,{team:"party"})
    actor.position={x:1,y:1}
    const target=fighter("other","enemy"),combatants=[actor,target]
    const sim=new EncounterSimulator({combatants})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.5})
    state.turn={actor}
    state.round=state.srdTurn=1
    const roller=new DiceRoller(()=>.4),roundStats=sim.createRoundStats(state)
    return {doc,actor,target,sim,state,roller,roundStats,
        ready:a=>sim.isActionAvailable(a,state.options,actor),
        action:actor.actions.find(a=>a.sourceId==="bow" && a.actionSlot==="action"),
        bonus:actor.actions.find(a=>a.sourceId==="bow" && a.actionSlot==="bonus"),
        use:a=>sim.resolveTurnAction(state,actor,a,roller,roundStats)}
}

test("Эксперт в арбалетах снимает перезарядку только у освоенных арбалетов и помеху вблизи",()=>{
    for(const [proficient,count] of [[0,1],[1,2]]){
        const c=archer({gear:"lightcrossbow",proficient})
        assert.equal(c.action.attackCount,count)
        assert.ok(!c.bonus)
        assert.ok(c.actor.srd.closeRanged)
        assert.ok(!c.sim.rangedPressure(c.state,c.actor))
        c.use(c.action)
        assert.equal(c.actor.pools["quantity:bolts"],3-count)
    }
    const standard=archer({features:[]})
    assert.equal(standard.action.attackCount,1)
    assert.ok(!standard.bonus)
    assert.ok(!standard.actor.srd.closeRanged)
})
test("Бонусный выстрел требует одноручной атаки и ровно один настоящий болт. С двумя болтами его сделать нельзя",()=>{
    for(const quantity of [2,3]){
        const c=archer({quantity})
        assert.ok(c.bonus)
        assert.equal(c.bonus.attackCount,1)
        assert.ok(!c.ready(c.bonus))
        assert.ok(readPreset(JSON.stringify({combatants:[c.actor]}),true))
        c.use(c.action)
        assert.equal(c.actor.pools["quantity:bolts"],quantity-2)
        assert.equal(c.ready(c.bonus),quantity===3)
        if(quantity===3){
            c.use(c.bonus)
            assert.equal(c.actor.pools["quantity:bolts"],0)
            assert.ok(c.actor.bonusSpent)
        }
    }
    const c=archer()
    c.sim.resolveAttackDamage(c.state,c.actor,c.target,strike({tags:["mwak","twoHanded","weaponAttack"]}),c.roller,c.roundStats)
    assert.ok(!c.ready(c.bonus))
    c.sim.resolveAttackDamage(c.state,c.actor,c.target,strike(),c.roller,c.roundStats)
    assert.ok(c.ready(c.bonus))
})
