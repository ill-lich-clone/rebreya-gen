import {body,hitsBody} from "../scene/geometry.mjs"
import {forcedSteps,gridDirections} from "../scene/path.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {underwater} from "../scene/water.mjs"
import {overlaps} from "./elemental-body.mjs"
import {active,applyCondition,attach,canSee,damage,detach,has,nearby,save,sizeRank,srdCanTarget} from "./core.mjs"
import {check} from "./checks.mjs"

const square={type:1,feet:5}
export function bodyTargets({state,actor,action}) {
    if (actor.srd?.monster?.body!==action.srd.inBody) return []
    return state.combatants.filter(t=>overlaps(state,actor,t) && srdCanTarget(actor,t,action))
}

export function bodyScore(ctx) {
    const {actor,action,sim,state}=ctx
    if (actor.srd?.monster?.body!==action.srd.inBody) return 0
    const here=bodyTargets(ctx)
    if (here.length) {
        let score=0
        for (const t of here) {
            if (t.team===actor.team || t.team==="neutral") score-=35
            else if (t.currentHP && t.srdWhelm?.actor!==actor) score+=26
        }
        return Math.max(0,score)
    }
    if (!state.world || actor.srdHold) return 0
    const speed=Math.max(actor.speed,actor.movement?.swim??0,actor.movement?.fly??0)
    return state.combatants.some(t=>t.engaged && !t.hidden && t.team!==actor.team && t.team!=="neutral" &&
        t.currentHP>0 && !t.dead && !t.excluded && sim.distance(state,actor,t)<=speed &&
        srdCanTarget(actor,t,action) && canSee(ctx,actor,t)) ? 26 : 0
}

function force(ctx,t,position,feet) {
    if (t.dead || t.srdIsolated) return false
    t.position=position
    ctx.sim.moved(ctx.state,t,ctx.roller,ctx.roundStats,feet)
    return !t.dead && !t.srdIsolated && t.position===position
}

// The engulfing body is the origin, not an obstacle. All other bodies,
// walls, closed doors, elevation and map boundaries limit the displacement.
function eject(ctx,t) {
    const {actor,state}=ctx
    if (!overlaps(state,actor,t)) return
    const grid=state.world?.grid ?? square
    const travel=state.world?.forcedMovement(t,state.combatants.filter(v=>v!==actor))
    const a=body(grid,actor),b=body(grid,t)
    const candidates=[...gridDirections(grid)].sort(([x,y],[u,v])=>(u-x)*(b.x-a.x)+(v-y)*(b.y-a.y))
    let best
    for (const [x,y] of candidates) {
        let cost=0
        for (const step of forcedSteps(grid,t.position,{x,y},grid.feet*6)) {
            cost+=step.cost
            if (cost>=(best?.cost??Infinity) || travel && !travel(step.position)) break
            const p=body(grid,t,step.position)
            if (hitsBody(p,p,a)) continue
            best={position:step.position,cost}
            break
        }
        if (best?.cost===grid.feet) break
    }
    if (best) force(ctx,t,best.position,best.cost)
}

function fling(ctx,t) {
    const {state,actor,roller,action}=ctx
    const {collision,collisionDC}=action.srd
    const grid=state.world?.grid ?? square
    const vectors=gridDirections(grid)
    const [x,y]=vectors[roller.die(vectors.length)-1]
    const travel=state.world?.forcedMovement(t,[])
    const others=state.combatants.filter(o=>o!==actor && o!==t && o.position && !o.excluded &&
        !o.dead && !o.srdIsolated && ethereal(o)===ethereal(t))
    let feet=0
    for (const step of forcedSteps(grid,t.position,{x,y},20)) {
        const blocked=travel && !travel(step.position)
        const from=body(grid,t),to=body(grid,t,step.position)
        const other=!blocked && others.find(o=>!o.dead && hitsBody(from,to,body(grid,o)))
        if (blocked || other) {
            const dice=Math.floor((feet+.001)/10)
            if (other && (!collisionDC || save(ctx,other,"dex",collisionDC,{knockProne:true}))) break
            const struck=other||t
            let amount=0
            for(let i=0;i<dice;i++) amount+=roller.roll(collision?.formula ?? "1d6")
            if (amount) damage(ctx,struck,amount,collision?.type ?? "bludgeoning")
            if (other && !other.dead) applyCondition(ctx,other,"prone")
            break
        }
        if (!force(ctx,t,step.position,step.cost)) break
        feet+=step.cost
    }
    if (!t.dead) applyCondition(ctx,t,"prone")
}

