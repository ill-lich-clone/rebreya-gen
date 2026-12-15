import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { detach, effect, has, save } from "../../scripts/srd/core.mjs"
import { captureScene, createSceneRuntime } from "../../scripts/scene/scene.mjs"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { setup } from "./duel.mjs"

const sacred="channel-divinity-sacred-weapon"
test("Flame Blade and Sunbeam shine from the caster's current square and vanish on losing concentration",()=>{
    for(const [key,radius] of [["flame-blade",2],["sunbeam",6]]) {
        const ctx=corridor(key,true)
        ctx.actor.senses.darkvision=60
        assert.ok(resolveSrdAction(ctx),key)
        assert.equal(ctx.light(1+radius),"bright")
        assert.equal(ctx.light(1+radius*2),"dim")
        assert.equal(ctx.light(2+radius*2),"dark")
        ctx.actor.position.x=16
        srdEvent(ctx,"move")
        assert.equal(ctx.light(1),"dark")
        assert.equal(ctx.light(16),"bright")
        ctx.sim.endConcentration(ctx.state,ctx.actor)
        assert.equal(ctx.light(16),"dark")
    }
})
function corridor(key,open=false) {
    const ctx=setup(key===sacred ? [key,"channel-divinity"]:[key])
    const {state}=ctx
    state.world=createSceneRuntime(captureScene({id:"hall",width:3000,height:500,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:false}},
        walls:[{id:"door",door:1,ds:Number(open),move:20,light:20,sight:20,sound:20,c:[400,0,400,500]}]}))
    for (const c of state.combatants) {
        c.engaged=true
        attachWorld(state,c)
    }
    state.world.setTokens(state.combatants)
    ctx.light=x=>state.world.illumination({position:{x,y:1}})
    return ctx
}
const weapon=(sourceId,magic=false,damage=8)=>new CombatActionModel({name:sourceId,type:"attack",sourceId,
    attackBonus:9,damageFormula:String(damage),damageType:"slashing",range:5,
    tags:["weaponAttack","melee",...(magic?["magicWeapon"]:[])]})
const attackBonus=(ctx,action)=>srdEvent(ctx,"attackBonus",{target:ctx.target,action,d20:10,margin:1})
function hit(ctx,action,attacker=ctx.actor,victim=ctx.target) {
    ctx.sim.resolveAttackDamage(ctx.state,attacker,victim,action,new DiceRoller(()=>0.6),ctx.roundStats,action.attacks[0])
}

