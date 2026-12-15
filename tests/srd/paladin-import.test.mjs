import test from "node:test"
import assert from "node:assert/strict"
import {item,setup} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"

function paladin(level,flag=false) {
    const actor={type:"character",name:"Паладин",id:"p",uuid:"Actor.p",flags:flag?{"rebreya-gen":{hero:{}}}:{},
        items:[{type:"class",id:"p",system:{identifier:"paladin",levels:level}},item("lay-on-hands"),
            ...(level>=6?[item("aura-of-protection")]:[])],
        system:{details:{level},attributes:{hp:{value:50,max:50},prof:3},abilities:{cha:{mod:4}}}}
    return FoundryActorAdapter.fromActor(actor,{team:"party",source:{position:{x:1,y:2}}}).cloneForRun(0)
}
test("Aura of Protection is active at level six and includes death saves of a nearby ally",()=>{
    for (const [level,y,present] of [[5,2,false],[6,2,true],[7,2,true],[17,5,false],[18,5,true]]) {
        const p=paladin(level)
        p.position.y=y
        const {sim,actor,state}=setup([],[],[p])
        const roller=new DiceRoller(()=>.25)
        actor.currentHP=0
        actor.lifeState="unstable"
        sim.rollDeathSave(state,actor,roller)
        assert.equal(actor.deathSuccesses,Number(present),String(level))
        assert.equal(sim.rollPassiveSaveAuraBonus(state,actor,"dex",roller).total,present?4:0)
        p.conditions.push({id:"unconscious"})
        assert.equal(sim.rollPassiveSaveAuraBonus(state,actor,"death",roller).total,0)
    }
})
test("Lay on Hands from an installed SRD feature costs an action with or without a generator flag",()=>{
    for(const flag of [false,true]) {
        const p=paladin(6,flag)
        const choices=p.actions.filter(a=>a.tags.includes("lay-on-hands"))
        assert.equal(choices.length,1)
        assert.equal(choices[0].actionSlot,"action")
        const {actor,state,sim,roller,roundStats}=setup([],[],[p])
        actor.currentHP=0
        actor.lifeState="unstable"
        assert.ok(sim.resolveTurnAction(state,p,choices[0],roller,roundStats))
        assert.ok(actor.currentHP>0)
        assert.equal(p.actionSlotsRemaining,0)
        assert.ok(!p.bonusSpent)
    }
})

test("паладин 2014 без карточки использует действие, при неизвестной редакции сохраняется прежняя модель",()=>{
    for(const rules of ["2014","2024",undefined]) for(const fromItem of [true,false]) {
        const cls={identifier:"paladin",levels:7,source:{rules}}
        const actor={type:"character",id:"reserve",name:"Паладин",items:fromItem?[{id:"class",type:"class",system:cls}]:[],
            system:{details:{level:7},classes:fromItem?{}:{paladin:cls},attributes:{hp:{max:41,value:41},prof:3},abilities:{cha:{mod:4}}}}
        const before=JSON.stringify(actor)
        const result=FoundryActorAdapter.fromActor(actor)
        const actions=result.actions.filter(a=>a.tags.includes("lay-on-hands"))
        assert.equal(actions.length,1)
        assert.equal(actions[0].actionSlot,rules==="2014"?"action":"bonus")
        assert.equal(actions[0].healingFormula,"35")
        assert.ok(result.warnings.some(s=>s.includes("Наложение рук")))
        assert.equal(result.passiveEffects.find(e=>e.kind==="aura-of-protection")?.auraRadius,10)
        assert.equal(JSON.stringify(actor),before)
    }
})
