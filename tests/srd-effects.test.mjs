import test from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { createSceneRuntime, captureScene } from "../scripts/scene/scene.mjs"
import { changeDoor, attachWorld } from "../scripts/combat/scene-combat.mjs"
import { FoundryActorAdapter } from "../scripts/foundry-actor-adapter.mjs"
import {
    CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState
} from "../scripts/combat-simulator.mjs"
import {
    applySrdFeatures, describeSrdItem, resolveSrdAction, srdActionScore, srdEvent, srdSources, srdTargets
} from "../scripts/srd/effects.mjs"

import { item, fighter, setup } from "./srd/duel.mjs"

test("all 553 distinct 2014 UUIDs carry source-specific outcomes even without activities or unique identifiers", () => {
    assert.equal(srdSources.length, 553)
    assert.equal(new Set(srdSources.map(s => s.uuid)).size, 553)
    const twins = srdSources.filter(row => row.key === "channel-divinity")
    assert.deepEqual(twins.map(row => row.context).sort(), ["cleric", "paladin"])
    for (const row of srdSources) {
        const result = describeSrdItem({ type: row.type, _stats: { compendiumSource: row.uuid } })
        assert.equal(result.key, row.key)
        assert.equal(result.context, row.context)
        assert.match(result.status, /^(active|passive|engine|choice|noncombat|excluded|partial|gap)$/)
        assert.ok(result.reason, row.key)
    }
    assert.equal(describeSrdItem(item("wish")).status, "excluded")
    assert.equal(describeSrdItem(item("comprehend-languages")).status, "noncombat")
    assert.equal(describeSrdItem({ ...item("wish"), _stats: {}, name: "Wish", system: { identifier: "wish" } }), null)
    assert.equal(describeSrdItem(item("fireball", { source: { rules: "2024" } })), null)
})

test("catalog matches every installed dnd5e 2014 source on read-only pack copies", {
    skip: !existsSync("../../systems/dnd5e/packs/spells") && "install dnd5e 6.0.6 to verify local compendia"
}, async () => {
    const { readPacks } = await import("./srd/read-packs.mjs")
    const docs = await readPacks()
    const actual = new Set()
    for (const doc of docs) {
        const desc = describeSrdItem(doc)
        assert.equal(desc?.key, doc.system.identifier, doc.name)
        assert.equal(desc.type, doc.type)
        if (doc.type === "spell") assert.equal(desc.level, doc.system.level)
        actual.add(desc.uuid)
    }
    assert.deepEqual(actual, new Set(srdSources.map(row => row.uuid)))
    assert.equal(docs.filter(d => d.type === "feat" && !Object.keys(d.system.activities).length).length, 124)
    const actor = FoundryActorAdapter.fromActor({
        type: "character", id: "audit", system: { attributes: { hp: { value: 100, max: 100 }, spellcasting: "int" },
            abilities: { int: { mod: 4, value: 18 } }, details: { level: 20 } },
        items: docs.map(d => ({ ...d, id: d._id, system: { ...d.system, prepared: 1 } }))
    })
    for (const source of actor.srd.coverage) {
        const matches = actor.actions.filter(a => a.sourceId === source.id)
        if (source.status === "active") assert.ok(matches.some(a => a.executable && !a.disabled), source.key)
        if (["passive", "choice", "excluded", "noncombat"].includes(source.status)) assert.equal(matches.length, 0, source.key)
    }
    assert.ok(actor.actions.find(a => a.srd?.key === "sleep" && a.executable))
    assert.equal(actor.actions.filter(a => a.srd?.key === "divine-smite").length, 0)
})

test("no guessing utility damage, Wish and missing mechanics are visible, unprepared spells stay unavailable", () => {
    const actor = fighter("caster", "party", ["wish", "identify", item("magic-missile", { prepared: 0 })])
    assert.equal(actor.actions.length, 0)
    assert.ok(actor.warnings.some(w => w.includes("wish")))
    assert.equal(actor.srd.coverage.find(d => d.key === "magic-missile").available, false)
})

test("three darts cost one slot, higher slot adds a dart, Shield blocks all darts once", () => {
    const ctx = setup(["magic-missile"])
    ctx.actor.spellSlots[1].value = 0
    assert.ok(srdActionScore(ctx) > 0)
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(ctx.target.currentHP, 112)
    assert.equal(ctx.actor.spellSlots[2].value, 1)
    assert.equal(ctx.actor.actionUses[ctx.action.name], 1)
    const blocked = setup(["magic-missile"], ["shield"])
    resolveSrdAction(blocked)
    assert.equal(blocked.target.currentHP, 120)
    assert.equal(blocked.target.spellSlots[1].value, 1)
    assert.equal(blocked.target.reactionAvailable, false)
})

test("concentration removes only its own control and a blocked target cannot consume a charge", () => {
    const ctx = setup(["hold-person"])
    ctx.sim.canTarget = () => false
    assert.deepEqual(srdTargets(ctx), [])
    assert.equal(resolveSrdAction(ctx), false)
    assert.equal(ctx.actor.spellSlots[2].value, 2)
    ctx.sim.canTarget = () => true
    assert.equal(resolveSrdAction(ctx), true)
    assert.ok(ctx.actor.concentration?.id)
    assert.equal(ctx.target.conditions[0].id, "paralyzed")
    ctx.target.conditions.push({ id: "prone" })
    srdEvent(ctx, "concentrationEnd")
    assert.deepEqual(ctx.target.conditions.map(c => c.id), ["prone"])
})

test("allied healing revives and resets death saves; life cleric bonuses respect spell level", () => {
    const ally = fighter("ally", "party", [], { currentHP: 0, lifeState: "unstable", deathFailures: 2 })
    const ctx = setup(["healing-word", "disciple-of-life", "blessed-healer"], [], [ally])
    ctx.actor.currentHP = 90
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(ally.currentHP, 9)
    assert.equal(ally.lifeState, "active")
    assert.equal(ally.deathFailures, 0)
    assert.equal(ctx.actor.currentHP, 93)
    assert.equal(ctx.roundStats.partyHealing, 12)
})

test("Champion, Hunter, Rogue and Monk passives work with no Activity and no duplicated uses", () => {
    const ctx = setup(["superior-critical", "colossus-slayer", "evasion", "sneak-attack"], ["uncanny-dodge"])
    assert.equal(ctx.actor.srd.criticalThreshold, 18)
    assert.equal(ctx.actor.srd.evasion, true)
    ctx.target.currentHP--
    const attack = { target: ctx.target, action: { type: "attack", tags: ["weaponAttack", "ranged"] }, advantage: true }
    const riders = srdEvent(ctx, "attack", attack)
    assert.deepEqual(riders.map(row => row.formula).sort(), ["1d8", "6d6"])
    assert.deepEqual(srdEvent(ctx, "attack", attack), [])
    assert.equal(srdEvent(ctx, "beforeDamage", { ...attack, damage: 9 }), 4)
    assert.equal(srdEvent(ctx, "beforeDamage", { ...attack, damage: 9 }), 9)
})

