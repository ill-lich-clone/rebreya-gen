import {changeAfterAttack} from "./combat-alter-self.mjs"
import assert from "node:assert/strict"
import { attach, effect, has } from "../scripts/srd/core.mjs"
import { resolveSrdAction, srdEvent, srdTargets } from "../scripts/srd/effects.mjs"
import { srdRule } from "../scripts/srd/rules.mjs"

const shapes=new Set(["wild-shape","archdruid","beast-spells","sculptor-of-flesh"])
const invocation=new Set(["ascendant-step","bewitching-whispers","chains-of-carceri","dreadful-word","master-of-myriad-forms",
    "minions-of-chaos","mire-the-mind","misty-visions","otherworldly-leap","sculptor-of-flesh","sign-of-ill-omen","thief-of-five-fates"])
const atWill=new Set(["ascendant-step","chains-of-carceri","master-of-myriad-forms","misty-visions","otherworldly-leap"])
const slots=actor=>Object.values(actor.spellSlots).reduce((sum,s)=>sum+s.value,0)
const metamagic={
    "careful-spell":["fireball",1], "distant-spell":["fire-bolt",1], "heightened-spell":["hold-monster",3],
    "quickened-spell":["ray-of-frost",2], "empowered-spell":["ray-of-frost",1],
    "subtle-spell":["ray-of-frost",1], "twinned-spell":["ray-of-frost",1], "extended-spell":["hold-monster",1]
}

function execute(ctx,action,expectedCost) {
    const {actor,sim,state,row}=ctx
    assert.ok(action?.executable,"Нет исполнимого действия источника")
    const input={...ctx,key:action.srd.key,action}
    row.slot=action.actionSlot
    const before=slots(actor)
    const prices=action.costs.map(c=>[c.key,actor.pools[c.key],c.cost])
    assert.ok(srdTargets(input).length,"Нет подходящей цели")
    for (const [id] of prices) {
        const empty={...actor,pools:{...actor.pools,[id]:0}}
        assert.ok(!sim.isActionAvailable(action,state.options,empty),"Доступно без ресурса")
    }
    if (action.consumesSpellSlot) {
        assert.ok(!sim.isActionAvailable(action,state.options,{...actor,spellSlots:{}}),"Доступно без ячейки")
    }
    for (let n=0;n<(action.srd.castTurns || 1);n++) {
        if (n) {
            state.round++
            actor.actionSlotsRemaining=1
            actor.turnSpellCast={}
        }
        assert.ok(resolveSrdAction(input),"Не удалось активировать")
    }
    if (action.actionSlot==="bonus") assert.ok(actor.bonusSpent,"Не потрачено бонусное действие")
    if (action.actionSlot==="action") assert.equal(actor.actionSlotsRemaining,0,"Не потрачено действие")
    row.spentSlots=before-slots(actor)
    assert.equal(row.spentSlots,Number(action.consumesSpellSlot),"Неверное число ячеек")
    row.spent=prices.map(([id,was])=>was-actor.pools[id])
    for (const [i,[,,price]] of prices.entries()) assert.equal(row.spent[i],expectedCost ?? price,"Цена активации")
    if (expectedCost) assert.equal(prices.length,1,"Нет источника ресурса")
}

function modifySpell(ctx) {
    const {actor,target,other,ally,sim,key,roller}=ctx
    const [spell,cost]=metamagic[key]
    const action=actor.actions.find(a=>a.srd?.key===spell && a.srd?.metamagic===key)
    assert.ok(action,"Не создан вариант метамагии "+spell)
    let mode
    roller.d20=m=>{mode=m;return 5}
    // Keep the other, independently available Empowered Spell from taking
    // an extra point on a low damage roll during a different control case.
    roller.die=sides=>Math.ceil(sides*.65)
    if (key==="careful-spell") sim.chooseTargets=()=>[target,ally]
    if (key==="subtle-spell") actor.srdSilenced=true
    if (key==="distant-spell") {
        target.position.x=35
        other.engaged=false
        const normal=actor.actions.find(a=>a.srd?.key===spell && !a.srd.metamagic)
        assert.ok(!srdTargets({...ctx,action:normal}).length)
    }
    let dice=0
    if (key==="empowered-spell") roller.die=sides=>sides===8 ? (++dice<=4?1:7) : 15
    execute(ctx,action,cost)
    if (key==="careful-spell") {
        const damage=target.maxHP-target.currentHP
        assert.ok(damage>0)
        assert.equal(ally.maxHP-ally.currentHP,Math.floor(damage/2))
    } else if (spell==="hold-monster") {
        assert.ok(has(target,"paralyzed"))
        if (key==="heightened-spell") assert.ok(mode.disadvantage)
        else assert.equal(effect(target,spell).remaining,20)
    } else {
        assert.ok(target.currentHP<target.maxHP)
        if (key==="twinned-spell") assert.ok(other.currentHP<other.maxHP)
        if (key==="quickened-spell") assert.ok(actor.bonusSpent && actor.actionSlotsRemaining===1)
        if (key==="empowered-spell") {
            assert.equal(dice,8)
            assert.equal(target.maxHP-target.currentHP,28)
        }
        if (key==="subtle-spell") assert.ok(!action.srd.vocal && !action.srd.somatic)
    }
    return "casting"
}

