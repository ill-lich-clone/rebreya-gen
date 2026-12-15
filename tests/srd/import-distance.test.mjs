import test from "node:test"
import assert from "node:assert/strict"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {SimulationState,DiceRoller,EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {recoverObject} from "../../scripts/srd/objects.mjs"
import {fighter} from "./duel.mjs"

const gear={
    dagger:["simpleM",["thr","lgt","fin"],20,60],
    dart:["simpleR",["thr","fin"],20,60],
    longbow:["martialR",["amm","two","hvy"],150,600],
    lightcrossbow:["simpleR",["amm","lod","two"],80,320],
    whip:["martialM",["rch"],10,null]
}
const feat=identifier=>({id:identifier,name:identifier,type:"feat",system:{identifier}})
function build(baseItem,{special=[],quantity=1,prepared=true,override=null,activities=false,shield=false,stock=10,units="ft",explicit=false}={}) {
    const [value,props,normal,long]=gear[baseItem]
    const ranged=value.endsWith("R")
    const range={value:normal,long,units}
    const active=mode=>({type:"attack",_id:mode,attack:{type:{value:mode,classification:"weapon"}},
        range:override ?? {...range,value:prepared && long || normal,override:false},
        activation:{type:"action"},damage:{parts:[{formula:"1d4+3",types:["piercing"]}]}})
    const attack=active(ranged?"ranged":"melee")
    const gearItem={id:"w",name:baseItem,type:"weapon",system:{identifier:baseItem,quantity,properties:new Set(props),
        type:{baseItem,value},range,equipped:true,proficient:1,
        ammunition:{type:"arrow"},actionType:ranged?"rwak":"mwak",damage:{parts:[["1d4+3","piercing"]]},
        activities:activities ? {attack,...explicit && {other:active("ranged")}} : {}}}
    const doc={id:"p",name:"pc",type:"character",items:[gearItem,...shield?[{id:"shield",type:"equipment",system:{equipped:true,type:{value:"shield"},armor:{value:2}}}]:[],feat("extra-attack"),...special.map(feat),
        {id:"f",name:"Fighter",type:"class",system:{identifier:"fighter",levels:20}},
        {id:"a",name:"Arrows",type:"consumable",system:{quantity:stock,type:{value:"ammo",subtype:"arrow"}}}],
        system:{attributes:{hp:{max:80,value:80},ac:{value:16},prof:6},details:{level:20}}}
    const original=structuredClone(doc)
    const actor=FoundryActorAdapter.fromActor(doc,{team:"party"})
    actor.position={x:1,y:1}
    const target=fighter("foe","enemy",[],{position:{x:4,y:1}})
    const combatants=[actor,target]
    const sim=new EncounterSimulator({combatants,options:{showDebugRun:true}})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.4})
    state.srdTurn=1
    state.round=1
    const modes=[]
    const roller=new DiceRoller(()=>.4)
    roller.d20Result=m=>{modes.push(m);return {value:1,rolls:[1],mode:"normal"}}
    const attacks=actor.actions.filter(a=>a.sourceId==="w" && a.type==="attack" && a.actionSlot==="action")
    const melee=attacks.find(a=>a.tags.includes("melee"))
    const shot=attacks.find(a=>a.tags.includes("ranged"))
    return {sim,state,actor,target,attacks,melee,shot,original,doc,modes,
        use:(action=shot)=>sim.resolveTurnAction(state,actor,action,roller,sim.createRoundStats(state))}
}
test("a prepared melee item with thrown range keeps 5 feet of reach in both targeting and reactions",()=>{
    for(const activities of [true,false]) for(const prepared of [true,false]) {
        const c=build("dagger",{activities,prepared})
        const {sim,state,actor,target,melee,shot}=c
        assert.equal(melee?.reach,5)
        assert.ok(melee.attacks.every(p=>p.reach===5))
        assert.equal(sim.canTarget(state,actor,target,melee),false)
        assert.equal(sim.reactionAttack(state,actor,target),null)
        assert.equal(shot.range,60)
        assert.equal(shot.srd.normalRange,20)
        assert.ok(shot.attacks.every(p=>p.tags.includes("rwak") && !p.tags.includes("mwak")))
        assert.equal(shot.attacks[0].damageFormula,melee.attacks[0].damageFormula)
        assert.ok(sim.canTarget(state,actor,target,shot))
        target.position.x=2
        assert.equal(sim.reactionAttack(state,actor,target)?.action.id,melee.id)
        assert.deepEqual(c.doc,c.original)
    }
    assert.equal(build("whip",{activities:true}).melee.reach,10)
    assert.equal(build("dagger",{activities:true,explicit:true}).attacks.length,2)
})
test("a thrown stack is spent once per roll on misses, its last object can be recovered and cannot be reused beforehand",()=>{
    for(const key of ["dagger","dart"]){
        const c=build(key,{quantity:2})
        const {sim,state,actor,target,melee,shot}=c
        assert.ok(shot?.tags.includes("ranged"))
        assert.equal(actor.pools["quantity:w"],2)
        assert.ok(c.use())
        assert.equal(c.modes.length,2)
        assert.equal(actor.pools["quantity:w"],0)
        assert.equal(sim.isActionAvailable(shot,state.options,actor),false)
        if (melee) assert.equal(sim.isActionAvailable(melee,state.options,actor),false)
        assert.deepEqual(state.srdObjects?.[0]?.position,target.position)
        assert.deepEqual(c.doc,c.original)
        recoverObject(c)
        assert.equal(actor.pools["quantity:w"],0)
        actor.position.x=target.position.x-1
        recoverObject(c)
        assert.equal(actor.pools["quantity:w"],1)
        assert.equal(sim.isActionAvailable(shot,state.options,actor),true)
        if (melee) assert.equal(sim.isActionAvailable(melee,state.options,actor),true)
    }
})
test("prepared source values preserve normal, maximum and explicit distances with long range disadvantage and the toggle",()=>{
    for(const [d,enabled,penalty] of [[150,true,false],[155,true,true],[600,true,true],[200,false,false]]) {
        const c=build("longbow",{activities:true})
        assert.equal(c.shot.range,600)
        assert.equal(c.shot.srd.normalRange,150)
        c.target.position.x=1+d/5
        c.state.options.useAdvantage=enabled
        assert.ok(c.use())
        assert.equal(c.modes.length,4)
        assert.equal(c.modes[0].disadvantage,penalty)
        c.target.position.x=122
        assert.equal(c.sim.canTarget(c.state,c.actor,c.target,c.shot),false)
    }
    const custom=build("longbow",{activities:true,override:{value:40,units:"ft",override:true}})
    assert.equal(custom.shot.range,40)
    const metric=build("longbow",{activities:true,units:"m"})
    assert.equal(metric.shot.range,metric.shot.srd.normalRange*4)
})
test("loading caps an ordinary Attack action unless a matching feat is present, and does not waive ammunition",()=>{
    for (const [special,count] of [[[],1],[["gunner"],1],[["crossbow-expert"],4]]) {
        const c=build("lightcrossbow",{special})
        assert.equal(c.shot.attackCount,count)
        assert.equal(c.actor.srd.closeRanged,special.length>0)
        assert.ok(c.use())
        assert.equal(c.modes.length,count)
        assert.equal(c.actor.pools["quantity:a"],10-count)
        const empty=build("lightcrossbow",{special,stock:0})
        assert.ok(!empty.sim.isActionAvailable(empty.shot,empty.state.options,empty.actor))
    }
})