test("counterspell spends one reaction before hostile magic and retains the caster cost", () => {
    const ctx = setup(["magic-missile"], ["counterspell"])
    resolveSrdAction(ctx)
    assert.equal(ctx.target.currentHP, 120)
    assert.equal(ctx.target.reactionAvailable, false)
    assert.equal(ctx.actor.spellSlots[1].value, 1)
    assert.equal(ctx.target.spellSlots[3].value, 1)
})

test("zone starts and entry trigger once per turn and disappear on lost concentration", () => {
    const ctx = setup(["moonbeam"])
    resolveSrdAction(ctx)
    assert.equal(ctx.target.currentHP, 120)
    const targetCtx = { ...ctx, actor: ctx.target }
    srdEvent(targetCtx, "start")
    srdEvent(targetCtx, "move")
    assert.equal(ctx.target.currentHP, 114)
    srdEvent(ctx, "concentrationEnd")
    srdEvent(targetCtx, "start")
    assert.equal(ctx.target.currentHP, 114)
})

test("runtime receives private light zones and no live documents", () => {
    const ctx = setup(["darkness"])
    let zones
    ctx.state.world = { setZones: data => { zones = structuredClone(data) } }
    ctx.sim.canTarget = () => true
    ctx.sim.distance = () => 5
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(zones[0].kind, "darkness")
    assert.equal(zones[0].radius, 15)
    srdEvent(ctx, "concentrationEnd")
    assert.equal(zones.length, 0)
})

test("shape changes restore the original body with overflow damage; summons leave with concentration", () => {
    const shape = setup(["polymorph"])
    shape.actor.currentHP = 15
    assert.equal(resolveSrdAction(shape), true)
    assert.ok(shape.actor.currentHP > 15)
    const damage = srdEvent({ ...shape, actor: shape.target }, "beforeDamage", {
        target: shape.actor, damage: shape.actor.currentHP + 5, action: { type: "damage" }
    })
    assert.equal(damage, 5)
    assert.equal(shape.actor.currentHP, 15)
    assert.equal(shape.actor.maxHP, 120)
    const ctx = setup(["conjure-animals"])
    resolveSrdAction(ctx)
    const summons = ctx.state.combatants.slice(2)
    assert.ok(summons.length)
    assert.ok(summons.every(a => a.team === "party" && a.actions[0].attackBonus > 0))
    srdEvent(ctx, "concentrationEnd")
    assert.equal(ctx.state.combatants.filter(a => !a.dead).length, 2)
})

test("Grappler can start a contest, pin next turn, and loses both effects on separation",()=>{
    const ctx=setup(["grappler"])
    const {actor,target,sim,state,action}=ctx
    actor.srd.grappleBonus=10
    assert.equal(sim.chooseAction(state,actor),action)
    assert.ok(resolveSrdAction(ctx))
    assert.ok(target.conditions.some(c=>c.id==="grappled" && c.sourceCombatantId===actor.id))
    assert.ok(!actor.conditions.some(c=>c.id==="restrained"))
    actor.actionSlotsRemaining=1
    state.round++
    assert.ok(resolveSrdAction(ctx))
    for(const c of [actor,target]) assert.ok(c.conditions.some(e=>e.id==="restrained"))
    target.position.x=10
    srdEvent({...ctx,actor:target},"move")
    for(const c of [actor,target]) assert.ok(!c.conditions.some(e=>["grappled","restrained"].includes(e.id)))
})
test("only a real drop breaks the grip and releases the pin immediately",()=>{
    const ctx=setup(["grappler"])
    const {sim,actor,state,target,action,roller,roundStats}=ctx
    actor.srd.grappleBonus=10
    resolveSrdAction(ctx)
    actor.actionSlotsRemaining=1
    resolveSrdAction(ctx)
    sim.tryRelentlessRage=(_state,victim)=>{ victim.currentHP=1; return true }
    sim.applyDamage(state,target,actor,action,120,roundStats,roller)
    assert.ok(actor.srdHold && actor.srdPin)
    sim.tryRelentlessRage=()=>false
    sim.applyDamage(state,actor,target,action,120,roundStats,roller)
    assert.ok(target.dead)
    assert.ok(!actor.srdHold && !actor.srdPin)
    assert.ok(!actor.conditions.some(c=>c.id==="restrained"))
})
test("Grappler respects immunity, size and failed contests",()=>{
    const ctx=setup(["grappler"])
    ctx.target.conditionImmunities=["grappled"]
    assert.equal(srdActionScore(ctx),0)
    ctx.target.conditionImmunities=[]
    ctx.target.size={width:3,height:3}
    assert.equal(srdActionScore(ctx),0)
    ctx.target.size={width:1,height:1}
    ctx.target.srd.escapeBonus=20
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!ctx.target.conditions.some(c=>c.id==="grappled"))
})
test("one pool funds all class powers and cannot be spent twice; fighter spends only once per turn", () => {
    const ctx = setup(["flurry-of-blows", "patient-defense", item("monks-focus", { uses: { max: "11", spent: 10 } })])
    const defend = ctx.actor.actions.find(a => a.srd?.key === "patient-defense")
    assert.equal(resolveSrdAction({ ...ctx, action: defend }), true)
    assert.equal(ctx.actor.pools["uses:monks-focus"], 0)
    assert.equal(ctx.sim.isActionAvailable(ctx.action, ctx.state.options, ctx.actor), false)
    const surge = setup(["action-surge"])
    const initial = surge.actor.actionSlotsRemaining
    srdEvent(surge, "start")
    assert.equal(surge.actor.actionSlotsRemaining, initial + 1)
    srdEvent(surge, "start")
    assert.equal(surge.actor.actionSlotsRemaining, initial + 1)
})

test("clones retain riders and action type, keep independent spell and charge counts, never touch items", () => {
    const ctx = setup(["magic-missile", "second-wind"])
    const clone = ctx.actor.cloneForRun()
    assert.ok(clone.actions.every(a => a.srd?.key && a.executable))
    assert.ok(clone.srd.features["magic-missile"])
    const slot = ctx.actor.spellSlots[1].value
    clone.spellSlots[1].value--
    assert.equal(ctx.actor.spellSlots[1].value, slot)
    const wind = clone.actions.find(a => a.srd.key === "second-wind")
    ctx.sim.consumeAction(clone, wind)
    assert.equal(clone.pools["uses:second-wind"], 0)
    assert.equal(ctx.actor.pools["uses:second-wind"], 1)
})

