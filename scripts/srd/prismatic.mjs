import {body,EPS} from "../scene/geometry.mjs"
import {ethereal,registerFields} from "../scene/space-guards.mjs"
import {forceBetween,forceSide,nearFace} from "../scene/force.mjs"
import {pointPosition} from "../combat/template-geometry.mjs"
import {applyCondition,attach,canSee,damage,detach,has,save} from "./core.mjs"
import {saveMultiplier} from "./save-choice.mjs"
import {spellAmount} from "./spell-damage.mjs"
import {leavePlane} from "./planes.mjs"

function violet(next,phase,entry) {
    if (phase!=="start" || next.actor!==entry.actor || next.state.srdTurn===entry.createdTurn) return
    const {actor,action,target}=entry
    const ctx={...next,actor,action,castSaves:entry.castSaves}
    const banish=!target.dead && !target.srdBanished && !save(ctx,target,"wis")
    detach(ctx,entry)
    if (banish) leavePlane(ctx,target,entry.key)
}

export function prism(ctx, target, colors = null) {
    const roll = () => ctx.roller.die(7)
    const color = colors ? 0 : ctx.roller.die(8)
    const failedSpray=!colors && !save(ctx,target,"dex",undefined,{half:color<=5 || color===8})
    const rays=colors || (color===8 ? [roll(),roll()] : [color])
    for (const [index,ray] of rays.entries()) {
        if (target.dead || target.srdBanished) break
        const failed=colors ? !save(ctx,target,"dex",ctx.action.saveDC,{ignoreCover:true,half:ray<=5}) : failedSpray
        if (ray <= 5) {
            const type=["","fire","acid","lightning","poison","cold"][ray]
            const bucket=index && rays[0]===ray ? ray+7 : ray
            const amount=colors ? spellAmount(ctx,"10d6",type,target) :
                ((ctx.prismRolls ??= [])[bucket] ??= spellAmount(ctx,"10d6",type,target))
            damage(ctx,target,amount,type,saveMultiplier(ctx,target,!failed,"dex"))
        }
        else if (failed && ray === 6 && applyCondition(ctx, target, "restrained")) {
            attach(ctx, target, { key: "flesh-to-stone", condition: "restrained", repeatSave:"con", indigo:true, remaining:Infinity })
        } else if (failed && ray === 7 && applyCondition(ctx, target, "blinded")) {
            attach(ctx, target, { key: "prism-blind", condition: "blinded", onPhase:violet, remaining:1 })
        }
    }
}


const ordinary={type:1,feet:5}
export function validPrism({action}) {
    const {wallPath,wallRadius,wallShape}=action.srd
    if (wallShape && !["line","sphere"].includes(wallShape)) return false
    if (wallPath && (wallShape==="sphere" || wallPath.length!==2)) return false
    return wallRadius==null || wallShape==="sphere" && Number.isFinite(wallRadius) && wallRadius>0 && wallRadius<=15
}

function geometry(ctx,target,grid) {
    const {actor,action}=ctx, f=grid.feet
    const p=body(grid,target), a=body(grid,actor)
    if (action.srd.wallShape==="sphere") {
        p.elevation+=p.depth/2
        return {center:p,force:"sphere",radius:action.srd.wallRadius ?? 15}
    }
    let dx=0,dy=1,length=90
    if (ctx.wallSegments) {
        const [x,y,u,v]=ctx.wallSegments[0]
        p.x=(x+u)/2
        p.y=(y+v)/2
        p.elevation=a.elevation
        p.levelId=a.levelId
        const d=Math.hypot(u-x,v-y)
        dx=(u-x)/d
        dy=(v-y)/d
        length=d*f
    } else {
        if (Math.abs(p.x-a.x)>=Math.abs(p.y-a.y)) p.x-=Math.sign(p.x-a.x)*p.w
        else {
            dx=1
            dy=0
            p.y-=Math.sign(p.y-a.y)*p.h
        }
    }
    p.elevation+=15
    return {center:p,radius:length/2,panel:{u:[dx,dy,0],v:[0,0,1],n:[-dy,dx,0],halfWidth:length/2,halfHeight:15}}
}

