import {jointDice} from "../origins/cooperation.mjs"
import {empowerPool} from "../origins/sorcery.mjs"
import {elementFloor,damageRules} from "../origins/damage.mjs"
import { reduceSpellRoll } from "./checks.mjs"
import { formulaValue } from "../combat/formula.mjs"
import { resistsDamage } from "../combat/damage-traits.mjs"
import { attach,effect,kind,knows,mod,usePool } from "./core.mjs"
import { elementalThreat } from "./energy.mjs"

const extraDamage = new Set(["heat-metal","fire-shield","faithful-hound","prismatic-spray","prismatic-wall","storm-of-vengeance","delayed-blast-fireball",
    "wall-of-ice","wind-wall","control-water","phantasmal-killer","weird","hellish-rebuke","black-tentacles","teleport"])
export function rollsDamage(rule,key) {
    return extraDamage.has(key) || ["attack","save","zone","missiles"].includes(rule.family) && /\d+d\d+/i.test(rule.dice)
}

function canMaximize(ctx) {
    if (ctx.slot<1 || ctx.slot>5 || !ctx.action.spellLevel || !knows(ctx.actor,"overchannel")) return false
    return rollsDamage(ctx.rule,ctx.key)
}

function overchannel(ctx,targets) {
    const {actor,slot}=ctx
    if (!canMaximize(ctx)) return false
    if (ctx.key==="blight" && targets.every(t=>kind(t)==="plant")) return false
    const pool=actor.srd.poolKeys.overchannel
    const prior=actor.srdOverchannel ?? (actor.pools[pool]>0 ? 0 : 1)
    if (prior) {
        const dice=(Number(prior)+1)*slot
        const risk=dice*6.5
        // Reserve enough HP to survive an average backlash and a further hit.
        if (actor.currentHP+actor.tempHP<=risk+actor.maxHP/5 ||
            !targets.some(t=>t.team!==actor.team && t.team!=="neutral" && !t.dead && t.currentHP>slot*4 &&
                !(ctx.key==="blight" && kind(t)==="plant") && !t.immunities?.includes(ctx.rule.damage))) return false
        ctx.backlash=dice
    } else if (!usePool(actor,pool)) return false
    actor.srdOverchannel=Number(prior)+1
    return true
}

export function prepareDamage(ctx,targets) {
    const {actor,action}=ctx
    if (action.srd.follow) {
        ctx.castDamage=effect(actor,ctx.key)?.castDamage
        return
    }
    if (!action.tags.includes("spell")) return
    const wizard=action.srd.wizardSpell && !action.srd.device && !action.tags.includes("magicItem")
    const empower=(action.srd.metamagic || action.actionSlot==="reaction") && knows(actor,"empowered-spell") && actor.srd.poolKeys["font-of-magic"]
    const evocation=wizard && knows(actor,"empowered-evocation") && action.srd.school==="evo"
    const affinity=knows(actor,"elemental-affinity") && actor.srd.element
    const maximum=wizard && overchannel(ctx,targets)
    if (maximum || evocation || affinity || empower) ctx.castDamage={maximum,evocation,affinity,empower}
}

export function finishDamage(ctx) {
    if (!ctx.backlash) return
    const {sim,state,actor,roller,roundStats}=ctx
    // The backlash ignores immunity and resistance; ordinary HP loss, wards
    // and concentration saves still use the common damage path.
    const amount=roller.roll(ctx.backlash+"d12")
    sim.applyDamage(state,actor,actor,{id:"overchannel",name:"Перегрузка",damageType:"necrotic"},
        amount,roundStats,{adjusted:true,roller})
}

function resistElement(ctx,type) {
    if (ctx.state.options.useResistances===false) return
    const {actor}=ctx
    const pool=actor.srd.poolKeys["font-of-magic"]
    if (!(actor.pools[pool]>0) || resistsDamage(actor,type) || !elementalThreat(ctx,actor,type)) return
    if (!usePool(actor,pool)) return
    const action={id:"elemental-affinity",name:"Родство со стихией",tags:["feature"],srd:{key:"elemental-affinity"}}
    attach({...ctx,action,concentrationId:null,castDamage:null},actor,{remaining:600,activeEffect:{resistances:[type]}})
}

