import {body,EPS} from "../scene/geometry.mjs"
import {applyCondition,has,save} from "../srd/core.mjs"

const square={type:1,feet:5}

// The current straight segment belongs to the turn. A shove, plane change,
// compulsory transfer or teleport breaks continuity, even at identical coordinates.
export function chargeStep(state,actor,from,to,feet,destination) {
    const {turn}=state
    if (turn?.actor!==actor || !actor.srd?.monster?.charge) return
    const x=to.x-from.x,y=to.y-from.y
    const length=Math.hypot(x,y)
    if (length<EPS || feet<=0 || (from.elevation??0)!==(to.elevation??0) || from.levelId!==to.levelId) {
        turn.run=null
        return
    }
    const dx=x/length,dy=y/length
    const run=turn.run
    const intended=destination?.id
    const same=run?.end===from && run.intended===intended && Math.abs(run.dx-dx)<EPS && Math.abs(run.dy-dy)<EPS
    turn.run={dx,dy,end:to,intended,feet:(same?run.feet:0)+feet}
}

export function chargeHit({actor,state},target,part) {
    const trait=actor.srd?.monster?.charge
    const run=state.turn?.run
    if (!trait || trait.hit!==part.sourceId || state.turn?.actor!==actor || run?.end!==actor.position ||
        !run || run.feet+EPS<20 || part.opportunity || run.intended && run.intended!==target.id) return
    const grid=state.world?.grid ?? square
    const a=body(grid,actor),b=body(grid,target)
    const dx=b.x-a.x,dy=b.y-a.y
    // The target must be ahead, and the swept width of the attacker must
    // actually intersect it. A creature beside the destination does not count.
    if (dx*run.dx+dy*run.dy<=EPS ||
        Math.abs(dx*run.dy-dy*run.dx)+EPS>=(a.w+b.w)*Math.abs(run.dy)+(a.h+b.h)*Math.abs(run.dx)) return
    state.turn.run=null
    return trait
}

export function finishCharge(ctx,target,trait) {
    const {actor,sim,state,roller,roundStats}=ctx
    if (target.dead || !target.currentHP) return
    if (!has(target,"prone") && !save(ctx,target,trait.ability,trait.dc,{ignoreCover:true,knockProne:true}))
        applyCondition(ctx,target,"prone")
    if (!trait.bonus || !has(target,"prone") || actor.bonusSpent || actor.srdSlowed ||
        !sim.canAct(actor) || sim.getWinner(state)) return
    const extra=actor.actions.find(a=>a.type==="attack" && a.sourceId===trait.bonus && a.actionSlot==="action")
    if (!extra || !sim.isActionAvailable(extra,state.options,actor) || !sim.canTarget(state,actor,target,extra)) return
    actor.bonusSpent=true
    sim.consumeAction(actor,extra,{withinAttack:true})
    sim.resolveAttackDamage(state,actor,target,extra,roller,roundStats)
}

// A shortest path to the edge of weapon reach can turn unnecessarily and
// leave a large trampler too far away to use its five-foot follow-up.
export function chargeLane(state,actor,target,action,movement) {
    const {world}=state
    const charge=actor.srd.monster.charge
    if (movement.between || charge.hit!==action?.sourceId || !target.team || target.team===actor.team ||
        world.grid.type!==1 || actor.srdHold || !world.canSee(actor,target)) return
    const gap=world.distance(actor,target)
    if (gap<25 || gap>movement.left(actor.position)+5+EPS) return
    const a=body(world.grid,actor),b=body(world.grid,target)
    const dx=Math.abs(a.x-b.x)<a.w+b.w-EPS ? 0 : Math.sign(b.x-a.x)
    const dy=Math.abs(a.y-b.y)<a.h+b.h-EPS ? 0 : Math.sign(b.y-a.y)
    if (!dx && !dy) return
    const path=world.path(actor,target,5,state.combatants,null,{vector:[dx,dy],budget:movement.left(actor.position)})
    for (let i=0;i<path.length;i++) {
        const step=path[i]
        if (step.passageCost || step.teleport || step.jump) return
        const t={position:step,size:actor.size,depth:actor.depth}
        if (world.distance(t,target)>5+EPS) continue
        if (world.lineOfEffect(t,target)) return path.slice(0,i+1)
        return
    }
}
