import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction, srdActionScore, srdEvent } from "../../scripts/srd/effects.mjs"
import { fighter, item, setup } from "./duel.mjs"

const ki = (remaining = 4) => item("monks-focus", { uses: { max:4, spent:4-remaining } })
const pool = "uses:monks-focus"
const fist = ["weaponAttack","melee","unarmed"]
const missile = ["weaponAttack","ranged","projectile"]
const strike = (tags=fist, extra={}) => new CombatActionModel({
    type:"attack", name:"Удар", tags, attackBonus:10, damageFormula:"3", damageType:"piercing", range:60, ...extra
})
function attempt(ctx, action, opportunity=false) {
    const attackPart = { ...action.attacks[0], opportunity }
    srdEvent(ctx,"attackMode",{ action, attackPart, target:ctx.target, mode:{reasons:[]} })
}
const score = (ctx,key) => srdActionScore({...ctx,action:ctx.actor.actions.find(a=>a.srd?.key===key)})
const armor = value => ({ type:"equipment", id:value, system:{ equipped:true,type:{value} } })

test("Martial Arts and Flurry require an Attack action even if advantage is off, only Martial Arts needs monk equipment",()=>{
    const cases = [
        [strike(),[],true,true],
        [strike(missile),[],false,true],
        [strike(["melee","weaponAttack","nonMonkWeapon"]),[],false,true],
        [strike(),[armor("light")],false,true],
        [strike(),[armor("shield")],false,true],
        [strike(fist,{actionSlot:"bonus"}),[],false,false],
        [strike([...fist,"spell"]),[],false,false],
        [strike(),[],false,false,true]
    ]
    for(const [attack,equipment,free,paid,opportunity] of cases) {
        const ctx=setup(["martial-arts","flurry-of-blows",ki(),...equipment])
        ctx.state.srdTurn=1
        ctx.state.options.useAdvantage=false
        attempt(ctx,attack,opportunity)
        assert.equal(score(ctx,"martial-arts")>0,free,JSON.stringify([attack.tags,equipment]))
        assert.equal(score(ctx,"flurry-of-blows")>0,paid)
        ctx.state.srdTurn++
        assert.equal(score(ctx,"flurry-of-blows"),0)
    }
})
test("one ki pays for two Flurry attacks, the second switches to a living adjacent foe",()=>{
    const other=fighter("other","enemy",[],{position:{x:1,y:2}})
    const ctx=setup(["flurry-of-blows","martial-arts","empowered-strikes",ki()],[],[other])
    ctx.target.currentHP=1
    ctx.state.srdTurn=1
    ctx.roller=new DiceRoller(()=>0.6)
    attempt(ctx,strike())
    const hits=[]
    const resolve=ctx.sim.resolveAttackDamage.bind(ctx.sim)
    ctx.sim.resolveAttackDamage=(...args)=>{ hits.push(args[3]);return resolve(...args) }
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.actor.pools[pool],3)
    assert.equal(ctx.target.currentHP,0)
    assert.equal(other.currentHP,113)
    assert.equal(hits.length,2)
    assert.ok(hits.every(a=>a.tags.includes("unarmed") && a.tags.includes("magicWeapon")))
})
test("Flurry with armor uses ordinary unarmed damage and Strength",()=>{
    const ctx=setup(["flurry-of-blows","martial-arts",ki(),armor("medium")])
    ctx.roller=new DiceRoller(()=>0.6)
    ctx.state.srdTurn=1
    attempt(ctx,strike(missile))
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,116)
    assert.equal(ctx.actor.pools[pool],3)
})