// Damage choices belong to a single casting. The same object is used by
// further rays and by effects left on the scene. Nothing is written to the
// reusable CombatActionModel.
export function rollSpellDamage(ctx,parts,critical=false) {
    const {roller,actor,castDamage:cast}=ctx
    if (!cast) return damageRules(actor,parts.map(p=>({...p,amount:roller.roll(p.formula,{critical,minimum:elementFloor(actor,p.type)})})),true)
    const low=[]
    const rolled=parts.map((p,i)=>{
        let amount
        if (cast.maximum) amount=formulaValue(p.formula,{critical,die:sides=>sides})
        else if (!cast.empower) amount=roller.roll(p.formula,{critical,minimum:elementFloor(actor,p.type)})
        else amount=formulaValue(p.formula,{critical,die:sides=>{
            const value=Math.max(elementFloor(actor,p.type),roller.die(sides))
            const gain=(sides+1)/2-value
            if (gain>0) low.push({i,sides,value,gain})
            return value
        }})
        return {...p,amount}
    })
    if (low.length && usePool(actor,empowerPool(actor,cast.empower))) {
        cast.empower=null
        low.sort((a,b)=>b.gain-a.gain)
        for (const {i,sides,value} of low.slice(0,Math.max(1,mod(actor,"cha")))) rolled[i].amount+=Math.max(elementFloor(actor,rolled[i].type),roller.die(sides))-value
    }
    if (cast.evocation && rolled.length) {
        rolled[0].amount+=Math.max(0,mod(actor,"int"))
        cast.evocation=false
    }
    if (cast.affinity) {
        const part=rolled.find(p=>p.type===cast.affinity)
        if (part) {
            part.amount+=Math.max(0,mod(actor,"cha"))
            resistElement(ctx,cast.affinity)
            cast.affinity=null
        }
    }
    return damageRules(actor,rolled,true)
}

export function spellAmount(ctx,formula,type,targets) {
    const amount=ctx.castDamage ? rollSpellDamage(ctx,[{formula,type}])[0].amount : ctx.roller.roll(formula,{minimum:elementFloor(ctx.actor,type)})
    return reduceSpellRoll(ctx,targets,formula,type,amount)
}

export function dice(ctx, expression = ctx.rule.dice) {
    const { key, actor, action, up } = ctx
    const cantrip = !action.spellLevel && (action.tags.includes("spell") || key==="produce-flame")
    const increase = cantrip ? [5, 11, 17].filter(l => actor.level >= l).length : up
    const step = ctx.rule?.scale ?? ({ "circle-of-death": 2, disintegrate: 3, "color-spray": 2, sleep: 2, "arcane-hand":2 })[key] ?? 1
    const halve = ["flame-blade", "spiritual-weapon"].includes(key)
    const fixed = ["eldritch-blast", "scorching-ray", "magic-missile", "chain-lightning", "guardian-of-faith", "arcane-sword",
        "harm","finger-of-death","sunbeam","sunburst","regenerate","revivify","fire-storm","befuddlement","blade-barrier",
        "black-tentacles","spike-growth","incendiary-cloud"]
    const extra=key==="call-lightning" && ctx.storm ? 1 : 0
    const n = fixed.includes(key) ? 0 : (halve ? Math.floor(increase / 2) : increase) * step + extra
    const formula=expression.replace("MOD", String(action.srd?.castMod ?? actor.srd.mod)).replace("LEVEL", String(actor.level || 1))
        .replace(/^(\d+)d/, (_, count) => (Number(count) + n) + "d")
    return ctx.rule?.damage?jointDice(action,formula):formula
}

export function hitCount({key,actor,up=0}) {
    if (key==="eldritch-blast") return 1+[5,11,17].filter(level=>actor.level>=level).length
    return key==="magic-missile" || key==="scorching-ray" ? 3+up : 1
}

export function isRangedSpellAttack({rule,key}) {
    return !(rule.range<=5 || key==="spiritual-weapon" || key==="arcane-hand" || key==="arcane-sword")
}

export function strikeFormula(ctx) {
    const bonus=ctx.key==="eldritch-blast" && knows(ctx.actor,"agonizing-blast") ? mod(ctx.actor,"cha") : 0
    return dice(ctx)+(bonus>0 ? "+"+bonus : bonus || "")
}

export function saveParts(ctx) {
    const parts=[{type:ctx.rule.damage,formula:dice(ctx),magical:ctx.action.tags.includes("spell") || !!ctx.action.srd?.spellEffect}]
    if (ctx.key==="ice-storm") parts.push({type:"cold",formula:jointDice(ctx.action,"4d6")})
    if (ctx.key==="flame-strike") parts.push({type:"radiant",formula:jointDice(ctx.action,"4d6")})
    if (ctx.key==="meteor-swarm") parts.push({type:"fire",formula:jointDice(ctx.action,"20d6")})
    return parts
}
