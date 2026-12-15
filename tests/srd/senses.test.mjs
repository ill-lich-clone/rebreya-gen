import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { canSee, detach, effect } from "../../scripts/srd/core.mjs"
import { captureScene, createSceneRuntime } from "../../scripts/scene/scene.mjs"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { fighter, setup } from "./duel.mjs"

const weapon=new CombatActionModel({name:"Обычная атака",type:"attack",range:90,damageFormula:"2",
    attackBonus:12,tags:["ranged","weaponAttack"]})
function field(keys=[],x=3,walls=[]) {
    const ctx=setup(keys)
    const {state,actor,target}=ctx
    target.position.x=x
    target.conditions=[{id:"invisible"}]
    actor.actions.push(weapon)
    state.world=createSceneRuntime(captureScene({id:"field",width:4200,height:600,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:true,bright:true}},walls}))
    for (const c of state.combatants) {c.engaged=true;attachWorld(state,c)}
    state.world.setTokens(state.combatants)
    return {...ctx,world:state.world}
}

function mode({state,actor,target,roller,sim,roundStats},action=weapon) {
    let result
    roller.d20Result=options=>{result=options;return {value:10,rolls:[10],mode:"normal"}}
    sim.resolveAttackDamage(state,actor,target,action,roller,roundStats,action.attacks[0])
    return result
}