test("normal simulator executes spell attacks with scaling and no double casting", () => {
    const ctx = setup(["eldritch-blast", "agonizing-blast"])
    ctx.target.AC = 2
    assert.equal(ctx.sim.resolveTurnAction(ctx.state, ctx.actor, ctx.action, ctx.roller, ctx.roundStats), true)
    assert.equal(ctx.target.currentHP, 102)
    assert.equal(ctx.actor.actionUses[ctx.action.name], 1)
    assert.equal(ctx.actor.resourcesUsed, 0)
})

test("concentration and death ward release resources before a second lethal hit", () => {
    const ctx = setup(["death-ward"])
    assert.equal(resolveSrdAction(ctx), true)
    const hit = () => ctx.sim.applyDamage(ctx.state, ctx.target, ctx.actor, { type: "damage", name: "Hit", tags: [] }, 140, ctx.roundStats, { roller: ctx.roller })
    hit()
    assert.equal(ctx.actor.currentHP, 1)
    hit()
    assert.equal(ctx.actor.currentHP, 0)
})

test("a complete run computes real combat outcomes with SRD tactics, distinct tokens and repeatable seeds", () => {
    const ctx = setup(["magic-missile"])
    ctx.target.maxHP = ctx.target.currentHP = 3
    const sim = new EncounterSimulator({ combatants: [ctx.actor, ctx.target], options: { seed: 9, maxRounds: 5 } })
    const result = sim.runOnce(0)
    assert.equal(result.winner, "party")
    assert.deepEqual(sim.runOnce(0), result)
    assert.equal(ctx.target.currentHP, 3)
    assert.equal(ctx.actor.spellSlots[1].value, 2)
})

test("pool-based healing, free forward activities and dormant spells do not multiply resources", () => {
    const ally = fighter("ally", "party", [], { currentHP: 111 })
    const ctx = setup(["lay-on-hands"], [], [ally])
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(ally.currentHP, 120)
    assert.equal(ctx.actor.pools["uses:lay-on-hands"], 46)
    const mage = fighter("mage", "party", [item("magic-missile", {
        activities: { free: { type: "forward", consumption: { spellSlot: false, targets: [] } } }
    })])
    assert.ok(mage.actions.some(a => !a.consumesSpellSlot))
    assert.ok(mage.actions.some(a => a.consumesSpellSlot))
})

test("Sleep spends a shared HP budget in ascending order and damage wakes the right creature", () => {
    const ctx = setup(["sleep"])
    ctx.target.currentHP = 6
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(ctx.target.conditions[0].id, "unconscious")
    ctx.sim.applyDamage(ctx.state, ctx.actor, ctx.target, { type: "damage", name: "Hit" }, 1, ctx.roundStats, { roller: ctx.roller })
    assert.equal(ctx.target.conditions.length, 0)
})

test("metamagic has an explicit ki-independent price and cannot duplicate slot consumption", () => {
    const ctx = setup(["magic-missile", "quickened-spell", item("font-of-magic", { uses: { max: "11", spent: 9 } })])
    const quick = ctx.actor.actions.find(a => a.actionSlot === "bonus")
    assert.ok(quick)
    assert.equal(resolveSrdAction({ ...ctx, action: quick }), true)
    assert.equal(ctx.actor.spellSlots[1].value, 1)
    assert.equal(ctx.actor.pools["uses:font-of-magic"], 0)
    assert.equal(ctx.sim.isActionAvailable(quick, ctx.state.options, ctx.actor), false)
})

test("delayed blasts, mental control, repeat saves, and a successful dispel remove the right effect", () => {
    const ctx = setup(["delayed-blast-fireball"])
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(ctx.target.currentHP, 120)
    ctx.sim.endConcentration(ctx.state, ctx.actor, { reason: "loss" })
    assert.ok(ctx.target.currentHP < 120)
    const confused = setup(["confusion"])
    assert.equal(resolveSrdAction(confused), true)
    assert.ok(confused.target.srdEffects.some(e => e.key === "confusion"))
    const caster = fighter("dispeller", "party", ["dispel-magic"])
    confused.state.combatants.push(caster)
    const next = { ...confused, actor: caster, action: caster.actions[0], roller: new DiceRoller(() => 0.9) }
    assert.equal(resolveSrdAction(next), true)
    assert.equal(confused.target.srdEffects.length, 0)
})

test("maze isolates without a first save, returns on dispel, and does not require target magic to be recast", () => {
    const ctx = setup(["maze"])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.sim.canTarget(ctx.state, ctx.actor, ctx.target, ctx.action), false)
    ctx.sim.endConcentration(ctx.state, ctx.actor)
    assert.equal(ctx.sim.canTarget(ctx.state, ctx.actor, ctx.target, ctx.action), true)
})

test("heat metal rolls again only if the bonus action is spent, without a second slot", () => {
    const ctx = setup(["heat-metal"])
    ctx.target.srd.armored = true
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP, 116)
    const follow = ctx.actor.actions.find(a => a.srd?.follow)
    assert.equal(follow.actionSlot, "bonus")
    ctx.state.round++
    srdEvent(ctx, "start")
    assert.ok(resolveSrdAction({ ...ctx, action: follow }))
    assert.equal(ctx.target.currentHP, 112)
    assert.equal(ctx.actor.spellSlots[2].value, 1)
    ctx.sim.endConcentration(ctx.state, ctx.actor)
    assert.ok(!ctx.actor.actions.includes(follow))
})

test("sorcerer metamagic grants typed advantages, with an explicit cost and linked origin", () => {
    const ctx = setup(["hold-person", "heightened-spell", item("font-of-magic", { uses: { max: "3", spent: 0 } })])
    const variant = ctx.actor.actions.find(a => a.srd?.metamagic === "heightened-spell")
    assert.ok(variant)
    const modes = []
    ctx.roller.d20 = mode => { modes.push(mode); return 5 }
    assert.ok(resolveSrdAction({ ...ctx, action: variant }))
    assert.equal(modes[0].disadvantage, true)
    assert.equal(ctx.actor.pools["uses:font-of-magic"], 0)
})

