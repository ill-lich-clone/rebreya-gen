import {body} from "../scene/geometry.mjs"
import {applyCondition,attach,nearby} from "./core.mjs"
import {kill,magicSave} from "./instant-death.mjs"
import {magicInReach} from "./magic-weapons.mjs"

// Measure a finite bolt from center to center. Touching the outside of an
// adjacent square is not an intersection. Heights and widths are in feet.
function boltThrough(grid,actor,target) {
    const start=body(grid,actor),end=body(grid,target)
    const dx=(end.x-start.x)*grid.feet,dy=(end.y-start.y)*grid.feet
    const z=start.elevation+start.depth/2,dz=end.elevation+end.depth/2-z
    const length=Math.hypot(dx,dy)
    return t=>{
        if (t===actor || t===target) return false
        const q=body(grid,t)
        if (start.levelId===end.levelId && start.levelId!==q.levelId) return false
        const x=(q.x-start.x)*grid.feet,y=(q.y-start.y)*grid.feet
        const w=q.w*grid.feet,h=q.h*grid.feet
        if (!length) return Math.abs(x)<w+2.5 && Math.abs(y)<h+2.5 &&
            q.elevation<Math.max(z,z+dz) && q.elevation+q.depth>Math.min(z,z+dz)
        const along=x*dx+y*dy
        if (along<=0 || along>=length*length || Math.abs(x*dy-y*dx)>=Math.abs(dy)*w+Math.abs(dx)*h+2.5*length) return false
        const altitude=z+dz*along/(length*length)
        return altitude>q.elevation-2.5 && altitude<q.elevation+q.depth+2.5
    }
}

export function throwArea(ctx,target,preview=false) {
    const {state,actor,action}=ctx
    const bolt=action.srd.specialThrow==="lightning" && boltThrough(state.world?.grid ?? {feet:5,type:1},actor,target)
    return state.combatants.filter(t=>!t.dead && !t.srdBanished && !t.srdIsolated && t.position &&
        (!preview || t===actor || t===target || t.engaged!==false && !t.hidden && !t.sneaking) &&
        (bolt ? bolt(t) && nearby(ctx,actor,t,120) : nearby(ctx,target,t,30)) && magicInReach(state,actor,t))
}

export function lightningLine(ctx,target) {
    const others=throwArea(ctx,target)
    if (!others.length) return
    const {sim,state,actor,action,roller,roundStats}=ctx
    const {line,dc}=action.srd.weaponEffect
    const check={name:action.name,sourceId:action.sourceId,type:"save",saveAbility:"dex",saveDC:dc,
        damageType:"lightning",tags:["magicItem","saveHalf"],srd:{magical:true}}
    const parts=[{formula:line,amount:roller.roll(line),type:"lightning",magical:true}]
    for (const t of others) {
        sim.involveTarget(state,actor,t,check.name)
        sim.resolveSaveDamage(state,actor,t,check,roller,roundStats,parts)
    }
}

export function hammerHit(ctx,target,natural) {
    const {state,actor,action,sim}=ctx
    const {deathDC,dc}=action.srd.weaponEffect
    if (!magicInReach(state,actor,target)) return
    if (natural && deathDC && !target.dead && (target.srd?.kind || target.creatureType)==="giant" &&
        !magicSave(ctx,target,"con",deathDC)) kill(ctx,target)
    if (!action.srd.specialThrow) return
    sim.spellSound(state,actor,action,target.position,300)
    const wave={...action,srd:{...action.srd,magical:true,control:"stunned"}}
    const area={...ctx,action:wave,saveOrigin:target}
    for (const t of throwArea(ctx,target)) {
        sim.involveTarget(state,actor,t,action.name)
        if (!magicSave(area,t,"con",dc) && applyCondition(area,t,"stunned",wave))
            attach(area,t,{key:"hammer-of-thunderbolts",condition:"stunned",remaining:1,expireEnd:true})
    }
}
