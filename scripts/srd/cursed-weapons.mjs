import {releaseCurse} from "../origins/curses.mjs"
import {canHear,canSee,isWeapon,kind} from "./core.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"
import {kill,magicSave} from "./instant-death.mjs"
import {immuneToDamage} from "../combat/damage-traits.mjs"

export function vorpalFate(t) {
    const type=kind(t)
    if (t.legendaryActionsMax>0 || immuneToDamage(t,"slashing",true) ||
        type==="ooze" || t.srd?.elementalKind || t.summonProfile?.startsWith("object-") ||
        t.srd?.monster?.swarm) return "damage"
    if (type==="humanoid" && !(t.size?.width>1 || t.size?.height>1)) return "death"
    return "manual"
}

export function vorpalHit(ctx,target,outcome) {
    if (target.dead) return
    if (outcome==="death") kill(ctx,target)
    else if (outcome==="manual") ctx.sim.log(ctx.state,ctx.action.name+" — "+target.name+
        " — необходимость головы не установлена, мгновенная смерть пропущена")
}

function appliedAxeHP(document,item,hp) {
    const raw=document._source?.system?.attributes?.hp?.max
    if (!(raw>0 && hp>0)) return false
    let delta=Number(document.system.attributes.hp.max)-raw
    const effects=document.appliedEffects ?? document.effects ?? []
    for (const e of effects.contents ?? (effects.values ? effects.values() : Object.values(effects))) {
        if (e.disabled || e.isSuppressed || e.parent===item || item.uuid && e.origin===item.uuid) continue
        for (const c of e.changes ?? e.system?.changes ?? []) {
            if (c.key==="system.attributes.hp.max" && c.mode===2 && Number.isFinite(Number(c.value))) delta-=Number(c.value)
        }
    }
    // The prepared maximum can also contain further bonuses with no
    // attribution on a copied Actor. Never stack the same transfer twice.
    return delta>=hp
}

export function equipEdge(actor,document,item,weapon) {
    if (!weapon.active) return
    if (weapon.key==="vorpal-sword") {
        actor.srd.coverage?.push({name:item.name,available:true,status:"partial",
            reason:"При неизвестной анатомии или спорном размере решение об отсечении головы оставлено мастеру."})
        return
    }
    if (actor.srd.berserkerAxe) return
    const hp=actor.level || Object.values(actor.srd.classes ?? {}).reduce((sum,n)=>sum+n,0)
    const prepared=appliedAxeHP(document,item,hp)
    const base=actor.baseMaxHP
    if (!prepared && hp) {
        actor.baseMaxHP+=hp
        const exhausted=actor.conditions.some(c=>c.id==="exhaustion" && c.level>=4)
        const delta=actor.hpAdjustment || 0
        actor.maxHP+=exhausted ? Math.floor((base+hp-delta)/2)-Math.floor((base-delta)/2) : hp
    }
    actor.srd.berserkerAxe={id:item.id ?? item._id,name:item.name,dc:weapon.dc,hp}
}

export function unbindAxe(ctx,t) {
    const axe=t.srd?.berserkerAxe
    if (!axe) return
    delete t.srd.berserkerAxe
    delete t.srdBerserk
    t.baseMaxHP=Math.max(1,t.baseMaxHP-axe.hp)
    if(t.srd.curseEater)releaseCurse(ctx,t)
    ctx.sim.refreshMaximumHP(t)
}

export function axeDamage(ctx,t) {
    const {state,actor:source}=ctx
    const axe=t.srd.berserkerAxe
    if (t.srd.curseEater?.tier===8 || !axe.dc || t.srdBerserk || ctx.environmental || source===t || source.team===t.team ||
        source.team==="neutral" || t.srdDropped?.has(axe.id) || antimagicAt(state,t)) return
    const action={name:axe.name,type:"save",tags:["magicItem"],srd:{key:"berserker-axe",magical:true}}
    if (!magicSave({...ctx,actor:t,action},t,"wis",axe.dc)) t.srdBerserk=true
}

