import {castField} from "./monster-fields.mjs"
import {castSupport} from "./monster-support.mjs"
import {check} from "./checks.mjs"
import {castGrip} from "./monster-grips.mjs"
import {callPack,dismissPack,makeSpirit} from "./monster-arrivals.mjs"
import {haunt} from "./ghost-possession.mjs"
import {castControl} from "./monster-control.mjs"
import {pulse} from "./monster-pulses.mjs"
import {monsterTransfer} from "./monster-teleport.mjs"
import {swallowTarget} from "./swallow.mjs"
import {changeRadius,consumeLife} from "./monster-concealment.mjs"
import {useBreath} from "./dragon-breath.mjs"
import {castGlare} from "./monster-glare.mjs"
import {frighten} from "./monster-presence.mjs"
import {resize} from "./size-change.mjs"
import {castGaze} from "./monster-fey.mjs"
import {castWhirlwind} from "./djinni-whirlwind.mjs"
import {bodyAction} from "./elemental-actions.mjs"
import {findSpaces} from "./summon-placement.mjs"
import {applyCondition,attach,canSee,detach,effect,endConcealment,has,mod,nearby,save} from "./core.mjs"
import {formulaValue} from "../combat/formula.mjs"

export function castMonsterPower(ctx,target,candidates) {
    const {actor,sim,state,action,key,roller,roundStats}=ctx
    if (action.srd?.key==="ghost-possession") return haunt(ctx,target)
    if (action.srd?.control) return castControl(ctx,target)
    if (action.srd?.support) return castSupport(ctx,candidates)
    if (action.srd?.monsterField) return castField(ctx)
    if (action.srd.gripStrike || action.srd.reel || action.srd.roper || action.srd.poisonGrip || action.srd.spittle) return castGrip(ctx,target,candidates)
    if (action.srd?.pulse) return pulse(ctx)
    if (action.srd?.dragonBreath) return useBreath(ctx,candidates)
    switch (key) {
        case "children-of-the-night": return callPack(ctx)
        case "dismiss-night": return dismissPack(ctx)
        case "create-specter": return makeSpirit(ctx,target)
        case "frightful-presence": return frighten(ctx,candidates)
        case "frightening-gaze": return frighten(ctx,[target])
        case "blinding-gaze":
            if (!save(ctx,target,"con") && applyCondition(ctx,target,"blinded")) attach(ctx,target)
            return
        case "dreadful-glare": return castGlare(ctx,target)
        case "fey-charm":
        case "fey-charm-release":
        case "death-glare": return castGaze(ctx,target)
        case "djinni-whirlwind": return castWhirlwind(ctx)
        case "elemental-whirlwind":
        case "elemental-whelm": return bodyAction(ctx,candidates)
        case "monster-teleport": return monsterTransfer(ctx)
        case "blink-dog-teleport": return blink(ctx)
        case "shimmering-shield":
            attach(ctx,target,{activeEffect:{acBonus:2},expireEnd:true})
            break
        case "monster-web": return castWeb(ctx,target,candidates)
        case "duergar-enlarge": {
            const veil=effect(actor,"invisibility")
            if (veil?.action.srd?.key==="duergar-invisibility") detach(ctx,veil)
            resize(ctx,attach(ctx,actor,{key:"enlarge-reduce",duergar:true,remaining:10}))
            break
        }
        case "swallow": return swallowTarget(ctx,target)
        case "consume-life": return consumeLife(ctx,target)
        case "variable-illumination": return changeRadius(ctx)
        case "monster-invisibility":
        case "duergar-invisibility":
        case "sprite-invisibility":
        case "invisible-passage":
            if (applyCondition(ctx,actor,"invisible")) {
                actor.srdLastVanish=state.round
                const entry=attach(ctx,actor,{key:"invisibility",condition:"invisible",remaining:key==="duergar-invisibility"?600:Infinity})
                if (key==="monster-invisibility") {
                    actor.srdVeil=true
                    entry.onDetach=()=>{delete actor.srdVeil}
                }
            }
            break
        case "ignited-illumination": {
            const previous=effect(actor,key)
            if (previous) detach(ctx,previous)
            else attach(ctx,actor,{anchor:actor,follows:true,
                zone:{kind:"light",position:{...actor.position},radius:10,dimRadius:20,feature:true}})
            break
        }
        case "ink-cloud": {
            // Pick a threat while it is still visible. Ink stays where it was released.
            let foe,nearest=Infinity
            for (const t of state.combatants) {
                if (t.team===actor.team || t.team==="neutral" || !t.engaged || !t.currentHP || !canSee(ctx,actor,t)) continue
                const d=sim.distance(state,actor,t)
                if (d<nearest) {nearest=d;foe=t}
            }
            attach(ctx,actor,{persistentObject:true,
                zone:{kind:"fog",position:{...actor.position},radius:action.srd.radius,feature:true}})
            if (foe) sim.inkRetreat(state,actor,foe,roller,roundStats)
            break
        }
    }
}