test("the AI discounts a long shot and cannot value four strikes when one arrow remains",()=>{
    for (const [x,stock,id] of [[7,10,"power"],[33,10,"reliable"],[7,1,"reliable"]]) {
        const c=build("longbow",{activities:true,stock})
        c.target.position.x=x
        c.target.AC=15
        const Action=c.shot.constructor
        const make=(id,damageFormula,n,normalRange,priced)=>new Action({
            id,type:"attack",attackCount:n,attackBonus:4,range:600,damageFormula,damageType:"piercing",
            tags:["weaponAttack","ranged","rwak"],srd:priced ? c.shot.srd : {normalRange}
        })
        const power=make("power","5",4,150,true)
        const reliable=make("reliable","16",1,180,false)
        c.actor.actions=[power,reliable]
        assert.equal(c.sim.chooseAction(c.state,c.actor).id,id,x+"/"+stock)
        assert.equal(c.actor.pools["quantity:a"],stock)
        assert.equal(c.modes.length,0)
    }
})
test("when only the closer shot avoids disadvantage, target choice accounts for the range band",()=>{
    const c=build("longbow",{activities:true})
    c.target.position.x=36
    const other=fighter("other","enemy",[],{position:{x:9,y:1}})
    c.state.combatants.push(other)
    assert.equal(c.sim.chooseTargets(c.state,c.actor,c.shot)[0].id,other.id)
})

test("a shield or grapple occupies a required hand and blocks an attack without spending the ammunition",()=>{
    for(const kind of ["shield","grapple","bothFree"]) {
        const c=build("longbow",{activities:true,shield:kind==="shield"})
        if (kind==="grapple") c.actor.srdHold={target:c.target}
        const possible=kind==="bothFree"
        assert.equal(c.sim.isActionAvailable(c.shot,c.state.options,c.actor),possible,kind)
        assert.equal(c.use(),possible,kind)
        assert.equal(c.actor.pools["quantity:a"],possible?6:10)
        assert.deepEqual(c.doc,c.original)
    }
    const oneHand=build("dagger",{shield:true})
    assert.ok(oneHand.sim.isActionAvailable(oneHand.melee,oneHand.state.options,oneHand.actor))
    assert.ok(oneHand.use())
})
test("one remaining item in the stack cannot grant a second hand attack next turn",()=>{
    const c=build("dagger",{quantity:2})
    const {actor,sim,state,melee,shot}=c
    const second=actor.actions.find(a=>a.tags.includes("offhand"))
    assert.ok(second)
    sim.consumeAction(actor,shot)
    sim.resolveAttackDamage(state,actor,c.target,shot,{d20Result:()=>({value:1,rolls:[1]})},sim.createRoundStats(state),shot.attacks[0])
    assert.equal(actor.pools["quantity:w"],1)
    assert.ok(sim.isActionAvailable(second,state.options,actor))
    state.round++
    actor.actionSlotsRemaining=1
    actor.srdOffhandReady=false
    sim.consumeAction(actor,melee)
    assert.ok(!sim.isActionAvailable(second,state.options,actor))
})
test("after throwing the last item a fighter can respond unarmed, recovery never duplicates actions",()=>{
    const c=build("dagger",{quantity:1})
    const {actor,sim,state,target}=c
    assert.ok(c.use())
    target.position.x=2
    const reply=sim.reactionAttack(state,actor,target)
    assert.ok(reply?.action.tags.includes("unarmed"))
    assert.equal(reply.action.attackCount,4)
    assert.equal(reply.attack.attackBonus,actor.proficiencyBonus+actor.abilityMods.str)
    assert.equal(reply.attack.damageFormula,String(1+actor.abilityMods.str))
    const ids=()=>actor.actions.map(a=>a.id)
    actor.position.x=3
    recoverObject(c)
    assert.equal(ids().length,new Set(ids()).size)
    assert.equal(actor.actions.filter(a=>a.id==="basic-unarmed").length,0)
})