test("all active sources have executable actions; direct area, effect and turn handling complete without incidental 1d6 damage", () => {
    for (const source of srdSources) {
        const row = describeSrdItem(source)
        if (row.status !== "active" && row.status !== "partial") continue
        const resources = ["monks-focus", "channel-divinity", "font-of-magic"].filter(key => key !== row.key)
        const ctx = setup([row.key, ...resources])
        if (row.status === "active") assert.ok(ctx.action?.executable, row.key)
        if (!ctx.action || ctx.action.actionSlot === "reaction" || !srdTargets(ctx).length) continue
        assert.equal(ctx.action.damageFormula, "", row.key)
        if (!ctx.sim.isActionAvailable(ctx.action, ctx.state.options, ctx.actor)) continue
        try {
            assert.ok(resolveSrdAction(ctx), row.key)
            for (const actor of [ctx.target, ctx.actor]) {
                const turn = { ...ctx, actor }
                srdEvent(turn, "start")
                srdEvent(turn, "end")
            }
            for (const t of ctx.state.combatants) {
                assert.ok(Number.isFinite(t.currentHP), row.key)
                assert.ok(t.currentHP >= 0 && t.currentHP <= t.maxHP, row.key)
            }
            if (ctx.actor.concentration) ctx.sim.endConcentration(ctx.state, ctx.actor)
        } catch (error) {
            throw new Error(row.key + " — " + error.message, { cause: error })
        }
    }
})

test("attacking ends invisibility and its concentration even during a weapon action", () => {
    const ctx = setup(["invisibility"])
    assert.ok(resolveSrdAction(ctx))
    assert.ok(ctx.actor.conditions.some(c => c.id === "invisible"))
    const attack = new CombatActionModel({ name: "Attack", tags: ["weaponAttack"], type: "attack", damageFormula: "1d4", attackBonus: 30 })
    ctx.sim.resolveAttackDamage(ctx.state, ctx.actor, ctx.target, attack, ctx.roller, ctx.roundStats)
    assert.equal(ctx.actor.conditions.some(c => c.id === "invisible"), false)
    assert.equal(ctx.actor.concentration, null)
})

