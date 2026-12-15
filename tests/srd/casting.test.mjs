import test from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readPacks } from "./read-packs.mjs"
import { srdRule } from "../../scripts/srd/rules.mjs"
import { FoundryActorAdapter } from "../../scripts/foundry-actor-adapter.mjs"
import { CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState } from "../../scripts/combat-simulator.mjs"
import { applySrdFeatures, srdSources, srdTargets, srdActionScore, resolveSrdAction, srdEvent } from "../../scripts/srd/effects.mjs"

const catalogue = new Map(srdSources.map(row => [row.key, row]))
function make(id, team, spells, x) {
    const hero = new CombatantModel({
        id, name: id, team, maxHP: 160, level: 7, AC: 12, position: { x, y: 1 }, proficiencyBonus: 3,
        abilityMods: { cha: 4, con: 1, wis: 0, dex: 1 },
        spellSlots: Object.fromEntries([1, 2, 3, 4].map(i => [i, { max: 3, value: 3 }]))
    })
    const items = spells.map(entry => {
        const [key, properties = ["vocal", "somatic"]] = Array.isArray(entry) ? entry : [entry]
        const { type, uuid, level } = catalogue.get(key)
        return { id: key, name: key, type, _stats: { compendiumSource: uuid }, system: {
            level, prepared: 1, properties, uses: key === "font-of-magic" ? { max: 8 } : {}, source: { rules: "2014" }
        } }
    })
    return applySrdFeatures(hero, { type: "character", items, system: { attributes: { spellcasting: "cha", spelldc: 15 } } }, { CombatActionModel })
}
function duel(spells, enemy = [], extra = []) {
    const actor = make("caster", "party", [...spells, "font-of-magic"], 1)
    const target = make("guard", "enemy", enemy, 2)
    const combatants = [actor, target, ...extra]
    const sim = new EncounterSimulator({ combatants })
    const state = new SimulationState({ combatants, options: sim.options, rng: () => 0.6 })
    state.round = 1
    const ctx = { actor, target, sim, state, roller: new DiceRoller(() => 0.6), roundStats: sim.createRoundStats(state) }
    actor.turnSpellCast = {}
    ctx.pick = (key, meta) => actor.actions.find(a => a.srd?.key === key && a.srd?.metamagic === meta)
    ctx.cast = (key, meta) => resolveSrdAction({ ...ctx, action: ctx.pick(key, meta) })
    ctx.available = (key, meta) => sim.isActionAvailable(ctx.pick(key, meta), state.options, actor)
    return ctx
}

test("a bonus cantrip limits the rest of that turn to single-action cantrips, including reactions to counters", () => {
    const d = duel(["ray-of-frost", "quickened-spell", "counterspell", "magic-missile"], ["counterspell"])
    assert.ok(d.cast("ray-of-frost", "quickened-spell"))
    assert.equal(d.actor.spellSlots[3].value, 3, "no same-turn reaction against counterspell")
    assert.equal(d.target.currentHP, 160)
    assert.equal(d.available("magic-missile"), false)
    assert.ok(d.available("ray-of-frost"))
    assert.equal(d.available("ray-of-frost", "quickened-spell"), false)
    d.actor.turnSpellCast = null
    assert.ok(d.available("counterspell"))
})

test("a leveled action prevents quickening a cantrip on the same turn, without charging sorcery points", () => {
    const d = duel(["ray-of-frost", "quickened-spell", "magic-missile"])
    assert.ok(d.cast("magic-missile"))
    assert.equal(d.cast("ray-of-frost", "quickened-spell"), false)
    assert.equal(d.actor.pools["uses:font-of-magic"], 8)
})

