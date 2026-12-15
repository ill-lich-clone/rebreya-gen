import {canRegainHP,srdCanTarget} from "../srd/core.mjs"
import {srdRule} from "../srd/rules.mjs"
import {srdTargets} from "../srd/targets.mjs"
import {rescueUrgency} from "../srd/restoration.mjs"
import {avoidDanger} from "../srd/compulsion.mjs"
import {travel,visible,withinTurn} from "./scene-combat.mjs"

export function fallenAlly(actor,t) {
    return t!==actor && t.currentHP===0 && t.team===actor.team && t.engaged!==false &&
        !t.dead && !t.excluded && !t.srdIsolated && !t.srdBanished
}

function treatment(action,temporary) {
    if (action.disabled || !action.executable || !["action","bonus"].includes(action.actionSlot) ||
        !(action.range>0) || action.targetMode==="self") return false
    if (action.type==="heal") return !temporary(action)
    if (action.type!=="srd" || action.srd.castTurns>1 || action.srd.key==="revivify") return false
    const rule=srdRule(action.srd.key)
    return rule?.family==="heal" && !rule.self
}

// When death rolls are disabled, waiting cannot itself restore a fallen
// ally. Check for actual help only after the party has had a turn to react.
export function helpAvailable({actor,state,sim},target,temporary,movementCells,allowedStep) {
    if (!canRegainHP(target)) return false
    for (const t of state.combatants) {
        if (!fallenAlly(t,target) || t.team!==actor.team || t.engaged===false || t.excluded || t.srdIsolated ||
            !sim.canAct(t) || !visible(state,actor,t) || !visible(state,t,target)) continue
        // Another participant's spent bonus belongs to the preceding turn.
        // Look ahead without restoring any of its actual resources.
        const acting=state.turn?.actor===t
        const next=!acting && t.bonusSpent ? Object.assign(Object.create(t),{bonusSpent:false}) : t
        let reach=0
        for (const action of t.actions) {
            if (!treatment(action,temporary) || !sim.isActionAvailable(action,state.options,next)) continue
            // Mirror the actual rescue. Aid cannot raise the same target twice.
            if (action.type==="srd" ? !srdTargets({sim,state,actor:t,action},{ignoreRange:true}).includes(target)
                : !srdCanTarget(t,target,action)) continue
            if (sim.canTarget(state,t,target,action)) return true
            reach=Math.max(reach,action.range)
        }
        if (!reach) continue
        const left=step=>{
            const full=movementCells(t,true,step)*5
            return !full || !acting ? full : Math.max(0,full+(t.movementBonusFeet||0)-(t.movementSpent||0))
        }
        const feet=left(t.position)
        if (!feet || sim.distance(state,t,target)>reach+feet+.001) continue
        if (!state.world) return true
        const path=state.world.path(t,target,reach,state.combatants,null,null,avoidDanger(state,t))
        if (path?.length && withinTurn(path,{between:true,left,allowedStep:(p,from)=>allowedStep(state,t,p,from)},t))
            return true
    }
    return false
}

// Choose a destination only. The regular turn will decide what is still
// legal after movement, reactions, readied doors and changes of visibility.
export function approachFallen(sim,state,actor,roller,stats,planning,full,allowedStep,temporary,evaluate) {
    const {combatants,world}=state
    let fallen, highest=-1, immediate=-1
    for (const t of combatants) {
        if (!fallenAlly(actor,t) || !canRegainHP(t) || !visible(state,actor,t)) continue
        const priority=rescueUrgency(t)
        highest=Math.max(highest,priority)
        ;(fallen??=[]).push({target:t,priority,distance:sim.distance(state,actor,t)})
    }
    if (!fallen || actor.srdCasting || actor.srdUncontrolled) return
    sim.standUp(state,actor)
    planning.stood=true
    const left=p=>{
        const speed=full(p)
        return speed ? Math.max(0,speed+(actor.movementBonusFeet||0)-actor.movementSpent) : 0
    }
    const budget=world ? left(actor.position) : 0
    for (const action of actor.actions) {
        if (!treatment(action,temporary) ||
            !sim.isActionAvailable(action,state.options,actor)) continue
        const range=action.range
        let candidates
        for (const row of fallen) {
            if (row.priority<=immediate || row.distance>budget+range+.001 || row.range>=range) continue
            const t=row.target
            if (action.type==="srd") {
                candidates??=srdTargets({sim,state,actor,action},{ignoreRange:true})
                if (!candidates.includes(t)) continue
            } else if (!srdCanTarget(actor,t,action) ||
                !(evaluate(action,actor,state,{targets:[t]}).score>0)) continue
            if (sim.canTarget(state,actor,t,action)) {
                if (row.priority===highest) return true
                immediate=row.priority
                continue
            }
            if (!budget) continue
            row.action=action
            row.range=range
            row.gap=Math.max(0,row.distance-range)
        }
    }
    const candidates=fallen.filter(r=>r.action && r.priority>immediate)
    if (!candidates.length) return immediate>=0
    candidates.sort((a,b)=>b.priority-a.priority || a.gap-b.gap)
    // A turn may have many incapacitated allies. Try at most four distinct
    // destinations, once each, with no additional Dash or spell expense.
    const movement={between:true,rescue:true,full,left,allowedStep,dash:()=>false,avoid:avoidDanger(state,actor)}
    for (let i=0;i<Math.min(4,candidates.length);i++) {
        const {target,action,range}=candidates[i]
        movement.forced=target
        if (travel(sim,state,actor,action,roller,stats,movement,range) || movement.committed) {
            delete planning.unreachable
            return true
        }
        ;(planning.unreachable??=new Set()).add(target)
    }
    return immediate>=0
}