test("Blindsense locates a nearby hidden creature by sound but never grants sight for Hold Person",()=>{
    const ctx=field(["hold-person","blindsense"])
    const {actor,target,world,state,sim}=ctx
    target.sneaking=true
    assert.ok(world.canSense(actor,target))
    assert.equal(actor.senses.blindsense,10)
    assert.equal(actor.senses.blindsight,0)
    assert.ok(!world.canSee(actor,target))
    assert.ok(sim.canTarget(state,actor,target,weapon))
    assert.equal(sim.chooseTargets(state,actor,weapon)[0],target)
    assert.equal(srdTargets(ctx).length,0)
    assert.ok(mode(ctx).disadvantage)
    target.position.x=4
    assert.ok(!world.canSense(actor,target))
    target.position.x=3
    actor.conditions=[{id:"deafened"}]
    assert.ok(!world.canSense(actor,target))
    actor.conditions=[]
    world.setZones([{kind:"silence",position:{x:1,y:1},radius:10}])
    assert.ok(!world.canSense(actor,target))
})
test("Feral Senses is location awareness at 30 feet, not eyesight. Other disadvantages still count",()=>{
    const ctx=field(["feral-senses"],7)
    const {actor,target,world}=ctx
    assert.ok(world.canSense(actor,target))
    assert.ok(!world.canSee(actor,target))
    assert.equal(mode(ctx).disadvantage,false)
    actor.conditions=[{id:"poisoned"}]
    assert.ok(mode(ctx).disadvantage)
    target.position.x=8
    assert.ok(!world.canSense(actor,target))
    target.position.x=7
    for(const key of ["deafened","blinded"]) {
        actor.conditions=[{id:key}]
        assert.ok(!world.canSense(actor,target))
    }
    actor.conditions=[]
    target.sneaking=true
    assert.ok(!world.canSense(actor,target))
})
test("blindsense never lets AI fire through a wall or reveal a GM-hidden token",()=>{
    const ctx=field(["blindsense"],3,[{id:"wall",c:[200,0,200,600],move:20,sight:20,light:20,sound:0}])
    assert.ok(ctx.world.canSense(ctx.actor,ctx.target))
    assert.equal(mode(ctx),undefined)
    ctx.target.hidden=true
    assert.ok(!ctx.world.canSense(ctx.actor,ctx.target))
})
test("Witch Sight sees through a magical disguise in light, without granting truesight through darkness",()=>{
    const {actor,target,world}=field(["witch-sight"],7)
    assert.ok(world.canSee(actor,target))
    target.position.x=8
    assert.ok(!world.canSee(actor,target))
    target.position.x=7
    world.setZones([{kind:"darkness",position:target.position,radius:10}])
    assert.ok(!world.canSee(actor,target))
    actor.senses.truesight=30
    assert.ok(world.canSee(actor,target))
})
test("Devil's Sight covers darkness but cannot pierce fog or see invisible creatures",()=>{
    const {actor,target,world}=field(["devils-sight"],25)
    world.setZones([{kind:"darkness",position:target.position,radius:20}])
    assert.ok(!world.canSee(actor,target))
    target.conditions=[]
    assert.ok(world.canSee(actor,target))
    target.position.x=26
    assert.ok(!world.canSee(actor,target))
    target.position.x=4
    world.setZones([{kind:"fog",position:target.position,radius:10}])
    assert.ok(!world.canSee(actor,target))
})
test("blindsight cancels only invisibility and visual blindness within its actual radius",()=>{
    const ctx=field()
    ctx.actor.senses.blindsight=10
    ctx.actor.conditions=[{id:"blinded"}]
    assert.ok(canSee(ctx,ctx.actor,ctx.target))
    assert.equal(mode(ctx).disadvantage,false)
    ctx.target.position.x=4
    assert.ok(!canSee(ctx,ctx.actor,ctx.target))
})
test("Greater Invisibility uses the same visibility test as ordinary invisibility in both directions",()=>{
    const ctx=field()
    ctx.target.conditions=[]
    ctx.target.activeEffects=[{kind:"greater-invisibility",attackAdvantage:true,attackersDisadvantage:true}]
    assert.ok(!ctx.world.canSee(ctx.actor,ctx.target))
    assert.ok(mode({...ctx,actor:ctx.target,target:ctx.actor}).advantage)
    ctx.actor.senses.truesight=30
    assert.ok(ctx.world.canSee(ctx.actor,ctx.target))
    assert.equal(mode(ctx).disadvantage,false)
    assert.equal(mode({...ctx,actor:ctx.target,target:ctx.actor}).advantage,false)
})
test("independent sight spells expire without reverting another spell or a creature's innate senses",()=>{
    const ctx=field(["darkvision","see-invisibility","true-seeing"])
    const {actor}=ctx
    actor.senses.darkvision=15
    for (const key of ["darkvision","see-invisibility","true-seeing"]) {
        actor.turnSpellCast={}
        assert.ok(resolveSrdAction({...ctx,action:actor.actions.find(a=>a.srd?.key===key)}))
    }
    detach(ctx,effect(actor,"darkvision"))
    assert.equal(actor.senses.darkvision,15)
    assert.equal(actor.senses.truesight,120)
    assert.ok(actor.senses.seeInvisibility>=100)
    detach(ctx,effect(actor,"true-seeing"))
    assert.equal(actor.senses.darkvision,15)
    assert.ok(actor.senses.seeInvisibility>=100)
})
test("One with Shadows needs dim light or darkness and ends on a non-hostile action or reaction",()=>{
    for(const slot of ["action","bonus","reaction"]) {
        const ctx=field(["one-with-shadows"])
        assert.ok(!resolveSrdAction(ctx))
        ctx.world.setZones([{kind:"darkness",position:ctx.actor.position,radius:10}])
        assert.ok(resolveSrdAction(ctx))
        assert.ok(effect(ctx.actor,"one-with-shadows"))
        ctx.actor.actionSlotsRemaining=1
        ctx.sim.consumeAction(ctx.actor,{name:"help",actionSlot:slot,tags:[]})
        assert.ok(!effect(ctx.actor,"one-with-shadows"))
        assert.ok(!ctx.actor.conditions.some(c=>c.id==="invisible"))
    }
    assert.equal(resolveSrdAction(setup(["one-with-shadows"])),false)
})
test("Enthrall requires hearing and a charm-susceptible target, then ends when hearing is lost",()=>{
    for(const reason of ["deaf","immune","silence","unconscious"]){
        const ctx=field(["enthrall"])
        const {actor,target,world,sim}=ctx
        target.conditions=reason==="deaf"?[{id:"deafened"}]:[]
        if(reason==="immune") target.conditionImmunities.push("charmed")
        const other=fighter("other","party")
        const baseline=sim.perception(target,other)
        resolveSrdAction(ctx)
        if(reason==="immune" || reason==="deaf") {
            assert.ok(!effect(target,"enthrall"),reason)
            continue
        }
        assert.equal(sim.perception(target,other),baseline-5)
        assert.equal(sim.perception(target,actor),baseline)
        if(reason==="silence") world.setZones([{kind:"silence",position:target.position,radius:10}])
        else actor.conditions.push({id:"incapacitated"})
        srdEvent(ctx,"move")
        assert.ok(!effect(target,"enthrall"))
        assert.equal(sim.perception(target,other),baseline)
    }
})
test("Pass without Trace contributes within 30 feet. Supreme Sneak requires at most half movement",()=>{
    const ctx=setup(["pass-without-trace"],[],[fighter("sneak","party",["supreme-sneak","cunning-action"])])
    const {sim,state,target,actor,roller}=ctx
    const rogue=state.combatants[2]
    assert.ok(resolveSrdAction(ctx))
    state.world=createSceneRuntime(captureScene({id:"cellar",width:3000,height:500,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:false}}}))
    const check=(x,move)=>{
        rogue.position.x=x
        rogue.sneaking=false
        rogue.bonusSpent=false
        rogue.movementSpent=move
        target.passivePerception=18
        const dice=[2,10]
        roller.die=()=>dice.shift()
        sim.tryHide(state,rogue,roller)
        return rogue.sneaking
    }
    assert.equal(check(7,15),true)
    assert.equal(check(7,20),false)
    assert.equal(check(8,15),false)
    sim.endConcentration(state,actor)
    assert.equal(check(7,15),false)
})
