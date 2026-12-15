import {forcedSteps} from "../scene/path.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"
import {fitsLevel,rings,shapePlacement} from "./summon-placement.mjs"
import {canSee} from "./core.mjs"

const grid5={type:1,feet:5}
export function controlledObject(ctx,template) {
    const {actor}=ctx
    return {...template,team:actor.team,owner:actor.id,etherealPlane:ethereal(actor),
        magical:true,flying:true,controlledObject:true,conditions:[],activeEffects:[],abilityMods:{...template.abilityMods},
        size:{...template.size},hp:actor.maxHP,maxHP:actor.maxHP}
}

// Build the collision index once for this declaration, even when considering
// several targets. Try the near face first. A more distant creature may be
// reached by spending some of the first command's movement.
export function objectPlacement(ctx,obj) {
    const {state,actor,action,sim}=ctx
    const grid=state.world?.grid ?? grid5
    const clear=shapePlacement(state,obj,state.combatants)
    const possible=position=>{
        obj.position=position
        return fitsLevel(state,obj,position) && sim.distance(state,actor,obj)<=action.range+.001 &&
            clear(position) && !antimagicAt(state,obj) &&
            (!state.world || state.world.lineOfEffect(actor,obj) && canSee(ctx,actor,obj))
    }
    return target=>{
        if (!actor.position || !target?.position) return
        const p=target.position, w=obj.size.width,h=obj.size.height
        if (sim.distance(state,actor,target)>action.range+60+5+(Math.max(w,h)-1)*grid.feet+.001) return
        const first={...p,x:p.x-w}
        if (possible(first)) return first
        for(const at of rings(grid,p,Math.ceil(Math.max(w,h,target.size?.width??1,target.size?.height??1))+1)) {
            if (at.x===first.x && at.y===first.y) continue
            if (possible(at)) return at
        }
        const from=actor.position
        const steps=[...forcedSteps(grid,from,{x:p.x-from.x,y:p.y-from.y},Math.min(600,action.range))]
        for(let i=steps.length-1;i>=0;i--) {
            const at=steps[i].position
            if (possible(at)) return at
        }
    }
}

export function trackObject(ctx,entry,obj) {
    obj.id=entry.id
    entry.position=obj.position
    ctx.sim.emit(ctx.state,"spellPosition",ctx.actor,{key:entry.key,id:entry.id,mode:entry.mode,
        name:entry.commandName,point:{...obj.position},hp:obj.hp,suppressed:!!entry.suppressed})
}

// Plan on a detached position. Paying, moving, and updating the replay
// happen once after the command has been accepted.
export function objectRoute(ctx,obj,target,feet=60,reach=5) {
    const {state,sim}=ctx, world=state.world,grid=world?.grid ?? grid5
    const from=obj.position,to=target.position
    const level=p=>p.levelId || grid.defaultLevel || ""
    if (!from || !to || level(from)!==level(to)) return
    const probe={...obj},budget=feet
    const done=()=>sim.distance(state,probe,target)<=reach+.001 && world?.lineOfEffect(probe,target)!==false
    const result=arrived=>({position:probe.position,spent:budget-feet,arrived})
    if (done()) return result(true)
    const dz=(to.elevation??0)-(from.elevation??0)
    if (Math.abs(dz)>reach) {
        const rise=Math.min(Math.abs(dz)-reach,feet)
        const next={...from,elevation:(from.elevation??0)+Math.sign(dz)*rise}
        if (!fitsLevel(state,obj,next) || world && !world.forcedMovement(obj,[])(next)) return
        probe.position=next
        feet-=rise
        if (done() || !feet) return result(done())
    }
    if (world) {
        const steps=world.path(probe,target,reach,[])
        for(const step of steps) {
            if (step.doorId || step.teleport || step.cost>feet+.001 || level(step)!==level(probe.position)) break
            const {x,y,elevation,levelId}=step
            const at={x,y,elevation,levelId}
            if (!fitsLevel(state,obj,at)) break
            probe.position=at
            feet-=step.cost
        }
    } else {
        while (feet>=grid.feet && !done()) {
            const p=probe.position
            const dx=Math.sign(to.x-p.x),dy=Math.sign(to.y-p.y)
            if (!dx && !dy) break
            probe.position={...p,x:p.x+dx,y:p.y+dy}
            feet-=grid.feet
        }
    }
    if (feet<budget) return result(done())
}
