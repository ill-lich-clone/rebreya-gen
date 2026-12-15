import {liftHex} from "../origins/hex.mjs"
import {unbindAxe} from "./cursed-weapons.mjs"
import {rangedArmor} from "./reaction-items.mjs"
import {coverBetween} from "../scene/interposition.mjs"
import {attackCover, spellAim} from "./aim-items.mjs"
import {castPlants} from "./plants.mjs"
import {dismissInsect} from "./giant-insect.mjs"
import {wildBody} from "./forms.mjs"
import {guard,linkedHound} from "./faithful-hound.mjs"
import {createBerries} from "./goodberry.mjs"
import {castImage} from "./illusions.mjs"
import {castPrism,prism} from "./prismatic.mjs"
import { getArmorClass } from "./armor.mjs"
import { dismissPhase } from "./ethereal.mjs"
import { adjust } from "./levitation.mjs"
import { wings } from "./flight.mjs"
import { applyCondition, attach, damage, detach, effect, kind, mod, nearby, save } from "./core.mjs"
import { directControl } from "./domination.mjs"
import { moveObject, telekinesis } from "./telekinesis.mjs"
import { igniteSphere } from "./fire.mjs"
import { heatMetal } from "./objects.mjs"
import { leavePlane,travelPlane } from "./planes.mjs"
import { saveMultiplier,prepareSaves } from "./save-choice.mjs"
import { spellAmount } from "./spell-damage.mjs"
import { createContainer, familiarAttack, possess } from "./possession.mjs"

function creatures(ctx, center, radius) {
    return ctx.state.combatants.filter(t => !t.dead && t.position && nearby(ctx, center, t, radius))
}

function burst(ctx, center, radius, ability, dice, type, select = () => true) {
    if (type==="fire") igniteSphere(ctx,center.position,radius)
    const targets=creatures(ctx,center,radius).filter(select)
    const amount=spellAmount(ctx,dice,type,targets)
    for (const t of targets) {
        const success = save(ctx, t, ability,undefined,{half:true})
        damage(ctx,t,amount,type,saveMultiplier(ctx,t,success,ability))
    }
}

function held(entry, ctx, key) {
    return { ...ctx,key,actor:entry.actor,action:entry.action,slot:entry.level,concentrationId:entry.concentrationId,
        castSaves:entry.castSaves,castDamage:entry.castDamage }
}

function storm(ctx, center) {
    const first=creatures(ctx,center,360)
    const round = (entry,stage,current) => {
        const next=held(entry,current,"storm-of-vengeance")
        const affected=stage===1 ? first : creatures(next,center,360)
        if (stage === 1) {
            const amount=spellAmount(next,"2d6","thunder",affected)
            for (const target of affected) if (!save(next, target, "con")) {
                damage(next, target, amount, "thunder")
                if (applyCondition(next, target, "deafened")) attach({ ...next, concentrationId: null }, target,
                    { key: "storm-deaf", condition: "deafened", remaining: 10 })
            }
        } else if (stage === 3) {
            const struck=affected.filter(t=>t.team!==ctx.actor.team && t.engaged!==false).slice(0,6)
            const amount=spellAmount(next,"10d6","lightning",struck)
            for (const target of struck) {
                damage(next,target,amount,"lightning",saveMultiplier(next,target,save(next,target,"dex",undefined,{half:true}),"dex"))
            }
        } else {
            const type=stage===2 ? "acid" : stage===4 ? "bludgeoning" : "cold"
            const amount=spellAmount(next,stage===4 ? "2d6" : "1d6",type,affected)
            for (const target of affected) damage(next,target,amount,type)
            if (stage === 5) attach(next, ctx.actor, { key: "storm-rain", remaining: 6, zone: { kind: "difficultTerrain", position: center.position, radius: 360 } })
        }
    }
    prepareSaves(ctx,first)
    const entry = attach(ctx, ctx.actor, { stage: 1, onPhase(next, phase, entry) {
        if (phase === "start" && next.actor === entry.actor && ++entry.stage <= 10) round(entry,entry.stage,next)
    } })
    round(entry,1,ctx)
}

export function spellHit(ctx, target) {
    const {state,actor,action}=ctx
    const ranged=ctx.key==="ray-of-enfeeblement" || action.srd?.key==="ray-of-enfeeblement"
    const aim=ctx.beamAim ?? spellAim(state,actor,action,action,ranged)
    const cover=attackCover(coverBetween(state,actor,target),aim)+(ranged?rangedArmor(state,target):0)
    if (!Number.isFinite(cover)) return false
    const value = ctx.roller.d20()
    if (value === 1) return false
    if (value === 20) return true
    const total = value + action.attackBonus + (aim?.bonus ?? 0)
    if (total<getArmorClass(target,cover)) return false
    if (!ctx.sim.tryShieldReaction(ctx.state,target,total,ctx.roller,ctx.roundStats,cover)) return true
    return total>=getArmorClass(target,cover)
}