test("the monk reserves the bonus for two strikes, defends at low HP and still fights with no ki",()=>{
    for (const [hp,ki,key] of [[120,2,"flurry-of-blows"],[22,2,"patient-defense"],[120,0,"martial-arts"]]) {
        const {sim,state,actor,target,roundStats}=setup(["patient-defense","martial-arts","flurry-of-blows",item("monks-focus",{uses:{max:2,spent:2-ki}})])
        actor.currentHP=hp
        actor.actions.push(new CombatActionModel({type:"attack",name:"Fist",tags:["weaponAttack","melee","unarmed"],attackBonus:10,damageFormula:"1"}))
        sim.runTurn(state,actor,new DiceRoller(()=>.6),roundStats)
        assert.equal(actor.actionUses["Локализация "+key],1,JSON.stringify(actor.actionUses))
        assert.equal(actor.pools["uses:monks-focus"],Math.max(0,ki-1))
        if(key==="flurry-of-blows") assert.ok(target.currentHP<=107)
    }
})
test("Bardic Inspiration survives automatic hits, natural ones and impossible attacks until a near miss",()=>{
    const ally=fighter("ally","party")
    const ctx=setup(["bardic-inspiration"],[],[ally])
    assert.ok(resolveSrdAction(ctx))
    const action=new CombatActionModel({type:"attack",name:"Test",attackBonus:0,damageFormula:"2",tags:["melee","weaponAttack"]})
    const attack=n=>ctx.sim.resolveAttackDamage(ctx.state,ally,ctx.target,action,new DiceRoller(()=> (n-.5)/20),ctx.roundStats,action.attacks[0])
    for(const roll of [20,1,2,15]) attack(roll)
    assert.ok(ally.srdEffects.some(e=>e.key==="bardic-inspiration"))
    const before=ctx.target.currentHP
    attack(12)
    assert.equal(ctx.target.currentHP,before-2)
    assert.ok(!ally.srdEffects.some(e=>e.key==="bardic-inspiration"))
})
test("Dark One's Own Luck adds to the original roll and is not wasted on impossible saves",()=>{
    for(const [dc,hp,remaining] of [[15,120,0],[24,110,1],[10,120,1]]) {
        const ctx=setup([],["dark-ones-own-luck"])
        const action=new CombatActionModel({type:"save",saveAbility:"str",saveDC:dc,damageFormula:"10"})
        ctx.sim.resolveSaveDamage(ctx.state,ctx.actor,ctx.target,action,new DiceRoller(()=>.5),ctx.roundStats)
        assert.equal(ctx.target.currentHP,hp,"dc "+dc)
        assert.equal(ctx.target.pools["uses:dark-ones-own-luck"],remaining)
    }
})
test("Cutting Words protects an ally only on a reversible hit, once, within sight and hearing",()=>{
    const bard=fighter("bard","party",["bardic-inspiration","cutting-words"])
    const ctx=setup([],[],[bard])
    const pool=bard.srd.poolKeys["bardic-inspiration"]
    const charges=bard.pools[pool]
    const strike=(margin=0,d20=12)=>srdEvent({...ctx,actor:ctx.target},"attackBonus",
        {action:{tags:[]},target:ctx.actor,margin,d20})
    assert.equal(strike(-1),0)
    assert.equal(strike(20),0)
    assert.equal(strike(0,20),0)
    bard.position.x=20
    assert.equal(strike(),0)
    bard.position.x=1
    ctx.target.conditions=[{id:"deafened"}]
    assert.equal(strike(),0)
    ctx.target.conditions=[]
    bard.conditions=[{id:"blinded"}]
    assert.equal(strike(),0)
    bard.conditions=[]
    ctx.state.world={distance:()=>5,canSee:()=>true,canHear:()=>false}
    assert.equal(strike(),0)
    ctx.state.world.canHear=()=>true
    assert.equal(bard.pools[pool],charges)
    assert.ok(strike()<0)
    assert.equal(strike(),0)
    assert.equal(bard.pools[pool],charges-1)
    assert.equal(bard.reactionAvailable,false)
})
test("Bardic Inspiration needs a hearing ally and saves the die for a recoverable saving throw",()=>{
    const ally=fighter("ally","party")
    const ctx=setup(["bardic-inspiration"],[],[ally])
    ally.conditions=[{id:"deafened"}]
    assert.equal(srdActionScore(ctx),0)
    ally.conditions=[]
    assert.ok(resolveSrdAction(ctx))
    const save=dc=>ctx.sim.resolveSaveDamage(ctx.state,ctx.target,ally,new CombatActionModel({
        type:"save",saveAbility:"str",saveDC:dc,damageFormula:"5"}),new DiceRoller(()=>.5),ctx.roundStats)
    save(10)
    save(30)
    assert.ok(ally.srdEffects.some(e=>e.key==="bardic-inspiration"))
    save(16)
    assert.equal(ally.currentHP,115)
    assert.ok(!ally.srdEffects.some(e=>e.key==="bardic-inspiration"))
})
test("a cleric uses one low slot for a single casualty and mass healing for two",()=>{
    for (const count of [1,2]) {
        const allies=Array.from({length:count},(_,i)=>fighter("ally"+i,"party",[],{currentHP:0,lifeState:"unstable"}))
        const ctx=setup(["mass-healing-word","healing-word"],[],allies)
        ctx.state.options.useTacticalVariance=false
        const chosen=ctx.sim.chooseAction(ctx.state,ctx.actor,{slot:"bonus",phase:"preAction"})
        assert.equal(chosen?.srd.key,count===1?"healing-word":"mass-healing-word")
        assert.ok(resolveSrdAction({...ctx,action:chosen}))
        for(const ally of allies) assert.ok(ally.currentHP>0)
        assert.equal(ctx.actor.spellSlots[count===1?1:3].value,1)
        assert.equal(ctx.actor.spellSlots[count===1?3:1].value,2)
    }
})
test("a fighter saves Second Wind for a wound worth treating",()=>{
    const ctx=setup(["second-wind"])
    ctx.actor.currentHP=119
    assert.equal(srdActionScore(ctx),0)
    ctx.actor.currentHP=71
    assert.ok(srdActionScore(ctx)>0)
})
test("Lay on Hands splits a scarce pool between nearby fallen allies across turns",()=>{
    const allies=["left","right"].map(id=>fighter(id,"party",[],{currentHP:0,lifeState:"unstable"}))
    const ctx=setup(["lay-on-hands"],[],allies)
    const pool="uses:lay-on-hands"
    ctx.actor.pools[pool]=10
    assert.equal(ctx.sim.chooseAction(ctx.state,ctx.actor,{slot:ctx.action.actionSlot}),ctx.action)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.actor.pools[pool],5)
    ctx.actor.bonusSpent=false
    ctx.actor.actionSlotsRemaining=1
    ctx.state.round++
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual(allies.map(t=>t.currentHP),[5,5])
    assert.equal(ctx.actor.pools[pool],0)
})
test("an immune target leaves the last ki for Flurry when the free strike is disabled",()=>{
    const ctx=setup(["stunning-strike","martial-arts","flurry-of-blows",item("monks-focus",{uses:{max:1,spent:0}})])
    ctx.target.conditionImmunities=["stunned"]
    ctx.target.currentHP=3
    ctx.state.srdTurn=1
    const attack=new CombatActionModel({type:"attack",tags:["weaponAttack","melee"],damageFormula:"1"})
    srdEvent(ctx,"attack",{target:ctx.target,action:attack,attackPart:attack})
    assert.equal(ctx.actor.pools["uses:monks-focus"],1)
    const flurry=ctx.actor.actions.find(a=>a.srd.key==="flurry-of-blows")
    assert.equal(srdActionScore({...ctx,action:flurry}),0)
    ctx.actor.actions.find(a=>a.srd.key==="martial-arts").disabled=true
    assert.ok(srdActionScore({...ctx,action:flurry})>0)
})
test("a polymorphed bard regains Cutting Words after returning to normal",()=>{
    const bard=fighter("bard","party",["bardic-inspiration","cutting-words"],{currentHP:1})
    const ctx=setup(["polymorph"],[],[bard])
    const react=()=>srdEvent({...ctx,actor:ctx.target},"attackBonus",{target:ctx.actor,action:{tags:[]},margin:0,d20:11})
    assert.ok(resolveSrdAction(ctx))
    assert.equal(react(),0)
    ctx.sim.endConcentration(ctx.state,ctx.actor,{reason:"test"})
    assert.ok(react()<0)
})
test("a bonus spell is not wasted on a scratch before the caster can choose a main spell",()=>{
    const ctx=setup(["healing-word","mass-healing-word","fireball"])
    ctx.actor.currentHP=119
    assert.equal(ctx.sim.chooseAction(ctx.state,ctx.actor,{slot:"bonus",phase:"preAction"}),null)
    ctx.actor.currentHP=5
    assert.ok(ctx.sim.chooseAction(ctx.state,ctx.actor,{slot:"bonus",phase:"preAction"}))
})
test("Ascendant Step cannot strand a warlock outside a closed room",()=>{
    const ctx=setup(["ascendant-step","eldritch-blast"])
    ctx.actor.position={x:3,y:3}
    ctx.target.position={x:7,y:3}
    ctx.target.start=true
    ctx.target.currentHP=12
    const scene=captureScene({width:1200,height:600,grid:{type:1,size:100,units:"ft",distance:5},
        environment:{globalLight:{enabled:true,bright:true}},
        walls:Array.from({length:6},(_,i)=>({id:"w"+i,c:[500,i*100,500,(i+1)*100],
            move:20,sight:20,sound:20,light:20,door:i===3?1:0,ds:0}))})
    const sim=new EncounterSimulator({combatants:[ctx.actor,ctx.target],scene,
        options:{seed:"blocked",useInitiative:false,useTacticalVariance:false,showDebugRun:true,maxRounds:8}})
    const r=sim.runOnce(0)
    assert.ok(r.events.some(e=>e.type==="door" && e.open))
    assert.equal(r.winner,"party")
})
test("a caster keeps the unused bonus Dash distance after opening a door",()=>{
    const ctx=setup(["inflict-wounds","cunning-action"])
    ctx.actor.position={x:1,y:3}
    ctx.actor.speed=10
    ctx.actor.movement={walk:10,fly:0}
    ctx.target.position={x:6,y:3}
    ctx.target.start=true
    const scene=captureScene({width:1200,height:600,grid:{type:1,size:100,units:"ft",distance:5},
        environment:{globalLight:{enabled:true,bright:true}},
        walls:Array.from({length:6},(_,i)=>({id:"w"+i,c:[500,i*100,500,(i+1)*100],
            move:20,sight:20,sound:20,light:20,door:i===3?1:0,ds:0}))})
    const sim=new EncounterSimulator({combatants:[ctx.actor,ctx.target],scene,
        options:{seed:"dash",useInitiative:false,useTacticalVariance:false,showDebugRun:true,maxRounds:1}})
    const r=sim.runOnce(0)
    assert.equal(r.party[0].actionUses.Dash,1,JSON.stringify(r.party[0].actionUses))
    assert.equal(r.party[0].actionUses["Локализация inflict-wounds"],1)
})
test("a line or cone starting at the caster does not become a circle",()=>{
    for (const key of ["lightning-bolt","burning-hands"]) {
        const flank=fighter("flank","party",[],{position:{x:1,y:4}})
        const behind=fighter("behind","party",[],{position:{x:0,y:1}})
        const ctx=setup([key],[],[flank,behind])
        ctx.target.position.x=4
        assert.ok(srdActionScore(ctx)>0,key)
        assert.ok(resolveSrdAction(ctx))
        assert.ok(ctx.target.currentHP<120)
        for (const t of [flank,behind,ctx.actor]) assert.equal(t.currentHP,120,key+" "+t.name)
    }
})
test("Bardic Inspiration boosts one ally roll and expires immediately", () => {
    const ally = fighter("ally", "party")
    const ctx = setup(["bardic-inspiration"], [], [ally])
    assert.ok(resolveSrdAction(ctx))
    const event = () => srdEvent({ ...ctx, actor: ally }, "attackBonus", { target: ctx.target, action: { tags: [] } })
    assert.ok(event() > 0)
    assert.equal(event(), 0)
})