test("Subtle Spell removes somatic and verbal components, but a material component can still be seen", () => {
    for (const properties of [["somatic"], ["somatic", "vocal"], ["vocal", "somatic", "material"]]) {
        const d = duel([["ray-of-frost", properties], "subtle-spell"], ["counterspell"])
        d.actor.srdSilenced = true
        assert.ok(d.pick("ray-of-frost", "subtle-spell"))
        assert.ok(d.cast("ray-of-frost", "subtle-spell"))
        const visible = properties.includes("material")
        assert.equal(d.target.spellSlots[3].value, visible ? 2 : 3)
        assert.equal(d.target.currentHP === 160, visible)
        assert.equal(d.actor.pools["uses:font-of-magic"], 7)
    }
})

test("Twin requires two legal targets and never consumes a slot or sorcery points on a single target", () => {
    const d = duel(["guiding-bolt", "twinned-spell"])
    const ctx = { ...d, action: d.pick("guiding-bolt", "twinned-spell") }
    assert.ok(ctx.action)
    assert.equal(srdTargets(ctx).length, 0)
    assert.equal(srdActionScore(ctx), 0)
    assert.equal(resolveSrdAction(ctx), false)
    assert.equal(d.actor.spellSlots[1].value, 3)
    assert.equal(d.actor.pools["uses:font-of-magic"], 8)
    assert.equal(d.actor.actionSlotsRemaining, 1)
})

test("Twin uses current slot level for cost and eligibility, including a multiclass Pact slot", () => {
    const other = make("guard2", "enemy", [], 3)
    const d = duel(["hold-person", "guiding-bolt", "twinned-spell"], [], [other])
    d.actor.spellSlots = { 4: { value: 2, max: 2, pact: { value: 2, max: 2 } } }
    assert.equal(d.available("hold-person", "twinned-spell"), false, "upcast already allows extra targets")
    d.actor.pools["uses:font-of-magic"] = 2
    assert.equal(d.available("guiding-bolt", "twinned-spell"), false)
    d.actor.pools["uses:font-of-magic"] = 8
    assert.ok(d.cast("guiding-bolt", "twinned-spell"))
    assert.equal(d.actor.pools["uses:font-of-magic"], 4)
    assert.equal(d.actor.spellSlots[4].pact.value, 1)
    assert.ok(d.target.currentHP < 160 && other.currentHP < 160)
})

test("Empowered damage rolls the original pool only once and rerolls no more than the Charisma allowance", () => {
    const d = duel(["fireball", "empowered-spell"])
    let calls = 0
    d.roller = new DiceRoller(() => { calls++; return 0.2 })
    d.roller.d20 = () => 5
    assert.ok(resolveSrdAction({ ...d, action: d.pick("fireball", "empowered-spell") }))
    assert.equal(calls, 12, "8d6 + four rerolls")
})

test("a character without a CR uses its level for forms while CR 0 and fractional monster CR survive cloning", () => {
    for (const [type, cr, expected] of [["character", undefined, ""], ["character", null, ""], ["npc", 0, "0"],
        ["npc", { value: 0 }, "0"], ["npc", 0.25, "1/4"], ["npc", "1/2", "1/2"]]) {
        const doc = { type, id: "actor", name: "A", items: [], system: { details: { level: 7, cr }, attributes: { hp: { value: 10, max: 10 } } } }
        const copy = FoundryActorAdapter.fromActor(doc).cloneForRun()
        assert.equal(copy.cr, expected)
        assert.equal(copy.level, 7)
    }
})

test("casting restrictions match every automated SRD spell in the installed 2014 pack", {
    skip: !existsSync("../../systems/dnd5e/packs/spells") && "needs installed dnd5e packs"
}, async () => {
    const mismatches = []
    for (const { type, system } of await readPacks()) {
        const key = system.identifier, rule = srdRule(key)
        if (type !== "spell" || !rule?.family) continue
        const check = (field, actual, expected) => {
            if (actual !== expected) mismatches.push({ key, field, actual, expected })
        }
        if (system.range?.units === "ft" && Number(system.range.value) > 0) check("feet", rule.range, Number(system.range.value))
        check("concentration", Boolean(rule.concentration), system.properties.includes("concentration"))
        if (["action", "bonus", "reaction"].includes(system.activation?.type)) check("slot", rule.slot || "action", system.activation.type)
        const duration = system.duration
        const rounds = ({ minute: 10, hour: 600, day: 14400, round: 1 }[duration?.units] || 0) * Number(duration?.value)
        // Contagion has separate incubation and disease phases. Other one-off effects may store duration on their runtime entry.
        if (rounds && (rule.rounds || rule.repeat) && key !== "contagion") check("rounds", rule.rounds, rounds)
    }
    assert.deepEqual(mismatches, [])
})