function invoke(ctx,action) {
    const {key,actor,target,ally,state}=ctx
    const mapped=action.srd.key
    const free=atWill.has(key)
    assert.equal(action.consumesSpellSlot,!free)
    const pact=actor.spellSlots[5].pact.value
    prepareInvocation(ctx)
    execute(ctx,action,free?undefined:1)
    assert.equal(pact-actor.spellSlots[5].pact.value,Number(!free),"Цена в ячейках Договора")
    if (key==="minions-of-chaos") {
        assert.ok(state.combatants.some(c=>c.summonedById===actor.id && c.currentHP>0))
        return "summon"
    }
    if (key==="chains-of-carceri") {
        assert.ok(has(target,"paralyzed"))
        assert.ok(!srdTargets({...ctx,action}).includes(target))
    } else if (key==="sculptor-of-flesh") assert.ok(effect(ally,mapped)?.form)
    else if (key==="master-of-myriad-forms") assert.ok(changeAfterAttack(ctx,action))
    else if (key==="misty-visions") assert.ok(state.srdZones?.some(e=>e.zone.kind==="illusion"))
    else if (["ascendant-step","otherworldly-leap"].includes(key)) assert.ok(effect(actor,mapped))
    else assert.ok(effect(target,mapped),"Отсутствует эффект "+mapped)
    return "effect"
}

function prepareInvocation(ctx) {
    const {key,target,ally}=ctx
    if (key==="chains-of-carceri") target.srd.kind="fiend"
    if (["ascendant-step","otherworldly-leap","misty-visions","minions-of-chaos"].includes(key)) ctx.scene()
    if (key==="sculptor-of-flesh") ally.currentHP=2
}

function prerequisites(ctx,turn=false) {
    const {key,actor,target,ally,state,other}=ctx
    if (key==="one-with-shadows") ctx.scene(false)
    if (key==="divine-sense" || key==="channel-divinity-turn-the-unholy") target.srd.kind="fiend"
    if (key==="channel-divinity-turn-undead") {target.srd.kind="undead";target.cr=7}
    if (key==="restoring-touch") attach({...ctx,actor:target,action:{id:"curse",tags:["spell"],spellLevel:3}},ally,{key:"bestow-curse"})
    if (key==="self-restoration") actor.conditions.push({id:"frightened"})
    if (key==="pact-of-the-chain") ally.srd.summonOrigin=actor.srd.familiarOrigins[0]
    if (key==="quivering-palm") attach({...ctx,action:actor.actions.find(a=>a.tags.includes("unarmed"))},target,{key:"palm-mark"})
    if (key==="armor-of-shadows") {actor.srd.armored=false;actor.AC=10+actor.abilityMods.dex}
    if (key==="grappler") target.srd.escapeBonus=0
    if (key==="frenzy") {
        actor.activeEffects.push({kind:"rage"})
        ctx.sim.enterRage(state,actor)
        state.srdTurn++
    }
    if (!turn && srdRule(key).family==="strike") {
        const attack=actor.actions.find(a=>a.type==="attack" && a.actionSlot==="action")
        srdEvent(ctx,"attackMode",{target,action:attack,attackPart:attack.attacks[0],mode:{}})
        if (["flurry-of-blows","martial-arts"].includes(key)) actor.pools[actor.srd.poolKeys["monks-focus"]]=Number(key==="flurry-of-blows")
        if (key==="volley") other.position.x=5
    }
    if (srdRule(key).family==="heal") {
        if (["channel-divinity-preserve-life","lay-on-hands"].includes(key)) ally.currentHP=1
        else actor.currentHP=1
    }
}