function positionContext(ctx,e) {
    return {...ctx,actor:e.actor,action:e.action,castSaves:e.castSaves,castDamage:e.castDamage,key:e.key,rule:e.rule}
}
const layers=[1,2,3,4,5,6,7]
function through(ctx,entry) {
    prism(positionContext(ctx,entry),ctx.actor,layers.slice(entry.zone.prism.layer-1))
}
function nearWall(ctx,entry,p) {
    const z=entry.zone.prism, grid=ctx.state.world?.grid ?? ordinary
    if (p.levelId!==z.center.levelId) return
    const {point}=nearFace(z,p,grid.feet)
    if (Math.hypot((p.x-point.x)*grid.feet,(p.y-point.y)*grid.feet,p.elevation-point.elevation)>20+EPS) return
    return {position:pointPosition(point,grid),etherealPlane:entry.zone.etherealPlane}
}

function onWallPhase(ctx,phase,entry) {
    if (phase!=="move" && phase!=="start") return
    const {state,actor}=ctx, {zone}=entry, z=zone.prism
    if (actor.dead || actor.srdIsolated || !actor.position || ethereal(actor)!==zone.etherealPlane || z.safe.has(actor.id)) {
        entry.positions.delete(actor)
        return
    }
    const grid=state.world?.grid ?? ordinary, p=body(grid,actor)
    const prev=entry.positions.get(actor)
    entry.positions.set(actor,p)
    const contact=nearWall(ctx,entry,p)
    if (contact && (phase==="start" || !prev || !nearWall(ctx,entry,prev)) &&
        !has(actor,"blinded") && canSee(ctx,actor,contact)) {
        const next=positionContext(ctx,entry)
        next.action={...entry.action,id:entry.action.id+"/glare/"+entry.id}
        if (!save(next,actor,"con") && applyCondition(next,actor,"blinded"))
            attach(next,actor,{key:"prism-glare",condition:"blinded",remaining:10})
    }
    if (phase==="move" && (ctx.movedFeet!==0 || ctx.jump) && prev && prev.levelId===p.levelId &&
        forceSide(z,prev,grid.feet)!==0 && forceBetween(z,prev,p,grid.feet,true)) through(ctx,entry)
}

export function castPrism(ctx,target) {
    const {state,actor,action}=ctx, grid=state.world?.grid ?? ordinary
    const shape=geometry(ctx,target,grid)
    const safe=new Set([actor.id]),positions=new WeakMap()
    for (const t of state.combatants) {
        if (!t.position || t.dead || t.srdIsolated || ethereal(t)!==ethereal(actor)) continue
        const p=body(grid,t)
        if (forceSide(shape,p,grid.feet)===0) {
            ctx.sim.log(state,actor.name+" — Радужная стена не возникла, место занято.")
            return
        }
        if (Array.isArray(action.srd.safeIds) ? action.srd.safeIds.includes(t.id) : t.team===actor.team) safe.add(t.id)
        positions.set(t,p)
    }
    const zone={kind:"prism",position:pointPosition(shape.center,grid),radius:shape.radius,
        prism:{...shape,layer:1,safe},light:{bright:100,dim:200}}
    registerFields(state)
    attach(ctx,actor,{zone,positions,rule:ctx.rule,onPhase:onWallPhase,remaining:100})
}

export function prismReach(ctx,{target,attackPart}) {
    const {state,actor}=ctx
    const tags=attackPart?.tags ?? ctx.action.tags
    if (tags.includes("ranged") || tags.includes("thrown") || tags.includes("rwak") ||
        !actor.position || !target.position) return true
    for(const e of state.srdZones) {
        const z=e.zone.prism
        if (!z || z.safe.has(actor.id) || ethereal(actor)!==e.zone.etherealPlane) continue
        const grid=state.world?.grid ?? ordinary
        if (!forceBetween(z,body(grid,actor),body(grid,target),grid.feet)) continue
        through(ctx,e)
        if (!ctx.sim.canAct(actor)) return false
    }
    return true
}