test("an innate attack uses the granted ability and keeps its own charge", () => {
    const actor = make("elf", "party", [], 1)
    actor.abilityMods.int = 1
    const { type, uuid } = catalogue.get("ray-of-frost")
    const item = { name: "Elf", id: "racial", type, _stats: { compendiumSource: uuid },
        system: { method: "innate", ability: "int", level: 0, prepared: 2, uses: { max: 1 } } }
    applySrdFeatures(actor, { type: "character", items: [item], system: { attributes: { spellcasting: "cha", spelldc: 15 } } }, { CombatActionModel })
    const spell = actor.actions.find(a => a.sourceId === item.id)
    assert.equal(spell.attackBonus, 4)
    assert.equal(spell.saveDC, 12)
    assert.equal(spell.costs[0].key, "uses:racial")
})

test("Empower costs nothing on interruption or when no low die is rerolled", () => {
    for (const counter of [true, false]) {
        const d = duel(["fireball", "empowered-spell"], counter ? ["counterspell"] : [])
        d.roller = new DiceRoller(() => 0.95)
        assert.ok(resolveSrdAction({ ...d, action: d.pick("fireball", "empowered-spell") }))
        assert.equal(d.actor.pools["uses:font-of-magic"], 8)
        assert.equal(d.actor.spellSlots[3].value, 2)
    }
})

test("Empower combines with Quickened Spell, keeps the second roll, and spends a single extra point", () => {
    const d = duel(["fireball", "empowered-spell", "quickened-spell"])
    const rolls = [2, 6, 1, 2, 4, 1, 5, 1, 2, 2, 3, 1]
    d.roller.d20 = () => 3
    d.roller.die = sides => {
        assert.equal(sides, 6)
        return rolls.shift()
    }
    assert.ok(d.cast("fireball", "quickened-spell"))
    assert.equal(d.actor.pools["uses:font-of-magic"], 5)
    assert.equal(d.target.currentHP, 160 - (2 + 6 + 4 + 5 + 2 + 2 + 3 + 1))
    assert.equal(rolls.length, 0)
})

test("Empower only charges after an attack hits, respects critical dice and never rerolls twice", () => {
    for (const hit of [false, true]) {
        const d = duel(["guiding-bolt", "empowered-spell"])
        const rolls = [1, 2, 3, 2, 6, 6, 6, 6, 3, 3, 3, 3]
        d.roller.d20Result = () => ({ value: hit ? 20 : 1, rolls: [hit ? 20 : 1], mode: "normal" })
        d.roller.die = sides => sides === 20 ? (hit ? 20 : 1) : rolls.shift()
        assert.ok(d.pick("guiding-bolt", "empowered-spell"))
        assert.ok(d.cast("guiding-bolt", "empowered-spell"))
        assert.equal(d.actor.pools["uses:font-of-magic"], hit ? 7 : 8)
        assert.equal(d.target.currentHP, hit ? 124 : 160)
        assert.equal(rolls.length, hit ? 0 : 12)
    }
})

test("Extended Spell doubles duration only at casting and never permits more than 24 hours", () => {
    const d = duel(["hold-person", "extended-spell"])
    d.roller.d20 = () => 1
    assert.ok(d.cast("hold-person", "extended-spell"))
    const entry = d.target.srdEffects.find(e => e.key === "hold-person")
    assert.equal(entry.remaining, 20)
    assert.equal(d.actor.pools["uses:font-of-magic"], 7)
    const cap = duel(["animal-friendship", "extended-spell"])
    cap.target.srd.kind = "beast"
    cap.target.abilityMods.int = -5
    cap.roller.d20 = () => 1
    assert.ok(cap.cast("animal-friendship", "extended-spell"))
    assert.equal(cap.target.srdEffects.find(e => e.key === "animal-friendship").remaining, 14400)
})