// Keep the actual class, spell and item actions. Only change the state the
// combatant encounters, never the actions' score, availability or target list.
export function prepareFeatureTurn(ctx) {
    const {key,actor,target,ally,other}=ctx
    if (invocation.has(key)) prepareInvocation(ctx)
    else prerequisites(ctx,true)
    if (["lay-on-hands","channel-divinity-preserve-life"].includes(key)) {
        ally.currentHP=0
        ally.lifeState="unstable"
        if (key==="channel-divinity-preserve-life") actor.currentHP=Math.floor(actor.maxHP/4)
    }
    if (["patient-defense","superior-defense","wild-shape","fiendish-vigor"].includes(key))
        actor.currentHP=Math.max(1,Math.floor(actor.maxHP/5))
    if (key==="martial-arts") actor.pools[actor.srd.poolKeys["monks-focus"]]=0
    if (key==="channel-divinity-turn-undead" || key==="channel-divinity-turn-the-unholy") {
        other.srd.kind=target.srd.kind
        other.cr=target.cr
    }
    if (key==="countercharm") ally.conditions.push({id:"frightened",endSave:{ability:"wis",dc:16}})
    if (["draconic-presence","bewitching-whispers","dreadful-word","mire-the-mind","thief-of-five-fates"].includes(key)) {
        target.position.x=10
        other.position.x=11
    }
    if (key==="volley") other.position.x=5
    if (key==="divine-sense") target.conditions.push({id:"invisible"})
    if (!ctx.state.world) ctx.scene?.()
}

export function tryActive(ctx) {
    const {actor,key,doc,target,ally,other,state}=ctx
    if (key==="pact-of-the-blade" && actor.srd.pactWeapon) return // The prepared item is checked in tryPassive.
    if (metamagic[key]) return modifySpell(ctx)
    const family=srdRule(key).family
    if (!family && !invocation.has(key) && !shapes.has(key)) return
    const action=actor.actions.find(a=>a.sourceId===doc.id && a.srd?.origin===key) ??
        (shapes.has(key) && actor.actions.find(a=>a.srd?.key==="wild-shape"))
    if (invocation.has(key)) return invoke(ctx,action)
    prerequisites(ctx)
    const price=key==="lay-on-hands" ? ally.maxHP-ally.currentHP :
        ({"channel-divinity-preserve-life":1,"flurry-of-blows":1,"patient-defense":1,"superior-defense":4,
            "bardic-inspiration":1,"draconic-presence":5,"second-wind":1,"wholeness-of-body":1,
            "divine-sense":1,"holy-nimbus":1,"restoring-touch":1})[key] ?? (key.startsWith("channel-divinity-")?1:undefined)
    if (key==="dragon-wings") assert.equal(actor.movement.fly,0)
    execute(ctx,action,price)
    if (key==="dragon-wings") {
        assert.equal(action.actionSlot,"bonus")
        assert.ok(actor.bonusSpent && actor.movement.fly===actor.speed && actor.movement.fly>0)
        assert.ok(actor.actions.some(a=>a.srd?.key==="fold-wings"))
        return "effect"
    }
    if (key==="pact-of-the-blade") {
        assert.ok(actor.actions.some(a=>a.sourceId===actor.srd.createdPact && a.tags.includes("pact-weapon")))
        return "weapon"
    }
    if (family==="strike" || key==="pact-of-the-chain" || key==="quivering-palm") {
        assert.ok(target.currentHP<target.maxHP)
        if (key==="pact-of-the-chain") assert.ok(!ally.reactionAvailable)
        if (key==="quivering-palm") assert.ok(target.dead && !effect(target,"palm-mark"))
        if (key==="volley" || key==="whirlwind-attack") assert.ok(other.currentHP<other.maxHP)
        return "damage"
    }
    if (family==="heal") {
        if (key==="lay-on-hands") assert.equal(ally.currentHP,ally.maxHP)
        else if (key==="channel-divinity-preserve-life") assert.equal(ally.currentHP,ally.maxHP/2)
        else assert.ok(actor.currentHP>1)
        return "healing"
    }
    if (shapes.has(key)) {
        assert.ok(effect(actor,"wild-shape")?.form && actor.srd.kind==="beast")
        if (key==="archdruid") assert.equal(action.costs.length,0)
        if (key==="beast-spells") assert.ok(actor.actions.some(a=>a.tags.includes("spell") && !a.srd?.material))
        return "effect"
    }
    if (key==="divine-sense") {
        assert.ok(state.events?.some(e=>e.type==="detect" && e.targetId===target.id))
        return "detection"
    }
    if (key==="restoring-touch") assert.ok(!effect(ally,"bestow-curse"))
    else if (key==="self-restoration") assert.ok(!has(actor,"frightened"))
    else if (key==="grappler") assert.ok(has(target,"grappled"))
    else if (key==="fiendish-vigor") assert.ok(actor.tempHP>0)
    else if (key==="one-with-shadows" || key==="superior-defense") assert.ok(has(actor,"invisible"))
    else if (key==="bardic-inspiration") assert.equal(effect(ally,key)?.actor,actor)
    else if (key==="draconic-presence") {
        assert.ok(actor.concentration && !has(target,"frightened"))
        ctx.event({...ctx,actor:target},"start")
        assert.ok(has(target,"frightened"))
    }
    else if (family==="condition") assert.ok(effect(target,key),"Не действует на цель")
    else assert.ok(effect(actor,key),"Нет эффекта на носителе")
    return family==="condition"?"condition":"effect"
}