test("2014 control and defensive feats change the actual turn, including reaction and end-of-turn triggers", () => {
    const ctx = setup(["confusion"], ["multiattack-defense"])
    const attack = new CombatActionModel({ type: "attack", name: "Sword", tags: ["weaponAttack", "melee"], damageFormula: "1d6" })
    ctx.sim.applyDamage(ctx.state, ctx.actor, ctx.target, attack, 2, ctx.roundStats, { roller: ctx.roller })
    assert.equal(srdEvent(ctx, "attackBonus", { target: ctx.target, action: attack }), -4)
    assert.ok(resolveSrdAction(ctx))
    srdEvent({ ...ctx, actor: ctx.target }, "start")
    assert.equal(ctx.target.reactionAvailable, false)
    assert.equal(ctx.target.actionSlotsRemaining, 0)
})

test("control retained by failed end saves, removed on a later success without clearing unrelated conditions", () => {
    const ctx = setup(["hold-person"])
    resolveSrdAction(ctx)
    const turn = { ...ctx, actor: ctx.target }
    srdEvent(turn, "end")
    assert.equal(ctx.target.conditions.length, 1)
    srdEvent({ ...turn, roller: new DiceRoller(() => 0.95) }, "end")
    assert.equal(ctx.target.conditions.length, 0)
    assert.equal(ctx.actor.concentration, null)
})

test("a monk decides on Quivering Palm after an eligible unarmed hit and pays ki once", () => {
    const ctx = setup(["quivering-palm", "monks-focus"])
    const attack = { type: "attack", name: "Fist", id: "fist", tags: ["melee", "weaponAttack", "martial-arts"], srd: { key: "martial-arts" } }
    srdEvent(ctx, "attack", { action: attack, target: ctx.target })
    assert.equal(ctx.actor.pools["uses:monks-focus"], 8)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP, 0)
    assert.equal(ctx.actor.pools["uses:monks-focus"], 8)
})

test("a minute-long summon spends ten actions, interrupts without losing a slot, never summons early", () => {
    const ctx = setup(["conjure-elemental"])
    for (let i = 0; i < 9; i++) {
        ctx.actor.actionSlotsRemaining = 1
        ctx.state.round = i + 1
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.actor.actionSlotsRemaining, 0)
        assert.equal(ctx.state.combatants.length, 2)
        assert.equal(ctx.actor.spellSlots[5].value, 2)
    }
    ctx.actor.actionSlotsRemaining = 1
    ctx.state.round++
    resolveSrdAction(ctx)
    assert.equal(ctx.actor.spellSlots[5].value, 1)
    assert.equal(ctx.state.combatants.length, 3)
    const cancelled = setup(["conjure-elemental"])
    resolveSrdAction(cancelled)
    cancelled.sim.endConcentration(cancelled.state, cancelled.actor)
    assert.equal(cancelled.state.combatants.length, 2)
    assert.equal(cancelled.actor.spellSlots[5].value, 2)
    assert.equal(cancelled.actor.srdCasting, undefined)
})

test("a pictured object neither injures a creature nor impedes movement and a successful investigation reveals it", () => {
    const ctx = setup(["minor-illusion"])
    assert.ok(resolveSrdAction(ctx))
    const image = ctx.state.srdZones[0].zone
    assert.equal(image.kind, "illusion")
    assert.ok(image.clearFor.includes(ctx.actor.id))
    assert.equal(image.clearFor.includes(ctx.target.id), false)
    srdEvent({ ...ctx, actor: ctx.target, roller: new DiceRoller(() => 0.95) }, "start")
    assert.ok(image.clearFor.includes(ctx.target.id))
    assert.equal(ctx.target.currentHP, ctx.target.maxHP)
})

test("plant growth requires actual vegetation and does not pave unrelated tiles with difficult terrain", () => {
    const ctx = setup(["plant-growth"])
    assert.equal(resolveSrdAction(ctx), false)
    ctx.state.scene = { regions: [{ behaviors: [{ type: "dnd5e.difficultTerrain", types: ["plants"] }] }] }
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(ctx.state.srdZones[0].zone.plantsOnly, true)
    assert.equal(ctx.state.srdZones[0].zone.difficulty, 4)
})

test("an already bound familiar can use a reaction on behalf of its warlock, unrelated summons cannot", () => {
    const pet = fighter("pet", "party", [], { actions: [{ type: "attack", attackBonus: 30, damageFormula: "5", tags: ["weaponAttack"] }] })
    const ctx = setup(["pact-of-the-chain", { ...item("find-familiar"), uuid: "Actor.master.Item.familiar" }], [], [pet])
    pet.srd.summonOrigin = "Actor.other.Item.familiar"
    assert.deepEqual(srdTargets(ctx), [])
    pet.srd.summonOrigin = "Actor.master.Item.familiar"
    assert.equal(resolveSrdAction(ctx), true)
    assert.equal(pet.reactionAvailable, false)
    assert.equal(ctx.target.currentHP, 115)
    assert.equal(ctx.actor.actionSlotsRemaining, 0)
})

test("the soul container and possession are private combat objects. Dispelling releases the living body", () => {
    const ctx = setup(["magic-jar"])
    for (let i = 0; i < 10; i++) {
        ctx.state.round = i + 1
        ctx.actor.actionSlotsRemaining = 1
        assert.ok(resolveSrdAction(ctx))
    }
    assert.ok(ctx.actor.conditions.some(c => c.id === "unconscious"))
    const soul = ctx.state.combatants.find(a => a.srdSoul)
    assert.ok(soul)
    ctx.state.round++
    assert.ok(resolveSrdAction({ ...ctx, actor: soul, action: soul.actions[0] }))
    assert.equal(ctx.target.team, "party")
    assert.equal(ctx.target.abilityMods.int, 5)
    const dispeller = fighter("dispeller", "enemy", ["dispel-magic"])
    ctx.state.combatants.push(dispeller)
    assert.ok(resolveSrdAction({ ...ctx, actor: dispeller, action: dispeller.actions[0], roller: new DiceRoller(() => 0.99) }))
    assert.equal(ctx.target.team, "enemy")
    assert.equal(ctx.actor.conditions.length, 0)
    assert.equal(soul.engaged, false)
})

