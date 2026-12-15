import {EPS} from "./geometry.mjs"

// A bridge only substitutes for the underlying surface. It is not an
// obstruction between two creatures walking across it.
export function onDeck(decks,p) {
    for (const deck of decks) {
        const {start,dx,dy,length2,halfWidth,rise,sections}=deck
        if (p.levelId!==start.levelId || rise || Math.abs(start.elevation-p.elevation)>EPS) continue
        const x=p.x-start.x,y=p.y-start.y
        const t=(dx*x+dy*y)/length2
        if (t<-EPS || t>1+EPS) continue
        if (Math.abs(dx*y-dy*x)/Math.sqrt(length2)+Math.max(p.w,p.h)>halfWidth+EPS) continue
        if (sections[Math.max(0,Math.min(sections.length-1,Math.floor(t*sections.length)))]?.hp>0) return true
    }
    return false
}

// Execute a ramp one physical step at a time. In the middle of an incline
// there is no adjacent floor at the same elevation to walk out onto.
export function rampSteps(decks,steps,p,profile) {
    if (profile.air || profile.ether || profile.aquaticOnly) return
    for (const {path,sections,halfWidth} of decks) {
        if (!path || Math.max(p.w,p.h)>halfWidth+EPS) continue
        const i=path.findIndex(a=>p.levelId===a.levelId && Math.abs(a.x-p.x)<EPS &&
            Math.abs(a.y-p.y)<EPS && Math.abs(a.elevation-p.elevation)<EPS)
        if (i<0) continue
        const last=path.length-1
        for (const j of [i-1,i+1]) {
            if (j<0 || j>last) continue
            const dest=path[j]
            const first=Math.floor(Math.min(i,j)*sections.length/last)
            const end=Math.ceil(Math.max(i,j)*sections.length/last)
            let intact=true
            for(let k=first;k<end;k++) if (!sections[k].hp) intact=false
            steps.push({x:dest.x-p.w,y:dest.y-p.h,elevation:dest.elevation,levelId:dest.levelId,
                ramp:true,blocked:!intact,cost:dest.cost,mandatory:i>0 && i<last})
        }
    }
}