function castWeb(ctx,target,candidates) {
    const {sim,state,actor,action,roller,roundStats}=ctx
    const strike={...action,type:"attack"}
    const aim={candidates:()=>candidates}
    if (!sim.resolveAttackDamage(state,actor,target,strike,roller,roundStats,strike,null,aim) ||
        !aim.target || !applyCondition(ctx,aim.target,"restrained")) return
    const webs=state.srdWebs??=new Set()
    const entry=attach(ctx,aim.target,{condition:"restrained",escape:"str",remaining:Infinity,
        webHP:5,expireOnTarget:true,persistentObject:true,onDetach:(_,e)=>webs.delete(e)})
    webs.add(entry)
}

const chance=n=>Math.max(0,Math.min(1,n/20))
const silkDamage=({amount,type})=>["bludgeoning","poison","psychic"].includes(type) ? 0 :
    Math.max(0,amount)*(type==="fire"?2:1)

const tendrilDamage=({type,amount})=>type==="poison" || type==="psychic" ? 0 : Math.max(0,amount)
function breakObject(ctx,entry) {
    if (entry.tendril) {
        const owner=entry.actor
        owner.srdBrokenTendrils=(owner.srdBrokenTendrils??entry.action.srd.spent)+1
    }
    detach(ctx,entry)
}

// The restrained creature does not take hits aimed at its web or tendril.
// Prefer a Strength check when that is likelier to free the victim in one action.
export function cutWeb(ctx,entry) {
    const {actor,sim,state,roller}=ctx
    const own=entry.target===actor
    if (!own && (entry.target.team!==actor.team || entry.target.dead || !entry.target.currentHP ||
        entry.target.engaged===false || entry.target.srdIsolated || !canSee(ctx,actor,entry.target))) return
    const disadvantage=state.options.useAdvantage && (has(actor,"restrained") ||
        has(actor,"poisoned") || has(actor,"blinded") || has(actor,"prone"))
    const ac=entry.tendril ? 20 : 10
    const damage=entry.tendril ? tendrilDamage : silkDamage
    const tear=entry.tendril && !own && nearby(ctx,actor,entry.target,5)
    const dc=entry.tendril ? entry.action.srd.breakDC : entry.action.saveDC
    const modifier=entry.tendril && own ? actor.srd?.escapeBonus ?? mod(actor,"str") : mod(actor,"str")
    let best=own || tear ? chance(21+modifier-dc) : 0
    let blade
    for (const a of actor.actions) {
        if (a.type!=="attack" || a.actionSlot!=="action" || a.components.length || !a.tags.includes("melee") ||
            a.tags.includes("spell") || a.srd?.ammunition || !sim.isActionAvailable(a,state.options,actor) ||
            !own && !nearby(ctx,actor,entry.target,a.reach ?? 5)) continue
        const parts=a.damageParts.length?a.damageParts:[{formula:a.damageFormula,type:a.damageType}]
        let expected=0
        for (const p of parts) expected+=damage({type:p.type,amount:formulaValue(p.formula)})
        const hit=Math.min(.95,Math.max(.05,chance(21-ac+a.attackBonus)))
        const score=(disadvantage?hit*hit:hit)*Math.min(1,expected/entry.webHP)
        if (score>best) {best=score;blade=a}
    }
    if (!blade && tear && best>0) {
        const success=check(ctx,actor,"str",dc,{opponent:entry.actor})>=dc
        actor.actionUses.Escape=(actor.actionUses.Escape??0)+1
        if (success) breakObject(ctx,entry)
        sim.emit(state,"escape",actor,{targetId:entry.target.id,action:entry.action.name,success})
        sim.log(state,actor.name+(success ? " разрывает усик" : " не удаётся разорвать усик"))
        return entry
    }
    if (!blade) return
    sim.consumeAction(actor,blade,{withinAttack:true})
    const strikes=sim.weaponStrikes(actor,blade)
    for (const strike of strikes) {
        if (!sim.canAct(actor) || sim.getWinner(state)) break
        if (entry.removed) {
            const enemy=sim.chooseTargets(state,actor,blade)[0]
            if (!enemy || !sim.canTarget(state,actor,enemy,blade)) break
            sim.resolveAttackDamage(state,actor,enemy,blade,roller,ctx.roundStats,strike)
            continue
        }
        sim.reveal(state,actor)
        endConcealment(ctx,true)
        const d20=roller.d20({disadvantage})
        if (d20!==1 && (d20===20 || d20+(strike.attackBonus ?? blade.attackBonus)>=ac)) {
            const parts=sim.rollDamageParts(roller,strike,blade,{critical:d20===20 && state.options.useCriticalHits})
            for (const p of parts) entry.webHP-=damage(p)
        }
        const success=entry.webHP<=0
        if (success) breakObject(ctx,entry)
        sim.emit(state,"escape",actor,{targetId:entry.target.id,action:blade.name,success})
        sim.log(state,actor.name+" — атака по "+(entry.tendril?"усику":"паутине")+", осталось хитов "+Math.max(0,entry.webHP))
    }
    return entry
}