function whelm(ctx,target) {
    const {actor,action,state}=ctx
    const rank=sizeRank(target)
    if (rank>3 || target.srdWhelm || actor.srdSecondHold ||
        actor.srdHold && (rank===3 || sizeRank(actor.srdHold.target)===3) ||
        !active(ctx,actor) || !overlaps(state,actor,target) || !applyCondition(ctx,target,"grappled")) return
    const held=applyCondition(ctx,target,"restrained")
    const slot=actor.srdHold ? "srdSecondHold" : "srdHold"
    const entries=state.srdWhelmed??=new Set()
    const entry=attach(ctx,target,{key:"grapple",whelm:true,remaining:Infinity,escapeDC:action.srd.escapeDC,
        reach:0,condition:held?"grappled restrained":"grappled",onDetach(c,e) {
            entries.delete(e)
            if (e===target.srdWhelm) delete target.srdWhelm
            if (e===actor.srdHold) {
                if (actor.srdSecondHold) actor.srdHold=actor.srdSecondHold
                else delete actor.srdHold
            }
            delete actor.srdSecondHold
            if (!underwater(target)) delete target.srdBreath
            if (e.pull && !actor.dead) eject({...c,actor},target)
        }})
    actor[slot]=entry
    target.srdWhelm=entry
    entries.add(entry)
    if (target.srdBurn) detach(ctx,target.srdBurn)
}

export function bodyAction(ctx,targets) {
    const {actor,roller,action}=ctx
    const water=action.srd.inBody==="water"
    const {formula,type}=action.srd.hit
    const amount=roller.roll(formula)
    for (const t of targets) {
        if (t.dead || t.excluded) continue
        const success=save(ctx,t,action.saveAbility,action.saveDC,{knockProne:!water})
        if (success && water) {
            if (!t.srdWhelm) eject(ctx,t)
            continue
        }
        damage(ctx,t,amount,type,success?.5:1)
        if (success || t.dead || t.excluded) continue
        if (water) whelm(ctx,t)
        else fling(ctx,t)
    }
}

export function whelmTurn(ctx) {
    const {actor,roller}=ctx
    for(const entry of [actor.srdHold,actor.srdSecondHold]) {
        if (!entry?.whelm || entry.removed || !active(ctx,actor)) continue
        const part=entry.action.srd.start
        if (part) damage({...ctx,action:entry.action},entry.target,roller.roll(part.formula),part.type)
    }
}

export function pullAlly(ctx) {
    const {actor,state,sim}=ctx
    if (actor.srdWhelm) return false
    for(const e of state.srdWhelmed) {
        if (e.target.team!==actor.team || e.removed || !e.target.engaged || !nearby(ctx,actor,e.actor,5) ||
            !canSee(ctx,actor,e.actor)) continue
        if (!sim.spendTurnAction(actor)) return false
        const dc=e.escapeDC
        const success=check(ctx,actor,"str",dc,{opponent:e.actor})>=dc
        actor.actionUses.Escape=(actor.actionUses.Escape||0)+1
        sim.emit(state,"escape",actor,{targetId:e.target.id,action:e.action.name,success})
        if (success) {
            e.pull=true
            detach(ctx,e)
        }
        return true
    }
    return false
}