test("Open Hand knocks a foe prone and denies reactions until the end of the monk's next turn",()=>{
    const ctx=setup(["flurry-of-blows","martial-arts","open-hand-technique",ki()])
    srdEvent(ctx,"start")
    const attack = strike()
    attack.srd=ctx.action.srd
    const hit=()=>srdEvent(ctx,"attack",{target:ctx.target,action:attack,attackPart:attack})
    hit()
    assert.ok(ctx.target.conditions.some(c=>c.id==="prone"))
    hit()
    assert.equal(ctx.target.reactionAvailable,false)
    srdEvent(ctx,"end")
    ctx.target.reactionAvailable=true
    srdEvent({...ctx,actor:ctx.target},"start")
    assert.equal(ctx.target.reactionAvailable,false)
    srdEvent({...ctx,actor:ctx.target},"end")
    srdEvent(ctx,"start")
    assert.equal(ctx.target.reactionAvailable,false)
    srdEvent(ctx,"end")
    assert.equal(ctx.target.reactionAvailable,true)
})
test("Open Hand can push an adjacent opponent away without duplicate reaction costs",()=>{
    const ctx=setup(["flurry-of-blows","open-hand-technique",ki()])
    ctx.actor.currentHP=10
    const attack=strike()
    attack.srd=ctx.action.srd
    srdEvent(ctx,"attack",{target:ctx.target,action:attack,attackPart:attack})
    assert.equal(ctx.target.position.x,5)
    assert.equal(ctx.actor.pools[pool],4)
})
test("Stunning Strike only spends ki on eligible melee hits and ends on the monk's next end phase",()=>{
    const ctx=setup(["stunning-strike",ki()])
    srdEvent(ctx,"start")
    const hit=action=>srdEvent(ctx,"attack",{target:ctx.target,action,attackPart:action})
    hit(strike(missile))
    assert.equal(ctx.actor.pools[pool],4)
    hit(strike())
    hit(strike())
    assert.equal(ctx.actor.pools[pool],3)
    assert.ok(ctx.target.conditions.some(c=>c.id==="stunned"))
    srdEvent(ctx,"end")
    srdEvent({...ctx,actor:ctx.target},"start")
    srdEvent({...ctx,actor:ctx.target},"end")
    srdEvent(ctx,"start")
    assert.ok(ctx.target.conditions.some(c=>c.id==="stunned"))
    srdEvent(ctx,"end")
    assert.ok(!ctx.target.conditions.some(c=>c.id==="stunned"))
})

test("Deflect Missiles only returns caught projectiles in reach with a free hand, reaction and ki",()=>{
    for(const [tags,kiLeft,handsFull,feet,amount,reduced,returned] of [
        [missile,2,false,15,3,0,true], [missile,2,false,60,3,0,true],
        [missile,2,false,65,3,0,false], [missile,0,false,15,3,0,false],
        [missile,2,true,15,3,0,false], [["weaponAttack","ranged","oversized"],2,false,15,3,0,false],
        [missile,2,false,15,30,10,false], [["spell","ranged"],2,false,15,3,3,false]
    ]) {
        const ctx=setup([],["deflect-attacks","martial-arts",ki(kiLeft)])
        ctx.target.srd.handsFull=handsFull
        ctx.target.position.x=ctx.actor.position.x+feet/5
        ctx.roller=new DiceRoller(()=>0.6)
        const action=strike(tags)
        const value=srdEvent(ctx,"beforeDamage",{target:ctx.target,damage:amount,action})
        const desc=JSON.stringify({tags,kiLeft,handsFull,feet,amount})
        assert.equal(value,reduced,desc)
        assert.equal(ctx.target.reactionAvailable,!!tags.includes("spell"),desc)
        assert.equal(ctx.target.pools[pool],kiLeft-Number(returned),desc)
        assert.equal(ctx.actor.currentHP,returned ? 113 : 120,desc)
    }
})

test("two monks can return a caught projectile once each without recursion or spending further ki",()=>{
    const ctx=setup(["deflect-attacks","martial-arts",ki()],["deflect-attacks","martial-arts",ki()])
    ctx.target.position.x=5
    ctx.roller=new DiceRoller(()=>0.6)
    const action=strike(missile)
    ctx.sim.resolveAttackDamage(ctx.state,ctx.actor,ctx.target,action,ctx.roller,ctx.roundStats)
    assert.equal(ctx.actor.pools[pool],3)
    assert.equal(ctx.target.pools[pool],3)
    assert.equal(ctx.target.currentHP,113)
    assert.equal(ctx.actor.currentHP,120)
})