test("a single Sleep area cannot catch two enemies sixty feet apart", () => {
    const other = make("far", "enemy", [], 17)
    const d = duel(["sleep"], [], [other])
    d.target.position.x = 5
    d.target.currentHP = other.currentHP = 3
    assert.ok(d.cast("sleep"))
    assert.equal([d.target, other].filter(t => t.conditions.some(c => c.id === "unconscious")).length, 1)
})

test("an adjacent ally may spend an action to shake off Sleep or Hypnotic Pattern", () => {
    for (const key of ["sleep", "hypnotic-pattern"]) {
        const d = duel([key])
        d.target.position.x = 8
        d.target.currentHP = 3
        d.roller.d20 = () => 2
        assert.ok(d.cast(key))
        assert.equal(d.sim.canAct(d.target), false)
        const help = make("ally", "enemy", [], 9)
        d.state.combatants.push(help)
        d.sim.runTurn(d.state, help, d.roller, d.roundStats)
        assert.deepEqual(d.target.conditions, [], key)
        assert.equal(d.target.currentHP, 3)
        assert.equal(help.actionSlotsRemaining, 0)
        assert.equal(help.damageDealt, 0)
        assert.equal(d.actor.concentration ?? null, null)
    }
})

test("Hypnotic Pattern cannot incapacitate a blind or charm-immune creature caught inside its area", () => {
    const blind = make("blind", "enemy", [], 7)
    blind.conditions = [{ id: "blinded" }]
    const immune = make("immune", "enemy", [], 9)
    immune.conditionImmunities = ["charmed"]
    const d = duel(["hypnotic-pattern"], [], [blind, immune])
    d.target.position.x = 8
    d.roller.d20 = () => 1
    assert.ok(d.cast("hypnotic-pattern"))
    assert.equal(d.sim.canAct(d.target), false)
    assert.equal(d.sim.canAct(immune), true)
    assert.equal(d.sim.canAct(blind), true)
    assert.deepEqual(blind.conditions.map(c => c.id), ["blinded"])
})

test("Destroy Undead treats one-half as a numeric CR and preserves higher CR creatures", () => {
    const high = make("high", "enemy", [], 3)
    const d = duel(["channel-divinity-turn-undead", "sear-undead", "channel-divinity"], [], [high])
    d.actor.srd.classes.cleric = 5
    high.srd.kind = d.target.srd.kind = "undead"
    high.cr = "1"
    d.target.cr = "1/2"
    d.roller.d20 = () => 1
    assert.ok(d.cast("channel-divinity-turn-undead"))
    assert.ok(d.target.dead)
    assert.equal(high.dead, false)
    assert.equal(d.actor.kills, 1)
})

test("Heighten applies to one enemy's first save and never the end-of-turn repeat", () => {
    const d = duel(["hold-person", "heightened-spell"])
    const modes = []
    d.roller.d20 = mode => { modes.push(Boolean(mode.disadvantage)); return 2 }
    assert.ok(d.cast("hold-person", "heightened-spell"))
    srdEvent({ ...d, actor: d.target }, "end")
    assert.deepEqual(modes, [true, false])
    assert.equal(d.actor.pools["uses:font-of-magic"], 5)
})

test("Careful Spell protects another creature from a failed save and cannot protect the caster", () => {
    const ally = make("friend", "party", [], 2)
    const d = duel(["fireball", "careful-spell"], [], [ally])
    d.sim.chooseTargets = () => [d.actor, ally, d.target]
    d.roller.d20 = () => 1
    assert.ok(d.cast("fireball", "careful-spell"))
    assert.equal(d.target.currentHP, 128)
    assert.equal(d.actor.currentHP, 128)
    assert.equal(ally.currentHP, 144)
})

