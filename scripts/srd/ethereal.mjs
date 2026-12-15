import {canExitCage} from "./force-fields.mjs"
import { attach,canSee,damage,detach } from "./core.mjs"
import { checkFlight,elevationOf,ground } from "./flight.mjs"
import { ethereal } from "../scene/space-guards.mjs"
import { body,EPS,HEX_SPACING } from "../scene/geometry.mjs"
import { avoidDanger } from "./compulsion.mjs"

const border=state=>!["ethereal","ethereal-plane"].includes(state.scene?.plane) && state.scene?.etherealBorder!==false
const center=(t,position)=>({position,size:t.size,depth:t.depth})

// Enumerate cells in rings around the disappearance point. On hex grids use
// axial coordinates. Do not build a second obstacle index for every candidate.
function* ring(grid,r) {
    if (r===0) { yield [0,0]; return }
    if (grid.type>=2) {
        const columns=grid.type>=4
        for (let q=-r;q<=r;q++) for (let s=Math.max(-r,-r-q);s<=Math.min(r,r-q);s++) {
            if (Math.max(Math.abs(q),Math.abs(s),Math.abs(q+s))!==r) continue
            yield columns ? [s*HEX_SPACING,q+s/2] : [q+s/2,s*HEX_SPACING]
        }
        return
    }
    const step=grid.type ? 1 : .5
    for (let x=-r;x<=r;x++) for (let y=-r;y<=r;y+=Math.abs(x)===r?1:2*r) yield [x*step,y*step]
}

export function reentry(ctx,t,origin,range=0) {
    const {state,sim}=ctx
    const g=state.world?.grid ?? {type:1,feet:5}
    const bounds=state.scene?.bounds
    const max=bounds ? Math.ceil(2*Math.max(bounds.width,bounds.height)+2) : state.combatants.length+4
    const canPlace=state.world?.placement?.(t,state.combatants) ?? (p=>state.combatants.every(o=>o===t || o.dead || !o.position ||
        o.srdIsolated || ethereal(o) || p.x+t.size.width<=o.position.x || o.position.x+o.size.width<=p.x ||
        p.y+t.size.height<=o.position.y || o.position.y+o.size.height<=p.y))
    const threats=range ? state.combatants.filter(o=>o.team!==t.team && o.team!=="neutral" &&
        o.engaged!==false && !o.dead && o.currentHP>0 && canSee(ctx,t,o)) : []
    const avoid=range ? avoidDanger(state,t) : null
    const melee=t.actions.some(a=>a.tags.includes("melee")) && !t.actions.some(a=>a.tags.includes("ranged"))
    const options=[]
    let chosen, best=-Infinity, minimum=Infinity
    const from=center(t,origin)
    for (let r=0;r<=max;r++) {
        if (r*(g.type?g.feet:g.feet/2)>Math.max(range,minimum)+EPS && options.length) break
        for (const [x,y] of ring(g,r)) {
            const position={...origin,x:origin.x+x,y:origin.y+y}
            if (!canPlace(position)) continue
            const point=center(t,position)
            const d=sim.distance(state,from,point)
            if (d<minimum-EPS) {
                minimum=d
                options.length=0
            }
            if (d<=minimum+EPS) options.push(position)
            if (!range && !d) return position
            if (!range || d>range+EPS || !canSee(ctx,t,point)) continue
            const distance=threats.length ? Math.min(...threats.map(o=>sim.distance(state,point,o))) : 0
            const score=(melee?-distance:distance)-d*.01-(avoid?.(body(g,point)) ? 10000 : 0)
            if (score>best) {
                best=score
                chosen=position
            }
        }
    }
    if (chosen) return chosen
    if (!options.length) throw new Error("На уровне нет свободного места для возвращения "+t.name)
    return options[options.length>1 ? (ctx.roller ?? state.roller).die(options.length)-1 : 0]
}

function dismissal(ctx,entries) {
    const {actor,action}=ctx, [first]=entries
    first.group=entries
    first.follow=new action.constructor({id:first.id+"-end",name:action.name+" · Завершить",sourceId:action.sourceId,
        type:"srd",actionSlot:"action",tags:["feature","dismiss-phase"],srd:{key:"dismiss-phase",link:first.id}})
    actor.actions.push(first.follow)
}

export const phaseLink=({actor,action})=>actor.srdEffects?.find(e=>e.group && e.id===action.srd.link)

export function phaseScore(ctx) {
    const {actor,state}=ctx
    const link=phaseLink(ctx)
    if (link?.key!=="etherealness" || link.entered===state.round) return 0
    if (state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && !t.dead && t.currentHP>0 &&
        t.engaged!==false && ethereal(t) && canSee(ctx,actor,t))) return 0
    for (const e of link.group) {
        const t=e.target
        if (e.removed || t.dead || !t.position) continue
        if (e.floor<elevationOf(t) && !t.movement?.fly) return 0
        const returned={id:t.id,position:t.position,size:t.size,depth:t.depth,tokenId:t.tokenId,
            srdEffects:t.srdEffects.filter(other=>other!==e)}
        if (state.world && !state.world.canPlace(returned,t.position,state.combatants)) return 0
    }
    return 50
}
export function dismissPhase(ctx) {
    for (const entry of phaseLink(ctx)?.group ?? []) detach(ctx,entry)
}

function returnBlink(ctx,entry) {
    if (!entry.away) return
    entry.away=false
    const t=entry.target
    if (t.dead || t.srdIsolated || !entry.origin) return
    t.position=reentry(ctx,t,entry.origin,10)
    ctx.sim.moved(ctx.state,t,ctx.roller,ctx.roundStats,0)
}

export function castBlink(ctx) {
    const {actor,state}=ctx
    if (!border(state) || ethereal(actor)) return
    const entry=attach(ctx,actor,{
        onPhase(turn,phase,link) {
            if (turn.actor!==actor || actor.srdIsolated || actor.dead) return
            if (phase==="start") returnBlink(turn,link)
            if (phase!=="end" || link.away || ethereal(actor) || turn.roller.d20()<11) return
            if (!canExitCage(turn,actor)) return
            link.away=true
            link.origin=actor.position && {...actor.position}
            if (actor.position) turn.sim.moved(state,actor,turn.roller,turn.roundStats,0)
        },
        onDetach(turn,link) { returnBlink({...ctx,...turn},link) }
    })
    dismissal(ctx,[entry])
}

export function crossBorder(ctx,targets) {
    const {actor,state,up}=ctx
    if (!border(state) || ethereal(actor)) return
    const group=[actor,...targets.filter(t=>t!==actor && !ethereal(t))].slice(0,Math.max(1,up*3))
        .filter(t=>canExitCage(ctx,t))
    if (!group.length) return
    const entries=group.map(t=>attach(ctx,t,{
        entered:state.round,floor:t.position ? ground(state,t) : 0,
        onDetach(turn,entry) {
            if (t.dead || t.srdIsolated || !t.position) return
            const next={...ctx,...turn,actor,action:ctx.action}
            const dest=reentry(next,t,t.position)
            const amount=2*ctx.sim.distance(state,t,center(t,dest))
            t.position=dest
            ctx.sim.moved(state,t,next.roller,next.roundStats,0)
            if (amount>0) damage(next,t,amount,"force")
            if (elevationOf(t)>entry.floor && !t.dead) {
                t.srdFlightFloor=entry.floor
                checkFlight(next,t)
            }
        }
    }))
    dismissal(ctx,entries)
    actor.srdPhaseUsed=true
    for (const t of group) if (t.position) ctx.sim.moved(state,t,ctx.roller,ctx.roundStats,0)
}