test("two separate spell grants share the source UUID but retain their own methods and item charges", () => {
    const innate = { ...item("magic-missile", { method: "innate", uses: { max: "1", spent: 0 } }), id: "ancestry" }
    const normal = { ...item("magic-missile"), id: "book" }
    const actor = fighter("hero", "party", [innate, normal])
    assert.equal(actor.actions.length, 2)
    assert.equal(actor.actions.find(a => a.sourceId === "ancestry").costs[0].key, "uses:ancestry")
    assert.equal(actor.actions.find(a => a.sourceId === "book").costs.length, 0)
    assert.equal(actor.actions.find(a => a.sourceId === "book").consumesSpellSlot, true)
})

test("a user-authored Activity keeps its resolved formula and is flagged for review", () => {
    const spell = item("fire-bolt", { activities: {
        custom: { type: "attack", damage: { parts: [{ custom: { enabled: true, formula: "3d12+2" } }] } }
    } })
    const actor = new CombatantModel({ id: "hero", actions: [{
        id: "cast", type: "attack", damageFormula: "3d12+2", sourceId: spell.id, tags: ["spell"]
    }] })
    applySrdFeatures(actor, { type: "character", items: [spell], system: {} }, { CombatActionModel })
    assert.equal(actor.actions.length, 1)
    assert.equal(actor.actions[0].damageFormula, "3d12+2")
    assert.equal(actor.srd.coverage[0].status, "partial")
    assert.ok(actor.warnings.some(w => w.includes("3d12+2")))
})

test("actors lacking the exact required source never acquire a phantom slot or passive charge", () => {
    const ctx = setup(["flurry-of-blows"])
    assert.equal(ctx.sim.isActionAvailable(ctx.action, ctx.state.options, ctx.actor), false)
    assert.ok(ctx.actor.warnings.some(w => /monks-focus/.test(w)))
})

test("True Strike survives until the next attack, concentration expires after that one roll", () => {
    const ctx = setup(["true-strike"])
    srdEvent(ctx, "start")
    assert.ok(resolveSrdAction(ctx))
    srdEvent(ctx, "end")
    srdEvent(ctx, "start")
    const mode = {}
    srdEvent(ctx, "attackMode", { action: { tags: ["weaponAttack"] }, target: ctx.target, mode })
    assert.equal(mode.advantage, true)
    assert.equal(ctx.actor.concentration, null)
})

test("Alter Self creates a magical natural attack only during concentration", () => {
    const ctx = setup(["alter-self"])
    assert.ok(resolveSrdAction(ctx))
    const unarmed = ctx.actor.actions.find(a => a.tags.includes("unarmed"))
    assert.ok(unarmed?.tags.includes("magicWeapon"))
    assert.equal(unarmed.damageFormula, "1d6+2")
    ctx.sim.endConcentration(ctx.state, ctx.actor)
    assert.ok(!ctx.actor.actions.includes(unarmed))
})

test("casting another spell ends ordinary invisibility even without another concentration effect", () => {
    const ctx = setup(["invisibility", "magic-missile"])
    assert.ok(resolveSrdAction(ctx))
    ctx.actor.actionSlotsRemaining = 1
    assert.ok(resolveSrdAction({ ...ctx, action: ctx.actor.actions.find(a => a.srd.key === "magic-missile") }))
    assert.equal(ctx.actor.concentration, null)
})

test("the checked coverage report and runtime rules agree on the complete source catalog", async () => {
    const { readFile } = await import("node:fs/promises")
    const { coverageReport } = await import("./srd/coverage.mjs")
    const report = await readFile(new URL("../docs/srd-2014-coverage.md", import.meta.url), "utf8")
    assert.equal(report.replaceAll("\r\n", "\n"), coverageReport())
    for (const row of srdSources) assert.ok(report.includes(row.uuid), row.uuid)
})
test("Blindness/Deafness can deafen a target immune to blindness, with a repeated save",()=>{
 const ctx=setup(["blindness-deafness"])
 ctx.target.conditionImmunities.push("blinded")
 assert.equal(resolveSrdAction(ctx),true)
 assert.ok(ctx.target.conditions.some(c=>c.id==="deafened"))
 assert.equal(ctx.target.srdEffects.find(e=>e.key==="blindness-deafness").repeatSave,"con")
})

test("seven limited invocations require a pact slot and their own long-rest use", () => {
    for (const key of ["minions-of-chaos", "sign-of-ill-omen", "thief-of-five-fates", "bewitching-whispers",
        "dreadful-word", "mire-the-mind", "sculptor-of-flesh"]) {
        const { actor, sim, state } = setup([key])
        const cast = actor.actions.find(a => a.srd?.origin === key)
        const available = () => sim.isActionAvailable(cast, state.options, actor)
        assert.equal(available(), false, key + " ordinary slots")
        actor.spellSlots[5].pact = { max: 2, value: 2 }
        assert.equal(available(), true, key)
        assert.equal(sim.consumeAction(actor, cast), 5)
        assert.deepEqual(actor.spellSlots[5], { value: 1, max: 2, pact: { value: 1, max: 2 } })
        assert.equal(actor.pools["uses:" + key], 0)
        assert.equal(available(), false, key + " already spent")
    }
})

test("Chains of Carceri allows one attempt per eligible target and caster, independent of spell slots", () => {
    const ctx = setup(["chains-of-carceri"])
    ctx.action = ctx.actor.actions.find(a => a.srd?.origin === "chains-of-carceri")
    ctx.actor.spellSlots = {}
    ctx.target.srd.kind = "humanoid"
    assert.deepEqual(srdTargets(ctx), [])
    for (const type of ["celestial", "elemental", "fiend"]) {
        ctx.target.srd.kind = type
        assert.equal(srdTargets(ctx)[0], ctx.target, type)
    }
    ctx.target.saveBonuses = { wis: 50 }
    assert.ok(resolveSrdAction(ctx))
    if (ctx.actor.concentration) ctx.sim.endConcentration(ctx.state, ctx.actor)
    assert.deepEqual(srdTargets(ctx), [])
    const other = fighter("other", "enemy")
    other.srd.kind = "fiend"
    ctx.state.combatants.push(other)
    assert.equal(srdTargets(ctx)[0], other)
    const ally = fighter("warlock2", "party", ["chains-of-carceri"])
    assert.equal(srdTargets({ ...ctx, actor: ally })[0], ctx.target)
})

