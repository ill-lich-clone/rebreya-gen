import test from "node:test"
import assert from "node:assert/strict"

import {verticalScene,attack} from "../srd/vertical-scene.mjs"
import {originActions} from "../../scripts/origins/actions.mjs"
import {damageProp} from "../../scripts/srd/structures.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {rule,add} from "./fixture.mjs"

function construction(rules,scene={}){
    const c=verticalScene([],{x:5,...scene}),{actor,state,target,sim,roundStats}=c
    state.round=1
    actor.proficiencyBonus=3
    Object.assign(actor.srd,{intelligence:20})
    actor.actionSlotsRemaining=1
    actor.bonusSpent=false
    actor.movementSpent=0
    add(actor,...rules)
    originActions(actor,CombatActionModel)
    c.roller=new DiceRoller(()=>.6)
    c.get=(mode,key="turrets")=>actor.actions.find(x=>x.srd?.originKey===key && (!mode || x.srd.originVariant===mode))
    c.use=(mode,key)=>sim.resolveTurnAction(state,actor,c.get(mode,key),c.roller,roundStats)
    c.start=(a=actor)=>{
        state.srdTurn++
        a.actionSlotsRemaining=1
        a.bonusSpent=a.turnActionSpent=false
        state.turn={...c,actor:a}
        srdEvent({...c,actor:a},"start")
    }
    c.move=(x,a=target)=>{
        a.position={...a.position,x}
        sim.moved(state,a,c.roller,roundStats,5)
    }
    c.barricade=()=>c.use(null,"barricade")
    c.props=()=>state.srdObjects??[]
    return c
}
const barrier=()=>rule("barricade",{uses:1})
test("Баррикада обходится за половину движения и бонусное действие. Даёт укрытие, перекрывает клетку и ломается с учётом порога",()=>{
    const c=construction([barrier()]),{actor,target,state,sim}=c
    const {world}=state
    const path=()=>world.path(target,actor,5,state.combatants)
    assert.equal(world.cover(target,actor),0)
    assert.ok(path().length)
    assert.ok(c.get(null,"barricade"))
    assert.ok(c.barricade())
    const [b]=c.props()
    assert.equal(b.hp,15)
    assert.equal(b.AC,10)
    assert.equal(b.position.x,2)
    assert.equal(b.position.y,2)
    assert.equal(actor.movementSpent,sim.fullMovement(actor)/2)
    assert.ok(actor.bonusSpent)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(world.cover(target,actor),2)
    assert.equal(world.lineOfEffect(target,actor),true)
    assert.ok(!world.canPlace(target,b.position,[actor]))
    assert.ok(path().length && !path().some(p=>p.x===b.position.x && p.y===b.position.y))
    const hurt=(amount,type="slashing")=>damageProp({...c,actor:target},b,[{amount,type}])
    hurt(1)
    hurt(20,"poison")
    assert.equal(b.hp,15)
    hurt(2)
    assert.equal(b.hp,13)
    hurt(13)
    assert.equal(c.props().length,0)
    assert.ok(!state.constructions.size)
    assert.equal(world.cover(target,actor),0)
    assert.ok(world.canPlace(target,b.position,[actor]))
    c.start()
    assert.ok(!c.barricade())
})
test("Строительство не съедает ресурс при нехватке движения, отсутствии материалов или опоры. Через минуту проход свободен",()=>{
    for(const fail of ["movement","materials","floor","time"]){
        const c=construction([barrier()]),{actor,sim,state}=c
        const key="origin:barricade"
        if(fail==="movement")actor.movementSpent=sim.fullMovement(actor)/2+1
        if(fail==="materials")actor.pools[key]=0
        if(fail==="floor"){actor.flying=true;actor.position.elevation=20}
        if(fail!=="time"){
            assert.ok(!c.barricade())
            assert.equal(actor.pools[key],fail==="materials"?0:1)
            assert.ok(!actor.bonusSpent)
        }else{
            assert.ok(c.barricade())
            for(let i=0;i<9;i++){state.round++;c.start()}
            assert.equal(c.props().length,1)
            state.round++
            c.start()
            assert.equal(c.props().length,0)
            assert.equal(state.world.cover(c.target,actor),0)
        }
    }
})
test("Противник, не способный достать бойца в узком проходе, может разбить баррикаду настоящим действием",()=>{
    const c=construction([barrier()],{x:3}),{sim,state,target}=c
    assert.ok(c.barricade())
    c.start(target)
    target.actions=[attack(5)]
    assert.ok(sim.fallbackAction(state,target,c.roller,c.roundStats))
    assert.equal(c.props()[0].hp,10)
    assert.equal(target.actionSlotsRemaining,0)
})