function sensed(ctx,t,range) {
    const {actor,sim,state}=ctx
    return t!==actor && !t.dead && t.currentHP>0 && !t.srdIsolated && !t.srdBanished && !t.srdSuppressed &&
        t.position && sim.distance(state,actor,t)<=range && (canSee(ctx,actor,t) || !actor.srd?.monster?.berserk &&
            !t.sneaking && canHear(ctx,actor,t,range))
}

export function checkFrenzy(ctx) {
    const {actor,sim,state,roller}=ctx
    if (actor.srd?.monster?.berserk) {
        if (actor.currentHP>=actor.maxHP) delete actor.srdBerserk
        if (!actor.srdBerserk && actor.currentHP>0 && actor.currentHP<=60 && roller.die(6)===6) {
            actor.srdBerserk=true
            sim.log(state,actor.name+" впадает в неистовство")
        }
        return
    }
    if (!ctx.actor.srd?.berserkerAxe || !ctx.state.combatants.some(t=>sensed(ctx,t,60))) delete ctx.actor.srdBerserk
}

export function axeMode(ctx,action,mode) {
    const {actor,state}=ctx
    const axe=actor.srd.berserkerAxe
    if (actor.srd.curseEater?.tier===8 || !state.options.useAdvantage || action.sourceId===axe.id || !isWeapon(action) ||
        action.tags?.includes("unarmed") || antimagicAt(state,actor)) return
    const enemy=actor.team==="party"?"enemy":"party"
    if (!(ctx.axeEnemy ??= state.combatants.some(t=>t.team===enemy && sensed(ctx,t,60)))) return
    mode.disadvantage=true
    mode.reasons.push(axe.name)
}

export function nearest(ctx) {
    const {sim,state,actor,roller}=ctx
    let distance=Infinity
    const choices=[]
    for (const t of state.combatants) {
        if (!sensed(ctx,t,distance)) continue
        const d=sim.distance(state,actor,t)
        if (d<distance) {
            distance=d
            choices.length=0
        }
        choices.push(t)
    }
    return choices.length>1 ? choices[roller.die(choices.length)-1] : choices[0]
}

export function frenzyTurn(ctx) {
    const {sim,state,actor,roller,roundStats}=ctx
    const slam=actor.srd.monster?.berserk
    const axe=actor.srd.berserkerAxe
    if (!slam && (!axe || antimagicAt(state,actor))) return false
    const available=a=>a.type==="attack" && a.actionSlot==="action" && a.tags.includes("melee") &&
        sim.isActionAvailable(a,state.options,actor)
    const weapon=actor.actions.find(a=>a.sourceId===(slam || axe.id) && available(a))
    if (!weapon) return true
    const action=slam && actor.actions.find(a=>a.components.length===2 &&
        a.components.every(c=>c.sourceId===slam) && available(a)) || weapon
    return forcedStrikes(ctx,weapon,action,slam ? "Неистовство" : axe.name)
}

export function forcedStrikes(ctx,weapon,action,label,target){
    const {sim,state,actor,roller,roundStats}=ctx
    const gruumsh=!!target
    let spent=false
    const aim={candidates:()=>[]}
    for (const part of action.components.length ? action.components : sim.weaponStrikes(actor,action)) {
        if (!sim.canAct(actor) || !(gruumsh?actor.gruumsh?.curse===1:actor.srdBerserk)) break
        if (!target || target.currentHP<=0 || target.dead) target=nearest(ctx)
        if (!target) break
        sim.involveTarget(state,actor,target,label)
        const range=part.tags?.includes("ranged") ? part.range || action.range : part.reach || action.reach || 5
        if (sim.distance(state,actor,target)>range || !sim.canTarget(state,actor,target,action)) {
            if (state.world) sim.prepareMovementForAction(state,actor,action,roller,roundStats,null,target,true)
            else sim.moveTowardTargetRange(state,actor,target,range,roller,roundStats,action)
        }
        if (!sim.canAct(actor) || !sim.canTarget(state,actor,target,action)) break
        if (!spent) {
            sim.consumeAction(actor,action)
            sim.emit(state,"action",actor,{actionId:action.id,name:action.name,targetId:target.id})
            spent=true
        }
        sim.resolveAttackDamage(state,actor,target,weapon,roller,roundStats,part,null,aim)
        if (actor.srdSlowed) break
    }
    return true
}
