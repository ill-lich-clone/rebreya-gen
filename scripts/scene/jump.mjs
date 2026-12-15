import {diagonalCost,EPS} from "./geometry.mjs"

export function jumpProfile(actor,enchanted) {
    const features=actor.srd?.features
    const mod=actor.abilityMods?.str ?? 0
    const strength=actor.strength ?? 10+2*mod
    const dex=features?.["second-story-work"] ? (actor.abilityMods?.dex ?? 0) : 0
    const athlete=features?.["remarkable-athlete"] ? mod : 0
    const scale=(enchanted ? 3 : 1)*(actor.srd?.wards?.striding ? 3 : 1)*(actor.srdWindStep ? 2 : 1)
    const high=Math.max(0,3+mod)
    const runUp=actor.srdRunUp?.position===actor.position ? actor.srdRunUp?.feet ?? 0 : 0
    const max=Math.max(0,(actor.speed ?? 30)*2)
    const limits={runUp,long:Math.min(max,Math.max(0,strength+dex+athlete)*scale),
        standing:Math.min(max,strength*scale/2),high:Math.min(max,(high+dex)*scale),vertical:Math.min(max,high*scale/2)}
    const grants=actor.srd?.origins?.rules
    if(grants?.jump){
        limits.standing=limits.long=Math.min(max,grants.jump[0].distance*scale)
        limits.vertical=limits.high=Math.min(max,15*scale)
    }else if(grants?.["rise-safe"]?.[0]?.cost===5){
        limits.standing=limits.long
        limits.vertical=limits.high
    }
    if(actor.leapBonus)for(const k of ["long","standing","high","vertical"])limits[k]=Math.min(max,limits[k]+actor.leapBonus)
    limits.key=[runUp,limits.long,limits.standing,limits.high,limits.vertical].join("/")
    return limits
}

export function running(node,profile) {
    let feet=0
    for (let n=node;n;n=n.parent) {
        if (n.teleport || n.terrain?.jump || n.terrain?.swim) return false
        if (!n.parent) return feet+profile.jump.runUp>=10-EPS
        if (n.p.levelId!==n.parent.p.levelId || n.p.elevation!==n.parent.p.elevation) return false
        feet+=n.cost/(n.terrain?.factor || 1)
        if (feet>=10-EPS) return true
    }
    return false
}

// A jump is a single edge. The route must contain a landing and the swept
// footprint must fit without opening doors or intersecting another token.
export function leap(grid,node,dx,dy,base,profile,terrain,travel,offer) {
    const max=running(node,profile) ? profile.jump.long : profile.jump.standing
    const diagonal=grid.type===1 && dx && dy
    const alternating=diagonal && (grid.diagonals===4 || grid.diagonals===5)
    const {p,d,opened}=node
    let prev={...p,x:p.x+dx,y:p.y+dy}
    for (let i=2;i*grid.feet<=max+EPS;i++) {
        const cost=diagonal ? grid.feet*diagonalCost(0,i,grid.diagonals,d) : i*base
        if (cost>max+EPS) break
        const dest={...p,x:p.x+dx*i,y:p.y+dy*i}
        const surface=terrain(dest,prev,opened)
        if (surface.kind==="pit") {prev=dest;continue}
        if (!Number.isFinite(surface.factor ?? surface) || surface.swim || surface.noJump) break
        if (surface.kind) { prev=dest; continue }
        if (surface===1 && travel(p,dest,opened,false)) {
            const nextD=alternating ? (d+i)%2 : d
            offer(dest,node,cost,nextD,null,false,{jump:true,diagonals:diagonal?i:0},opened)
        }
        break
    }
}
