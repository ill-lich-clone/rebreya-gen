import { test } from "node:test"
import assert from "node:assert/strict"
import { setup,fighter } from "./duel.mjs"
import { srdActionScore, srdTargets } from "../../scripts/srd/effects.mjs"
const pick=ctx=>ctx.sim.chooseAction(ctx.state,ctx.actor)
const score=(ctx,key)=>srdActionScore({...ctx,action:ctx.actor.actions.find(a=>a.srd?.key===key)})
test("finish a weak foe with a lower slot, saving the ninth circle when the minimum damage suffices",()=>{
    for(const [hp,key] of [[6,"magic-missile"],[20,"fire-bolt"],[95,"power-word-kill"]]) {
        const ctx=setup(["power-word-kill","magic-missile","fire-bolt","chain-lightning"])
        ctx.actor.level=20
        ctx.target.currentHP=hp
        const action=pick(ctx)
        assert.equal(action.srd?.key,key,String(hp))
        const before=ctx.actor.spellSlots[9].value
        assert.ok(ctx.sim.resolveTurnAction(ctx.state,ctx.actor,action,ctx.roller,ctx.roundStats))
        assert.equal(ctx.actor.spellSlots[9].value,before-Number(hp===95))
        if (hp===6) assert.equal(ctx.target.currentHP,0)
    }
})
test("defensive traits, Shield, borrowed temp HP and disabled resistances affect finisher estimates",()=>{
    const ctx=setup(["magic-missile","fire-bolt"])
    const {target,state}=ctx
    target.currentHP=6
    const finish=score(ctx,"magic-missile")
    target.tempHP=3
    assert.ok(finish>score(ctx,"magic-missile"))
    target.tempHP=0
    target.resistances=["force"]
    assert.ok(finish>score(ctx,"magic-missile"))
    target.immunities=["force"]
    assert.equal(score(ctx,"magic-missile"),0)
    state.options.useResistances=false
    assert.equal(score(ctx,"magic-missile"),finish)
    target.tempACBonus=5
    assert.equal(score(ctx,"magic-missile"),0)
})
test("a threshold effect targets the strongest enemy within the threshold, other attacks keep the weak target",()=>{
    const near=fighter("near","enemy"),above=fighter("boss","enemy")
    near.currentHP=100
    const ctx=setup(["power-word-kill","magic-missile"],[],[near,above])
    ctx.target.currentHP=2
    assert.deepEqual(srdTargets(ctx).map(t=>t.id),["near","enemy"])
    assert.equal(srdTargets({...ctx,action:ctx.actor.actions[1]})[0],ctx.target)
})
test("a critically hurt monk uses effective class healing, without overspending at high HP",()=>{
    const ctx=setup(["wholeness-of-body","fire-bolt"])
    ctx.actor.level=20
    ctx.actor.currentHP=1
    assert.equal(pick(ctx).srd.key,"wholeness-of-body")
    ctx.actor.srd.classes={monk:6}
    const reduced=score(ctx,"wholeness-of-body")
    ctx.actor.srd.classes.monk=20
    assert.ok(score(ctx,"wholeness-of-body")>reduced)
    ctx.actor.currentHP=ctx.actor.maxHP-2
    assert.equal(pick(ctx).srd.key,"fire-bolt")
})
test("single-target healing saves Mass Heal for groups and avoids a ninth-level rescue of one fallen ally",()=>{
    const ally=fighter("support","party")
    const ctx=setup(["mass-heal","heal","cure-wounds"],[],[ally])
    ally.currentHP=0
    ally.lifeState="unstable"
    assert.equal(pick(ctx).srd.key,"cure-wounds")
    ally.currentHP=30
    ally.lifeState="alive"
    assert.equal(pick(ctx).srd.key,"heal")
    ctx.actor.currentHP=5
    assert.equal(pick(ctx).srd.key,"mass-heal")
})
test("the AI counts additional in-range Chain Lightning victims and ignores single damage immunities",()=>{
    const ctx=setup(["chain-lightning","fire-bolt"])
    const one=score(ctx,"chain-lightning")
    const other=fighter("other","enemy")
    ctx.state.combatants.push(other)
    assert.ok(score(ctx,"chain-lightning")>one)
    ctx.target.immunities=["lightning"]
    assert.equal(score(ctx,"chain-lightning"),one)
    other.immunities=["lightning"]
    assert.equal(score(ctx,"chain-lightning"),0)
})

test("overkill, stun and mixed damage areas respect the actual value of each target",()=>{
    const ctx=setup(["power-word-stun","fireball","meteor-swarm","magic-missile","fire-bolt"])
    ctx.actor.currentHP=ctx.actor.maxHP
    ctx.actor.level=20
    ctx.target.position.x=8
    ctx.target.currentHP=6
    assert.equal(pick(ctx)?.srd?.key,"magic-missile")
    ctx.target.currentHP=120
    ctx.target.immunities=["fire"]
    assert.equal(score(ctx,"fireball"),0)
    assert.equal(score(ctx,"meteor-swarm"),0,"caster caught in its own blast")
    ctx.target.position.x=12
    assert.ok(score(ctx,"meteor-swarm")>0)
    ctx.target.immunities.push("bludgeoning")
    assert.equal(score(ctx,"meteor-swarm"),0)
})