export function freeWebbedAlly(ctx) {
    for (const entry of ctx.state.srdWebs) {
        if (entry.target===ctx.actor || entry.removed) continue
        if (cutWeb(ctx,entry)) return true
    }
    return false
}

// A blink dog chooses the enemy before moving and makes at most one bite.
// The optional bite is part of Teleport, including its normal hit and miss rules.
export function planBlink(ctx) {
    const {state,sim,actor,action}=ctx
    const bite=actor.actions.find(a=>a.sourceId===action.srd.biteId && a.type==="attack" && a.actionSlot==="action")
    if (!actor.position || !bite || !sim.isActionAvailable(bite,state.options,actor)) return
    let enemy,range=Infinity
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || !t.position || !t.engaged || !t.currentHP ||
            t.dead || t.hidden || !canSee(ctx,actor,t)) continue
        const d=sim.distance(state,actor,t)
        if (d<range) {range=d;enemy=t}
    }
    if (!enemy) return
    const before=sim.canTarget(state,actor,enemy,bite)
    if (before && actor.currentHP>actor.maxHP/3) return
    const shapes={...actor.size,depth:actor.depth}
    const a=actor.position,b=enemy.position
    // Only the landing site needs to be visible, not a walkable path.
    const points=before ? [
        {x:a.x+8*Math.sign(a.x-b.x),y:a.y+8*Math.sign(a.y-b.y)},
        {x:a.x,y:a.y+8},{x:a.x,y:a.y-8},{x:a.x+8,y:a.y},{x:a.x-8,y:a.y}
    ] : [b]
    for (const point of points) {
        const p=findSpaces(ctx,{position:{...a,...point}},shapes,null,null,{sightOnly:true})?.(1)[0]
        if (!p) continue
        const landing={position:p,size:actor.size}
        const left=sim.distance(state,landing,enemy)
        if (before ? left<=5 : left>=range || (left>5 && range<=action.range+5)) continue
        return {enemy,bite,before,position:p}
    }
}
function blink(ctx) {
    const {actor,sim,state,roller,roundStats}=ctx
    const {enemy,bite,before,position}=ctx.blinkPlan
    const attack=()=>{
        if (!sim.canAct(actor) || !enemy.currentHP || !sim.canTarget(state,actor,enemy,bite)) return
        sim.consumeAction(actor,bite,{withinAttack:true})
        sim.resolveAttackDamage(state,actor,enemy,bite,roller,roundStats)
    }
    if (before) attack()
    if (!sim.canAct(actor) || state.world && !state.world.canPlace(actor,position,state.combatants) ||
        !ctx.event(ctx,"teleport",{position})) return
    actor.position=position
    sim.moved(state,actor,roller,roundStats,0)
    if (!before) attack()
}

export function duergarScore(ctx,vanish,score) {
    const {actor,state,sim}=ctx
    const remaining=state.options.maxRounds-state.round
    if (remaining<1 || has(actor,"invisible") || actor.invisible) return 0
    const hurt=actor.currentHP*3<=actor.maxHP
    if (!vanish && (hurt || !actor.actions.some(a=>a.srd?.duergarDie && sim.isActionAvailable(a,state.options,actor)))) return 0
    const approach=actor.speed+5
    let worth=false
    for(const foe of state.combatants) {
        if (!foe.engaged || foe.dead || foe.currentHP<=0 || foe.team===actor.team || foe.team==="neutral" ||
            !canSee(ctx,actor,foe) || state.world?.lineOfEffect(actor,foe)===false) continue
        const distance=sim.distance(state,actor,foe)
        if (foe.currentHP+foe.tempHP<=7 && distance<=Math.max(30,approach)) return 0
        if (vanish) {
            if (distance<=approach) return 0
            // A wounded duergar can cross open space unseen. Avoid a wasted
            // action against senses that already pierce its invisibility.
            if (hurt && distance<=approach+actor.speed && canSee(ctx,foe,actor) &&
                !canSee(ctx,foe,{...actor,invisible:true})) worth=true
        } else if (distance<=approach+actor.speed && remaining>=2 && foe.currentHP>=13) worth=true
    }
    return worth ? score : 0
}
