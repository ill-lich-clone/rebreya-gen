import { formulaValue } from "../combat/formula.mjs"
import { adjustDamageForTraits, resistsDamage } from "../combat/damage-traits.mjs"
import { srdRule } from "./rules.mjs"
import { canSee } from "./core.mjs"

function possibleDamage(action,types) {
    const amounts=new Map()
    const add=(type,amount)=>{
        if (types.includes(type)) amounts.set(type,(amounts.get(type)||0)+amount)
    }
    const rule=action.srd?.key && srdRule(action.srd.key)
    if (rule?.dice) {
        add(rule.damage,formulaValue(rule.dice)||action.averageDamage||1)
        if (action.srd.key==="ice-storm") add("cold",14)
        if (action.srd.key==="meteor-swarm") add("fire",70)
    } else {
        for (const part of action.attacks?.length? action.attacks:[action]) {
            if (part.damageParts?.length) {
                for (const p of part.damageParts) if (types.includes(p.type)) add(p.type,formulaValue(p.formula)||1)
            } else add(part.damageType || action.damageType,part.averageDamage || action.averageDamage || 1)
        }
    }
    return amounts
}

export function elementalThreat(ctx,target,type) {
    return ctx.state.combatants.some(enemy=>enemy.team!==target.team && enemy.team!=="neutral" &&
        enemy.engaged!==false && !enemy.dead && enemy.currentHP>0 && canSee(ctx,ctx.actor,enemy) &&
        enemy.actions.some(action=>!action.disabled && possibleDamage(action,[type]).has(type) &&
            ctx.sim.isActionAvailable(action,ctx.state.options,enemy)))
}

export function threatEnergy(ctx,target,types,fallback) {
    if (ctx.state.options.useResistances===false) return fallback
    const possible=types.filter(t=>!resistsDamage(target,t))
    if (!possible.length) return fallback
    if (possible.length===1) return possible[0]
    const threat=new Map()
    for (const enemy of ctx.state.combatants) {
        if (enemy.team===target.team || enemy.team==="neutral" || enemy.engaged===false ||
            enemy.dead || enemy.currentHP<=0 || !canSee(ctx,ctx.actor,enemy)) continue
        // Variants of the same attack (including metamagic) are alternatives.
        const strongest=new Map()
        for (const action of enemy.actions) {
            if (action.disabled || action.type==="reaction") continue
            const outcomes=possibleDamage(action,possible)
            if (!outcomes.size || !ctx.sim.isActionAvailable(action,ctx.state.options,enemy)) continue
            for (const [type,n] of outcomes) strongest.set(type,Math.max(n,strongest.get(type)||0))
        }
        for (const [type,n] of strongest) threat.set(type,(threat.get(type)||0)+n)
    }
    let best=0, choice=possible.includes(fallback)?fallback:possible[0]
    for (const [type,n] of threat) {
        const weight=adjustDamageForTraits(n,type,target)
        if (weight>best) { best=weight; choice=type }
    }
    return choice
}
