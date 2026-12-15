import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction, srdActionScore, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { applyEquipment } from "../../scripts/srd/equipment.mjs"
import { fighter, setup } from "./duel.mjs"

function scene(key="volley", arrows=[4], positions=[5,9,17,18,19], options={}) {
    const more=positions.slice(1).map((x,i)=>fighter("e"+i,"enemy",[],{position:{x,y:1}}))
    const ctx=setup([key],[],more)
    ctx.roller=new DiceRoller(()=>0.6)
    ctx.target.position.x=positions[0]
    const {actor}=ctx
    const extra={damageFormula:"4",damageType:"piercing",attackBonus:10,tags:["ranged","weaponAttack"]}
    const bow=new CombatActionModel({type:"attack",name:"Лук",sourceId:"bow",range:30,...extra,
        attacks:[extra,extra],costs:options.costs||[]})
    const blade=new CombatActionModel({type:"attack",sourceId:"blade",name:"Меч",range:5,
        tags:["melee","weaponAttack"],damageType:"slashing",attackBonus:10,damageFormula:"6"})
    const items=[
        {id:"bow",type:"weapon",system:{equipped:true,properties:["amm"],type:{value:"martialR"},
            range:{value:30,long:90},ammunition:{type:"arrow"}}},
        {id:"blade",type:"weapon",system:{equipped:true,type:{value:"martialM"}}},
        ...arrows.map((quantity,i)=>({id:"a"+i,name:"Стрела",type:"consumable",system:{quantity,type:{value:"ammo",subtype:"arrow"}}})),
        {id:"bolts",type:"consumable",system:{quantity:30,type:{value:"ammo",subtype:"bolt"}}}
    ]
    if (!options.noBow) actor.actions.unshift(bow)
    if (!options.noBlade) actor.actions.unshift(blade)
    applyEquipment(actor,{type:"character",items},new Map(),CombatActionModel)
    return {...ctx,bow:actor.actions.find(a=>a.sourceId==="bow"),enemies:[ctx.target,...more]}
}

test("Volley chooses the densest visible ten-foot radius inside range, including a point between two enemies",()=>{
    for (const [positions,hp] of [
        [[5,9,17,18,19],[120,120,116,116,116]],
        [[5,9,20],[116,116,120]], [[5,10,11],[120,116,116]]
    ]) {
        const ctx=scene("volley",[5],positions)
        assert.ok(resolveSrdAction(ctx))
        assert.deepEqual(ctx.enemies.map(e=>e.currentHP),hp)
        assert.equal(ctx.actor.pools["quantity:a0"],5-hp.filter(n=>n<120).length)
        assert.equal(ctx.actor.actionUses[ctx.action.name],1)
    }
})
test("Volley spends one arrow per target including misses, draws from a second stack and never pays in bolts",()=>{
    const ctx=scene("volley",[1,1],[2,3,4,5])
    ctx.roller=new DiceRoller(()=>0)
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual(ctx.enemies.map(e=>e.currentHP),[120,120,120,120])
    assert.equal(ctx.actor.pools["quantity:a0"],0)
    assert.equal(ctx.actor.pools["quantity:a1"],0)
    assert.equal(ctx.actor.resourceUses["Стрела"],2)
    assert.ok(!ctx.sim.isActionAvailable(ctx.bow,ctx.state.options,ctx.actor))
    assert.deepEqual(srdTargets(ctx),[])
})
test("A single remaining arrow still permits an ordinary attack but never a second shot via Extra Attack",()=>{
    const ctx=scene("volley",[1],[2,3,4])
    assert.equal(srdActionScore(ctx),0)
    assert.ok(ctx.sim.isActionAvailable(ctx.bow,ctx.state.options,ctx.actor))
    ctx.sim.resolveOffense(ctx.state,ctx.actor,ctx.bow,ctx.roller,ctx.roundStats)
    assert.equal(ctx.enemies.reduce((sum,t)=>sum+t.currentHP,0),356)
    assert.equal(ctx.actor.pools["quantity:a0"],0)
    assert.equal(ctx.actor.resourceUses["Стрела"],1)
})
test("Volley needs ammunition, a ranged weapon, sight and a cluster in actual reach",()=>{
    for (const ctx of [
        scene("volley",[],[2,3]),scene("volley",[4],[2,3],{noBow:true}),
        scene("volley",[2],[20,21]),scene("volley",[3],[2,3])
    ]) {
        if(ctx.actor.pools["quantity:a0"]===3) ctx.actor.conditions=[{id:"blinded"}]
        assert.equal(srdTargets(ctx).length,0)
        assert.equal(resolveSrdAction(ctx),false)
    }
})
test("Ranged attacks respect the explicit ammunition cost and pay exactly once per shot",()=>{
    const costs=[{key:"quantity:a0",label:"Стрела",remaining:5,cost:2}]
    const ctx=scene("volley",[5],[2,3,4],{costs})
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.actor.pools["quantity:a0"],1)
    assert.equal(ctx.actor.resourceUses["Стрела"],4)
    assert.ok(!ctx.sim.isActionAvailable(ctx.bow,ctx.state.options,ctx.actor))
})

test("Volley stops at the usable supply and applies long range disadvantage only when enabled",()=>{
    const ctx=scene("volley",[2],[8,8,8,8])
    assert.equal(srdTargets(ctx).length,2)
    for (const [distance,enabled,penalty] of [[30,true,false],[35,true,true],[35,false,false]]) {
        ctx.state.options.useAdvantage=enabled
        ctx.target.position.x=1+distance/5
        const mode={reasons:[]}
        srdEvent(ctx,"attackMode",{mode,action:ctx.bow,target:ctx.target})
        assert.equal(!!mode.disadvantage,penalty)
    }
})
test("A hidden central point cannot connect two targets at opposite ends of a Volley",()=>{
    const ctx=scene("volley",[5],[5,9])
    ctx.state.world={
        grid:{feet:5},lineOfEffect:()=>true,canSee:(_,t)=>t.position.x!==7,
        distance:(s,t)=>Math.max(Math.abs(s.position.x-t.position.x),Math.abs(s.position.y-t.position.y))*5
    }
    assert.equal(srdTargets(ctx).length,1)
    assert.equal(srdActionScore(ctx),0)
})
test("Whirlwind grants one melee attack per adjacent creature even if the ranged action sorts first",()=>{
    const ctx=scene("whirlwind-attack",[5],[2,2,3])
    ctx.actor.actions.unshift(ctx.actor.actions.splice(ctx.actor.actions.indexOf(ctx.bow),1)[0])
    ctx.enemies[1].position={x:1,y:2}
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual(ctx.enemies.map(e=>e.currentHP),[114,114,120])
    assert.equal(ctx.actor.pools["quantity:a0"],5)
    const ranged=scene("whirlwind-attack",[5],[2,2],{noBlade:true})
    assert.equal(resolveSrdAction(ranged),false)
})