test("damage spells value the actual dice and flat modifier against the chosen saving throw and group size",()=>{
    const c=setup(["chain-lightning","disintegrate","finger-of-death","fire-bolt"])
    const {target,actor,state}=c
    target.position.x=6
    target.currentHP=target.maxHP=160
    target.saveBonuses={dex:0,con:0}
    const choose=()=>pick(c)?.srd.key
    assert.equal(choose(),"disintegrate")
    assert.ok(Math.abs(score(c,"disintegrate")-75*.8/1.24)<.01)
    assert.ok(Math.abs(score(c,"finger-of-death")-61.5*.9/1.28)<.01)
    target.saveBonuses.dex=12
    assert.equal(choose(),"finger-of-death")
    target.saveBonuses.con=12
    target.saveBonuses.dex=0
    assert.equal(choose(),"disintegrate")
    for (const x of [5,6,8]) {
        const foe=fighter("extra-"+x,"enemy",[],{position:{x,y:2}})
        state.combatants.push(foe)
    }
    assert.equal(choose(),"chain-lightning")
    for (const t of state.combatants) if (t.team!==actor.team) t.immunities=["lightning"]
    assert.equal(choose(),"disintegrate")
})
test("a save that deals no damage on success loses value against high saves, with evasion and incapacitation accounted for",()=>{
    const c=setup(["disintegrate","chain-lightning","sacred-flame","fire-bolt"])
    const {target}=c
    target.position.x=5
    target.saveBonuses.dex=20
    assert.equal(score(c,"disintegrate"),0)
    assert.equal(score(c,"sacred-flame"),0)
    assert.ok(score(c,"chain-lightning")>0)
    target.srd.evasion=true
    assert.equal(score(c,"chain-lightning"),0)
    target.conditions.push({id:"paralyzed"})
    assert.ok(score(c,"chain-lightning")>0)
    assert.ok(score(c,"disintegrate")>score(c,"chain-lightning"))
})
test("upcasting and multi-ray attacks use the rolled formula, range, AC and number of beams without consuming resources or dice",()=>{
    const c=setup(["blight","scorching-ray","eldritch-blast","agonizing-blast"])
    c.target.position.x=5
    const {actor,state,target}=c
    state.rng=()=>{throw Error("no RNG during scoring")}
    const bolt=score(c,"eldritch-blast")
    actor.level=17
    assert.ok(score(c,"eldritch-blast")>bolt)
    delete actor.srd.features["agonizing-blast"]
    assert.ok(score(c,"eldritch-blast")<bolt)
    const low=score(c,"scorching-ray")
    const touch=score(c,"blight")
    for (const level of [2,3,4]) actor.spellSlots[level].value=0
    const slots=structuredClone(actor.spellSlots)
    const high=score(c,"scorching-ray")
    assert.ok(high>low)
    assert.ok(score(c,"blight")>touch)
    target.AC=29
    assert.ok(score(c,"scorching-ray")<low)
    target.AC=13
    actor.srdSlowed=true
    assert.ok(score(c,"scorching-ray")<low)
    assert.deepEqual(actor.spellSlots,slots)
})
test("a saved damaging area respects protective choices, saves and expected harm to the ally",()=>{
    const c=setup(["fireball"])
    c.target.position.x=12
    c.target.saveBonuses.dex=2
    const initial=score(c,"fireball")
    c.target.saveBonuses.dex=14
    assert.ok(score(c,"fireball")<initial)
    c.target.srd.evasion=true
    assert.ok(score(c,"fireball")<initial/2)
    const ally=fighter("ally","party",[],{position:{...c.target.position}})
    c.state.combatants.push(ally)
    assert.equal(score(c,"fireball"),0)
    c.actor.srd.features["sculpt-spells"]=true
    c.action.srd.school="evo"
    assert.ok(score(c,"fireball")>0)
})

test("scoring a second time reuses the base dice only while level, modifier and cast choices still match",()=>{
    const c=setup(["spiritual-weapon","sacred-flame","inflict-wounds"])
    const key="spiritual-weapon"
    const previous=score(c,key)
    c.action.srd.castMod+=2
    assert.ok(score(c,key)>previous)
    c.action.srd.castMod-=2
    assert.equal(score(c,key),previous)
    c.target.immunities=["force"]
    assert.equal(score(c,key),0)
    c.target.immunities=[]
    c.action.srd.metamagic="empowered-spell"
    assert.ok(score(c,key)>previous)
})

test("a cheap finisher loses to the reliable save effect under pressure with high AC or several enemies",()=>{
    const c=setup(["fire-bolt","chain-lightning"])
    c.actor.level=20
    c.target.currentHP=20
    const base=c.target.AC
    assert.equal(pick(c).srd.key,"fire-bolt")
    c.target.AC=20
    assert.equal(pick(c).srd.key,"chain-lightning")
    c.target.AC=base
    c.state.combatants.push(fighter("second","enemy"))
    assert.equal(pick(c).srd.key,"chain-lightning")
})