test("Sacred Weapon selects just one item and its light moves, respects a closed door and ends on unconsciousness",()=>{
    const ctx=corridor(sacred)
    const {actor,target,sim,state}=ctx
    const sword=weapon("main"), second=weapon("spare",false,4)
    assert.deepEqual(srdTargets(ctx),[])
    actor.actions.push(sword,second)
    target.resistances=["slashing"]
    target.srd.magicBypass={dr:true}
    assert.ok(resolveSrdAction(ctx))
    assert.equal(attackBonus(ctx,sword),3)
    assert.equal(attackBonus(ctx,second),0)
    assert.equal(ctx.light(3),"bright")
    assert.equal(ctx.light(4),"dark")
    hit(ctx,sword)
    hit(ctx,second)
    assert.equal(target.currentHP,110)
    actor.position.x=14
    srdEvent(ctx,"move")
    assert.equal(ctx.light(3),"dark")
    assert.equal(ctx.light(18),"bright")
    assert.equal(ctx.light(22),"dim")
    assert.equal(ctx.light(23),"dark")
    sim.applyDamage(state,target,actor,{name:"Урон",tags:[]},130,ctx.roundStats,{adjusted:true,roller:ctx.roller})
    assert.equal(ctx.light(14),"dark")
    assert.equal(attackBonus(ctx,sword),0)
    assert.equal(actor.pools["uses:channel-divinity"],0)
})
test("Magic Weapon ignores magic and unarmed strikes, enhances only one ordinary weapon, and ends with concentration",()=>{
    const ctx=setup(["magic-weapon"])
    const {actor,target}=ctx
    target.resistances=["slashing"]
    target.srd.magicBypass={dr:true}
    const magic=weapon("already",true)
    const fist=weapon("fist")
    fist.tags.push("unarmed")
    actor.actions.push(magic,fist)
    assert.deepEqual(srdTargets(ctx),[])
    const main=weapon("main"),side=weapon("spare",false,4)
    actor.actions.push(main,side)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(attackBonus(ctx,magic),0)
    assert.equal(attackBonus(ctx,main),1)
    hit(ctx,main)
    hit(ctx,side)
    assert.equal(target.currentHP,109)
    ctx.sim.endConcentration(ctx.state,actor)
    hit(ctx,main)
    assert.equal(target.currentHP,105)
    assert.ok(!main.tags.includes("magicWeapon"))
})
test("Holy Nimbus emits 30 feet of bright plus 30 of dim light, and checks the actual spellcaster for saves",()=>{
    const ctx=corridor("holy-nimbus",true)
    const {actor,target}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.light(7),"bright")
    assert.equal(ctx.light(8),"dim")
    assert.equal(ctx.light(13),"dim")
    assert.equal(ctx.light(14),"dark")
    target.position.x=7
    srdEvent({...ctx,actor:target},"start")
    assert.equal(target.currentHP,110)
    target.position.x=8
    srdEvent({...ctx,actor:target},"start")
    assert.equal(target.currentHP,110)
    for(const [kind,spell,enabled,expected] of [["fiend",true,true,true],["undead",true,true,true],
        ["undead",false,true,false],["fiend",true,false,false],["humanoid",true,true,false]]) {
        let mode
        target.srd.kind=kind
        ctx.state.options.useAdvantage=enabled
        const action={name:"Сила",saveDC:11,tags:spell?["spell"]:[]}
        save({...ctx,event:srdEvent,actor:target,action,roller:{d20:arg=>{mode=arg;return 14}}},actor,"wis")
        assert.equal(!!mode.advantage,expected)
    }
})
test("Holy Nimbus cannot burn an enemy behind a wall that blocks light but leaves magical targeting open",()=>{
    const ctx=corridor("holy-nimbus")
    ctx.target.position.x=4
    ctx.state.world.lineOfEffect=()=>true
    assert.ok(resolveSrdAction(ctx))
    srdEvent({...ctx,actor:ctx.target},"start")
    assert.equal(ctx.target.currentHP,120)
})
test("Fire Shield chooses the shield matching the threat and only retaliates on melee hits within five feet",()=>{
    for(const type of ["fire","cold"]) {
        const ctx=corridor("fire-shield",true)
        const {actor,target}=ctx
        const strike=weapon("attack")
        strike.damageType=type
        strike.damageParts[0].type=type
        strike.attacks[0].damageParts[0].type=type
        strike.attacks[0].damageType=type
        target.actions.push(strike)
        target.immunities=[type]
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.light(3),"bright")
        assert.equal(ctx.light(5),"dim")
        assert.equal(ctx.light(6),"dark")
        hit(ctx,strike,target,actor)
        assert.equal(actor.currentHP,116)
        assert.equal(target.currentHP,110)
        target.position.x=3
        hit(ctx,strike,target,actor)
        assert.equal(target.currentHP,110)
        detach(ctx,effect(actor,"fire-shield"))
        assert.equal(ctx.light(1),"dark")
    }
})
test("Holy Aura sheds dim light and can blind a melee attacker of the correct type even when the hit deals no damage",()=>{
    for (const [kind,blinded] of [["undead",true],["fiend",true],["humanoid",false]]) {
        const ctx=corridor("holy-aura",true)
        ctx.actor.immunities=["slashing"]
        ctx.target.srd.kind=kind
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.light(2),"dim")
        assert.equal(ctx.light(3),"dark")
        ctx.target.saveBonuses.con=-15
        hit(ctx,weapon("claw"),ctx.target,ctx.actor)
        assert.equal(!!has(ctx.target,"blinded"),blinded)
        ctx.sim.endConcentration(ctx.state,ctx.actor)
        assert.ok(!has(ctx.target,"blinded"))
    }
})