test("Distant spell distinguishes a touch spell from a numeric five foot range and a self range", () => {
    const d = duel(["cure-wounds", "inflict-wounds", "spirit-guardians", "distant-spell"])
    const rows = d.actor.srd.coverage.map(row => ({ type: row.type, _stats: { compendiumSource: row.uuid },
        id: row.key, name: row.key, system: { prepared: 1, level: row.level, uses: { max: row.key === "font-of-magic" ? 4 : 0 },
            range: { units: ({ "cure-wounds": "touch", "inflict-wounds": "ft", "spirit-guardians": "self" })[row.key] } } }))
    const hero = make("other", "party", [], 1)
    applySrdFeatures(hero, { type: "character", items: rows, system: {} }, { CombatActionModel })
    const distant = key => hero.actions.find(a => a.srd?.key === key && a.srd?.metamagic === "distant-spell")
    assert.equal(distant("cure-wounds").range, 30)
    assert.equal(distant("inflict-wounds").range, 10)
    assert.equal(distant("spirit-guardians"), undefined)
})

test("deterministic action selection actually uses Empower on an eligible damage roll", () => {
    const d = duel(["fireball", "empowered-spell"])
    d.state.options.useTacticalVariance = false
    d.target.position.x = 10
    d.roller.die = () => 1
    const chosen = d.sim.chooseAction(d.state, d.actor)
    assert.equal(chosen?.srd.metamagic, "empowered-spell")
    assert.ok(d.sim.resolveTurnAction(d.state, d.actor, chosen, d.roller, d.roundStats))
    assert.equal(d.actor.pools["uses:font-of-magic"], 7)
    d.actor.pools["uses:font-of-magic"] = 0
    d.actor.actionSlotsRemaining = 1
    assert.equal(d.sim.chooseAction(d.state, d.actor)?.srd.metamagic, undefined)
})

test("a reaction to start-of-turn damage refreshes exactly once and prevents a bonus spell that turn", () => {
    for (const ready of [false, true]) {
        const d = duel(["spirit-guardians"], ["hellish-rebuke", "healing-word"])
        assert.ok(d.cast("spirit-guardians"))
        d.target.reactionAvailable = ready
        d.target.currentHP = 80
        d.state.options.useTacticalVariance = false
        d.sim.runTurn(d.state, d.target, d.roller, d.roundStats)
        assert.equal(d.target.actionUses["hellish-rebuke"], 1)
        assert.equal(d.target.actionUses["healing-word"] ?? 0, 0)
        assert.equal(d.target.spellSlots[1].value, 2)
        assert.equal(d.target.reactionAvailable, false)
        assert.equal(d.target.turnSpellCast, null)
    }
})

test("one SRD payment records one complete action even when countered or delayed",()=>{
    for (const mode of ["normal","counter","delay","disabled","cancel"]) {
        const c=duel(["magic-missile"],mode==="counter"?["counterspell"]:[])
        const {state,sim,actor,target,roller,roundStats}=c
        const a=c.pick("magic-missile")
        state.options.showDebugRun=true
        if(mode==="delay"){
            actor.srdSlowed=true
            roller.d20=()=>15
        }
        if(mode==="disabled")a.disabled=true
        if(mode==="cancel"){
            a.srd.metamagic="heightened-spell"
            a.srd.savingTargetId="absent"
        }
        const hp=target.currentHP
        const ok=sim.resolveTurnAction(state,actor,a,roller,roundStats)
        const actions=()=>state.events?.filter(e=>e.type==="action" && e.actorId===actor.id) ?? []
        if(mode==="disabled" || mode==="cancel"){
            assert.ok(!ok,mode)
            assert.equal(actions().length,0,mode)
            assert.equal(actor.spellSlots[1].value,3)
            continue
        }
        assert.ok(ok,mode)
        assert.equal(actions().length,1,mode)
        const [event]=actions()
        assert.deepEqual([event.name,event.action,event.actionId,event.sourceId,event.targetId,event.slot],
            [a.name,a.name,a.id,a.sourceId,target.id,1])
        assert.equal(actor.spellSlots[1].value,2)
        assert.equal(actor.actionUses[a.name],1)
        if(mode==="normal") assert.ok(target.currentHP<hp)
        else assert.equal(target.currentHP,hp)
        if(mode==="counter") assert.equal(target.spellSlots[3].value,2)
        if(mode==="delay"){
            const pending=actor.srdDelayedSpell
            assert.ok(pending)
            delete actor.srdDelayedSpell
            actor.turnSpellCast={}
            actor.actionSlotsRemaining=1
            actor.turnActionSpent=false
            sim.completeDelayedSpell(state,actor,pending,roller,roundStats)
            assert.ok(target.currentHP<hp)
            assert.equal(actions().length,1)
            assert.equal(actor.spellSlots[1].value,2)
        }
    }
})