test("Revivify times the minute from actual death and requires an intact body", () => {
    const ally = fighter("ally", "party", [], { currentHP: 0, lifeState: "unstable", deathFailures: 2, firstDropRound: 1 })
    const ctx = setup(["revivify"], [], [ally])
    ctx.state.round = 5
    ctx.sim.rollDeathSave(ctx.state, ally, { d20: () => 5 })
    assert.equal(ally.dead, true)
    ctx.state.round = 16
    assert.deepEqual(srdTargets(ctx), [])
    ctx.state.round = 15
    assert.equal(srdTargets(ctx)[0], ally)
    for (const flag of ["disintegrated", "srdAnimated"]) {
        ally[flag] = true
        assert.equal(resolveSrdAction(ctx), false)
        assert.equal(ctx.actor.spellSlots[3].value, 2)
        ally[flag] = false
    }
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual([ally.dead, ally.lifeState, ally.currentHP, ally.deathFailures], [false, "active", 1, 0])
    assert.equal(ally.firstDropRound, 1)
    assert.equal(ctx.actor.spellSlots[3].value, 1)
})


function lightingDuel(walls = []) {
    const ctx = setup(["darkness"], ["daylight", "light", "continual-flame"])
    const { actor, target, state } = ctx
    state.world = createSceneRuntime(captureScene({ id: "night", width: 4000, height: 500,
        grid: { type: 1, size: 100, distance: 5, units: "ft" }, walls,
        environment: { globalLight: { enabled: true, bright: true } } }))
    for (const c of state.combatants) {
        c.engaged = true
        attachWorld(state, c)
    }
    state.world.setTokens(state.combatants)
    ctx.light = key => resolveSrdAction({ ...ctx, actor: target, action: target.actions.find(a => a.srd?.key === key) })
    return ctx
}

test("Daylight cast inside Darkness dispels the spell and ends its concentration even in reverse order", () => {
    for (const darknessFirst of [true, false]) {
        const ctx = lightingDuel()
        if (!darknessFirst) assert.ok(ctx.light("daylight"))
        assert.ok(resolveSrdAction(ctx))
        if (darknessFirst) {
            assert.equal(ctx.state.world.illumination(ctx.target), "magicalDarkness")
            assert.ok(ctx.light("daylight"))
        }
        assert.deepEqual(ctx.state.srdZones.map(e => e.key), ["daylight"])
        assert.equal(ctx.actor.concentration, null)
        assert.equal(ctx.state.world.illumination(ctx.target), "bright")
    }
})

test("Darkness dispels low-level lights on overlap, leaving upcast Continual Flame intact", () => {
    for (const high of [false, true]) {
        const ctx = lightingDuel()
        if (high) {
            ctx.target.spellSlots[2].value = 0
            ctx.target.spellSlots[3].pact = { value: 2, max: 2 }
        }
        assert.ok(ctx.light("continual-flame"))
        assert.ok(resolveSrdAction(ctx))
        assert.deepEqual(ctx.state.srdZones.map(e => e.key), high ? ["continual-flame", "darkness"] : ["darkness"])
        assert.equal(ctx.state.world.illumination(ctx.target), high ? "bright" : "magicalDarkness")
        assert.ok(ctx.actor.concentration)
    }
})

test("opening a light-blocking door allows dispelling across it, without touching the scene", () => {
    const door = { id: "portal", c: [300, 0, 300, 500], door: 1, ds: 0, light: 1, sight: 1, move: 1 }
    const ctx = lightingDuel([door])
    assert.ok(resolveSrdAction(ctx))
    ctx.target.position = { x: 3, y: 1 }
    assert.ok(ctx.light("daylight"))
    assert.equal(ctx.state.srdZones.length, 2)
    assert.ok(changeDoor(ctx.sim, ctx.state, ctx.target, "portal", true))
    assert.deepEqual(ctx.state.srdZones.map(e => e.key), ["daylight"])
    assert.equal(ctx.actor.concentration, null)
    assert.equal(door.ds, 0)
})

test("an adjacent chamber gets no difficult terrain or failed saves from a spell behind the wall", () => {
    const { actor, target, state, sim, roller, roundStats } = setup(["grease"])
    state.world = createSceneRuntime(captureScene({ id: "room", width: 600, height: 500,
        grid: { type: 1, size: 100, distance: 5, units: "ft" },
        walls: [{ id: "wall", c: [300, 0, 300, 500], move: 1, sight: 1, light: 1 }],
        environment: { globalLight: { enabled: true } } }))
    const bystander = fighter("hidden", "enemy", [], { position: { x: 3, y: 1 } })
    const corner = fighter("corner", "enemy", [], { position: { x: 1, y: 2 } })
    const high = fighter("flying", "enemy", [], { position: { x: 2, y: 2, elevation: 10 } })
    high.flying = true
    state.combatants.push(bystander, corner, high)
    for (const t of state.combatants) {
        attachWorld(state, t)
        t.engaged = true
    }
    state.world.setTokens(state.combatants)
    const action = actor.actions.find(a => a.srd?.key === "grease")
    const cost = (unit, x, y) => state.world.path(unit, { position: { x, y } }, 0, [])[0].cost
    assert.ok(resolveSrdAction({ actor, target, state, sim, roller, roundStats, action }))
    assert.ok(corner.conditions.some(c => c.id === "prone"))
    assert.ok(!bystander.conditions.some(c => c.id === "prone"))
    assert.ok(!high.conditions.some(c => c.id === "prone"))
    assert.equal(cost(bystander, 3, 2), 5)
    assert.equal(cost(bystander, 3, 0), 5)
    assert.equal(cost({ ...bystander, position: { x: 3, y: 0 } }, 3, 1), 5)
    assert.equal(cost(target, 1, 2), 10)
})

test("a carried light is dispelled when the carrier enters the edge of magical darkness", () => {
    const ctx = lightingDuel()
    assert.ok(resolveSrdAction(ctx))
    ctx.target.position = { x: 20, y: 1 }
    assert.ok(ctx.light("light"))
    assert.equal(ctx.state.srdZones.length, 2)
    ctx.target.position = { x: 12, y: 1 }
    srdEvent({ ...ctx, actor: ctx.target }, "move")
    assert.deepEqual(ctx.state.srdZones.map(e => e.key), ["darkness"])
})

test("opening and closing a door updates Silence before any creature takes another step", () => {
    const ctx = setup(["silence"])
    const { state, sim, actor, target } = ctx
    state.world = createSceneRuntime(captureScene({ id: "hall", width: 1000, height: 500,
        grid: { type: 1, size: 100, distance: 5, units: "ft" },
        walls: [{ id: "gate", c: [200, 0, 200, 500], door: 1, ds: 1, sight: 1, sound: 1, move: 1 }],
        environment: { globalLight: { enabled: true } } }))
    for (const c of state.combatants) {
        c.engaged = true
        attachWorld(state, c)
    }
    state.world.setTokens(state.combatants)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.srdSilenced, true)
    assert.ok(changeDoor(sim, state, actor, "gate", false))
    assert.equal(actor.srdSilenced, false)
    assert.equal(target.srdSilenced, true)
    assert.ok(changeDoor(sim, state, actor, "gate", true))
    assert.equal(actor.srdSilenced, true)
})