export function castSpecial(ctx, targets) {
    const { key, action, actor, roller, state, slot, up } = ctx
    const [target] = targets
    const center = { position: { ...target.position }, size: { width: 1, height: 1 } }
    if (key==="dragon-wings" || key==="fold-wings") wings(ctx)
    else if (key==="dismiss-phase") dismissPhase(ctx)
    else if (key==="adjust-levitation") adjust(ctx)
    else if (key==="precise-control") directControl(ctx)
    else if (key === "pact-of-the-chain") {
        const { familiar, attack } = familiarAttack(ctx, target)
        ctx.sim.consumeReaction(familiar, { ...attack, actionSlot: "reaction" })
        ctx.sim.resolveAttackDamage(state, familiar, target, attack, roller, ctx.roundStats, attack.attacks[0])
        ctx.sim.finishAttackAction(ctx,target)
    } else if (key === "magic-jar") createContainer(ctx)
    else if (key === "occupy") possess(ctx, target)
    else if (ctx.imagePlan) castImage(ctx)
    else if (key==="plant-growth" || key==="speak-with-plants") castPlants(ctx,center)
    else if (key === "delayed-blast-fireball") {
        prepareSaves(ctx,creatures(ctx,center,20))
        attach(ctx, actor, { dice: 12 + up, onPhase(next, phase, entry) {
            if (phase === "end" && next.actor === entry.actor) entry.dice++
        }, onDetach(next, entry) {
            const turn = state.turn ?? next
            burst({ ...ctx, roller: turn.roller ?? roller, roundStats: turn.roundStats ?? ctx.roundStats }, center, 20, "dex", entry.dice + "d6", "fire")
        } })
    } else if (key === "prismatic-spray") {
        for (const creature of targets) prism(ctx, creature)
    } else if (key === "prismatic-wall") {
        castPrism(ctx,target)
    } else if (key === "storm-of-vengeance") storm(ctx, center)
    else if (key==="faithful-hound") guard(ctx)
    else if (key==="revert-wild-shape") detach(ctx,wildBody(ctx))
    else if (key==="dismiss-hound") detach(ctx,linkedHound(ctx))
    else if (key==="dismiss-giant-insect") detach(ctx,dismissInsect(ctx))
    else if (key === "heat-metal") {
        heatMetal(ctx,target)
    } else if (key==="amulet-of-the-planes" || key==="plane-shift" && target===actor) {
        travelPlane(ctx)
    } else if (key === "plane-shift") {
        if (spellHit(ctx, target) && !save(ctx, target, "cha")) {
            leavePlane(ctx,target)
        }
    } else if (key === "ray-of-enfeeblement") {
        if (spellHit(ctx,target)) attach(ctx,target)
    } else if (key==="telekinetic-ring") {
        moveObject(ctx,ctx.objectPlan)
    } else if (key === "telekinesis") {
        telekinesis(ctx,target)
    } else if (key === "goodberry") {
        createBerries(ctx)
    } else if (key === "remove-curse") {
        if(target.hexes)liftHex(ctx,target)
        delete target.srdMummyRot
        unbindAxe(ctx,target)
        const curse = effect(target, "bestow-curse")
        if (curse) detach(ctx, curse)
    } else if (key === "calm-emotions") {
        for (const ally of targets.filter(t => nearby(ctx, target, t, 20) && kind(t) === "humanoid")) {
            // Keep the original save, lifetime and source; only suppress
            // conditions present when the spell took effect.
            const calm=attach(ctx,ally,{onDetach(_,entry) {
                for (const c of ally.conditions) if (c.calmId===entry.id) delete c.calmId
            }})
            ally.conditions=ally.conditions.map(c=>c.id==="charmed" || c.id==="frightened" ?
                {...c,calmId:calm.id} : c)
        }
    } else if (key === "quivering-palm") {
        const mark = actor.srdPalm
        if (mark?.target===target) {
            detach(ctx, mark)
            if (save(ctx, target, "con", 8 + mod(actor, "wis") + actor.proficiencyBonus)) damage(ctx, target, roller.roll("10d10"), "necrotic")
            else {
                const form=target.srdEffects?.find(e=>e.form)
                if (form) detach(ctx,form)
                else ctx.sim.reduceToZero(ctx,target)
            }
        }
    }
}
