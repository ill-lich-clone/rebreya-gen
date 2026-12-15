import {body} from "../scene/geometry.mjs"
import {bandPart,touchesBand} from "../scene/wall-band.mjs"
import {attach,syncZones} from "../srd/core.mjs"

const basic={type:1,feet:5}

function panels(grid,center,vertical,ring){
    const {x,y,elevation,levelId}=center
    const count=ring?13:6,step=5/grid.feet
    const point=i=>{
        if(ring){
            const angle=2*Math.PI*i/count
            return [x+2*step*Math.cos(angle),y+2*step*Math.sin(angle)]
        }
        const offset=(i-count/2)*step
        return vertical?[x,y+offset]:[x+offset,y]
    }
    const sections=[]
    for(let row=0;row<(ring?4:2);row++)for(let i=0;i<count;i++){
        const c=[...point(i),...point(i+1)],base=elevation+row*5
        const band={levelId,base,top:base+5,parts:[bandPart(c)],half:0.5/grid.feet}
        // A liquid panel has no HP. Zero HP is a permanent hole.
        // A ray on a shared edge belongs to the following panel, even after
        // that panel has been broken. Leave the real geometry intact for paths.
        const ray={...band,parts:[{...band.parts[0]}]}
        if(ring || i+1<count)ray.parts[0].length-=1e-6
        sections.push({id:sections.length,c,base,height:5,ac:5,maxHP:15,hp:null,band,ray})
    }
    return sections
}

export function raiseWaterWall(ctx,target){
    const {state,actor}=ctx,grid=state.world?.grid??basic
    const a=body(grid,actor),b=body(grid,target)
    const dx=b.x-a.x,dy=b.y-a.y
    const vertical=Math.abs(dx)>=Math.abs(dy)
    const ring=Math.hypot(dx,dy)*grid.feet>=15 && state.combatants.some(t=>{
        if(t===target || !t.position || t.team!==target.team || !t.engaged || t.hidden || t.dead)return false
        const p=body(grid,t)
        return p.levelId===a.levelId && dx*(p.x-a.x)+dy*(p.y-a.y)<0 && state.world?.canSee?.(actor,t)!==false
    })
    const center=ring?a:{...a,x:a.x+dx/2,y:a.y+dy/2}
    const position={...actor.position,x:center.x-a.w,y:center.y-a.h,elevation:a.elevation}
    const zone={kind:"waterWall",ring,radius:ring?10:15,position,sections:panels(grid,center,vertical,ring)}
    const wall=attach(ctx,actor,{zone})
    ;(state.waterWalls??=new Set()).add(wall)
    wall.onDetach=()=>state.waterWalls.delete(wall)
    return wall
}

export function crossesWaterWall(state,from,to,freeze=false){
    if(!state.waterWalls?.size || !from?.position || !to?.position || from===to)return false
    const grid=state.world?.grid??basic,a=body(grid,from),b=body(grid,to)
    let crossed=false
    for(const entry of state.waterWalls){
        if(entry.removed || entry.zone.dormant)continue
        for(const part of entry.zone.sections){
            if(part.hp!==null || !touchesBand(part.ray,a,b,true))continue
            if(!freeze)return true
            part.hp=part.maxHP
            crossed=true
        }
    }
    if(crossed)syncZones(state)
    return crossed
}

export function waterDamage(ctx,target,action,amount,parts){
    const {state,actor,sim}=ctx
    const cold=(action.tags?.includes("spell") || action.srd?.spellEffect) &&
        (parts?parts.some(p=>p.type==="cold" && p.amount>0):action.damageType==="cold")
    const fire=parts?parts.some(p=>p.type==="fire" && p.adjusted>0):action.damageType==="fire"
    if(!cold && !fire || !crossesWaterWall(state,actor,target,cold))return amount
    if(cold)sim.emit(state,"zones",actor)
    if(!fire)return amount
    if(!parts)return Math.floor(amount/2)
    let sum=0
    for(const p of parts)if(p.type==="fire"){
        const prior=sum
        sum+=p.adjusted
        p.adjusted=Math.floor(sum/2)-Math.floor(prior/2)
    }
    return Math.max(0,amount-Math.ceil(sum/2))
}
