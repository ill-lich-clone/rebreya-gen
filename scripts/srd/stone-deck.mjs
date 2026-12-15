import {body,EPS,inBounds} from "../scene/geometry.mjs"
import {stoneSupport} from "./structures.mjs"

export function stoneDeck(ctx) {
    const {state,actor,action,sim}=ctx
    const {wallShape,wallPath,thinPanels,exitElevation,exitLevelId}=action.srd
    if (!state.world || !Array.isArray(wallPath) || wallPath.length!==2 ||
        !wallPath.every(p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite))) return
    const grid=state.world.grid
    const origin={...actor.position,x:wallPath[0][0],y:wallPath[0][1]}
    const start=body(grid,origin)
    const exit=exitElevation ?? start.elevation
    const floor=exitLevelId ?? start.levelId
    const rise=exit-start.elevation
    if (!Number.isFinite(exit) || (wallShape==="ramp")!==(Math.abs(rise)>EPS) ||
        !rise && floor!==start.levelId) return
    const level=state.scene.levels.find(l=>l.id===floor)
    if (!level || level.bottom!=null && exit<level.bottom || level.top!=null && exit>=level.top) return
    const dx=wallPath[1][0]-origin.x,dy=wallPath[1][1]-origin.y
    const length2=dx*dx+dy*dy, span=Math.hypot(Math.sqrt(length2)*grid.feet,rise)
    if (length2<EPS || span>50+EPS ||
        !inBounds(state.scene.bounds,start) || !inBounds(state.scene.bounds,{...start,x:start.x+dx,y:start.y+dy}) ||
        sim.distance(state,actor,{position:origin})>action.range || !state.world.lineOfEffect(actor,{position:origin}) ||
        !stoneSupport(state,{position:origin})) return
    const count=Math.ceil(span/(span>20+EPS ? 5 : 10)-EPS)
    const hp=thinPanels?90:180
    const at=t=>[start.x+dx*t,start.y+dy*t]
    const sections=Array.from({length:count},(_,i)=>({id:i,ac:15,hp,maxHP:hp,
        c:[...at(i/count),...at((i+1)/count)],height:0,base:start.elevation+rise*(i+.5)/count}))
    const steps=Math.ceil(span/grid.feet-EPS)
    const path=rise ? Array.from({length:steps+1},(_,i)=>({x:start.x+dx*i/steps,y:start.y+dy*i/steps,
        elevation:start.elevation+rise*i/steps,levelId:i===steps ? floor : start.levelId,cost:span/steps})) : null
    return {position:origin,radius:span,kind:"stoneDeck",start,dx,dy,length2,sections,rise,path,
        halfWidth:(thinPanels?10:5)/grid.feet}
}