test("one action per paid turn of a prolonged cast, with a separate progress frame",()=>{
    const c=duel(["magic-missile"])
    const {state,sim,actor,roller,roundStats}=c
    const a=c.pick("magic-missile")
    a.srd.castTurns=2
    state.options.showDebugRun=true
    const use=()=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    assert.ok(use())
    assert.equal(actor.spellSlots[1].value,3)
    assert.ok(state.events.some(e=>e.type==="casting" && e.progress===1))
    actor.turnSpellCast={}
    actor.actionSlotsRemaining=1
    actor.turnActionSpent=false
    state.round=2
    assert.ok(use())
    assert.equal(actor.spellSlots[1].value,2)
    assert.deepEqual(state.events.filter(e=>e.type==="action").map(e=>[e.round,e.actionId,e.name,e.action]),
        [[1,a.id,a.name,a.name],[2,a.id,a.name,a.name]])
})

test("each minute-cast action blocks bonus spells until a new turn, not reactions, non-spell bonuses or later turns",()=>{
    const key="conjure-minor-elementals"
    const c=duel([key,"healing-word","counterspell"])
    const {state,actor,sim}=c
    actor.currentHP-=5
    const bonus=new CombatActionModel({type:"attack",attackBonus:8,range:5,damageFormula:"1",
        actionSlot:"bonus",name:"bonus",tags:["weaponAttack","melee"]})
    const next=()=>{
        state.round++
        actor.turnSpellCast={}
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=actor.bonusSpent=false
    }
    for(let i=1;i<=10;i++){
        assert.ok(c.available("healing-word"))
        assert.ok(c.cast(key))
        assert.ok(!c.available("healing-word"),"round "+i)
        assert.ok(!c.cast("healing-word"))
        assert.ok(c.available("counterspell"))
        assert.ok(sim.isActionAvailable(bonus,state.options,actor))
        assert.equal(actor.spellSlots[4].value,i<10?3:2)
        assert.equal(actor.spellSlots[1].value,3)
        assert.equal(actor.srdCasting?.progress,i<10?i:undefined)
        next()
    }
    assert.ok(c.available("healing-word"))
    const reverse=duel([key,"healing-word"])
    reverse.actor.currentHP-=5
    assert.ok(reverse.cast("healing-word"))
    assert.ok(!reverse.cast(key) && !reverse.actor.srdCasting)
    assert.equal(reverse.actor.spellSlots[4].value,3)
    const stopped=duel([key,"healing-word"])
    assert.ok(stopped.cast(key))
    stopped.sim.endConcentration(stopped.state,stopped.actor)
    assert.ok(!stopped.actor.srdCasting && !stopped.available("healing-word"))
    assert.equal(stopped.actor.spellSlots[4].value,3)
})

test("decision details distinguish metamagic from the normal cast without changing the roll or cost",()=>{
    function cast(showDecisionReasons){
        const d=duel(["fireball","empowered-spell"])
        Object.assign(d.state.options,{showDebugRun:true,showDecisionReasons,useTacticalVariance:false})
        d.target.position.x=10
        d.roller.die=()=>1
        const chosen=d.sim.chooseAction(d.state,d.actor)
        assert.equal(chosen.srd.metamagic,"empowered-spell")
        assert.ok(d.sim.resolveTurnAction(d.state,d.actor,chosen,d.roller,d.roundStats))
        const e=d.state.events.find(e=>e.type==="action")
        assert.equal(e.actionId,chosen.id)
        assert.equal(e.name,d.pick("fireball").name)
        assert.equal(d.actor.pools["uses:font-of-magic"],7)
        const notes=d.state.log.filter(l=>l.includes("[reasoning]"))
        if(showDecisionReasons) {
            const candidates=notes.find(l=>l.includes("action candidates"))
            assert.match(candidates,/fireball \(метамагия.+переброс урона\) [\d.]+/)
            assert.match(candidates,/fireball [\d.]+/)
            assert.ok(notes.some(l=>l.includes("выбирает fireball (метамагия")))
        } else assert.deepEqual(notes,[])
        return [d.actor.pools,d.actor.spellSlots,d.target.currentHP,d.actor.actionUses,d.state.events]
    }
    assert.deepEqual(cast(false),cast(true))
})

test("native effect and healing details keep metamagic visible without renaming the paid action",async()=>{
    const {addMetamagic}=await import("../../scripts/srd/metamagic.mjs")
    for (const heal of [false,true]) {
        const ally=make("ally","party",[],3)
        ally.actions.push(new CombatActionModel({name:"Sword",type:"attack",tags:["mwak","weaponAttack","melee"],
            damageFormula:"15",attackBonus:9,reach:5}))
        if (heal) Object.assign(ally,{currentHP:0,lifeState:"unstable"})
        const d=duel([],[],[ally])
        d.target.position.x=4
        Object.assign(d.state.options,{showDebugRun:true,showDecisionReasons:true,useTacticalVariance:false,useDeathSaves:true})
        const key=heal?"cure-wounds":"haste"
        const meta=heal?"distant-spell":"extended-spell"
        const spell=new CombatActionModel({id:key,name:key,sourceId:key,srd:{key},tags:["spell"],targetMode:"allies",
            consumesSpellSlot:true,...(heal ? {type:"heal",healingFormula:"10",range:5,spellLevel:1} :
                {type:"effect",range:30,spellLevel:3,effect:{kind:"haste",targetTeam:"allies",
                    durationRounds:10,concentration:true,hastedWeaponAttack:true}})})
        d.actor.actions=[spell]
        addMetamagic(d.actor,[{item:{type:"spell",id:key,system:{range:{units:heal?"touch":"ft"}}}}],
            new Set([meta]),{key:"uses:font-of-magic"},CombatActionModel)
        const modified=d.pick(key,meta)
        assert.ok(modified)
        const best=d.sim.chooseAction(d.state,d.actor)
        if (heal) assert.equal(best,modified)
        assert.equal(d.actor.pools["uses:font-of-magic"],8)
        assert.equal(d.actor.spellSlots[spell.spellLevel].value,3)
        assert.ok(d.sim.resolveTurnAction(d.state,d.actor,modified,d.roller,d.roundStats))
        const events=d.state.events.filter(e=>e.type==="action")
        assert.deepEqual(events.map(e=>[e.name,e.actionId]),[[key,modified.id]])
        assert.equal(d.actor.pools["uses:font-of-magic"],7)
        assert.equal(d.actor.spellSlots[spell.spellLevel].value,2)
        if (heal) assert.equal(ally.currentHP,10)
        else assert.equal(ally.activeEffects.find(e=>e.kind==="haste")?.durationRounds,20)
        const label=key+" (метамагия, "+(heal?"увеличенная дистанция":"увеличенная длительность")+")"
        const notes=d.state.log.filter(s=>s.includes("[reasoning]"))
        assert.ok(notes.some(s=>s.includes(heal?"action healing":"action effect") && s.includes(label) && s.includes(key+" ")),notes.join(" / "))
        assert.equal(notes.filter(s=>s.includes("выбирает "+label)).length,1)
        if(!heal)assert.ok(notes.some(s=>s.includes(label+" targets ally")))
    }
})
