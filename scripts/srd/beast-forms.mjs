import {body,hitsBody} from "../scene/geometry.mjs"
import {profileFor,summonIndex} from "./summon-catalog.mjs"
import {challengeRating,keyOf} from "./core.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {fitsLevel,rings,shapePlacement} from "./summon-placement.mjs"

const keys=new Set(["wild-shape","polymorph","true-polymorph","shapechange","animal-shapes","giant-insect"])
export const beastForm=key=>keys.has(key)
export const beastOptions=Object.freeze(summonIndex.filter(p=>p.kind==="beast"))
const own=x=>typeof x==="string" && profileFor(x)?.kind==="beast"
export const validKnown=v=>v==null || Array.isArray(v) && v.every(own)
export const validBeast=v=>v==null || own(v)
export const druidLevel=t=>t.srd?.classes?.druid ?? (t.srd?.origins?.rules?.["wild-shape"] ?
    (t.level>=16?8:t.level>=12?4:2) : Object.keys(t.srd?.classes ?? {}).length ? 0 : t.level ?? 0)

export function eligibleForm(key,t,p) {
    if (p?.kind!=="beast") return false
    if (key==="wild-shape") {
        const n=druidLevel(t)
        if (n<2 || p.cr>(n>=8 ? 1 : n>=4 ? .5 : .25) || n<8 && p.fly || n<4 && p.swim) return false
        const seen=t.srd?.seenBeasts
        return seen==null || Array.isArray(seen) && seen.some(k=>profileFor(k)===p)
    }
    if (key==="animal-shapes") return p.rank<=3 && p.cr<=4
    if (key==="shapechange") return p.cr<=t.level
    if (key==="giant-insect") return p.key===giant.get(t.srd?.species) && individualInsect(t)
    return p.cr<=challengeRating(t.cr==="" || t.cr==null ? t.level : t.cr)
}

export const insectLimit=Object.freeze({spider:3,centipede:10,wasp:5,scorpion:1})
const giant=new Map(Object.keys(insectLimit).map(k=>[k,"giant-"+k]))
export const giantType=key=>key?.startsWith("giant-") && giant.has(key.slice(6))
export const validGiant=v=>v==null || typeof v==="string" && giantType(profileFor(v)?.key)
export const individualInsect=t=>t.srd?.kind==="beast" && !t.srd.swarm && giant.has(t.srd.species)

function ordinaryChoice(key,t,wet) {
    if (key==="giant-insect") return giant.get(t.srd?.species)
    if (key==="animal-shapes") return wet ? "giant-octopus" : "brown-bear"
    if (key==="wild-shape") {
        const n=druidLevel(t)
        if (wet && n>=4) return n>=8 ? "giant-octopus" : "reef-shark"
        return n>=8 ? "brown-bear" : n>=4 ? "black-bear" : "wolf"
    }
    const cr=challengeRating(key==="shapechange" || t.cr==="" || t.cr==null ? t.level : t.cr)
    if (wet) return cr>=5 ? "giant-shark" : cr>=2 ? "hunter-shark" : cr>=1 ? "giant-octopus" :
        cr>=.5 ? "reef-shark" : cr>=.25 ? "giant-frog" : cr>=.125 ? "giant-crab" : "crab"
    return cr>=7 ? "giant-ape" : cr>=2 ? "giant-elk" : cr>=1 ? "brown-bear" :
        cr>=.5 ? "black-bear" : cr>=.25 ? "wolf" : cr>=.125 ? "mastiff" : "baboon"
}

export function memberForm(srd,t) {
    const map=srd?.formProfiles
    if (map) for (const id of [t.tokenId,t.id,t.baseId]) {
        if (id!=null && Object.hasOwn(map,id)) return map[id]
    }
}
export function chosenForm(ctx,t) {
    const key=ctx.key ?? keyOf(ctx.action)
    const srd=ctx.action.srd
    const forced=key==="animal-shapes" ? memberForm(srd,t) ?? srd.formProfile : srd.formProfile
    if (forced!=null) {
        const p=profileFor(forced)
        return eligibleForm(key,t,p) ? p : undefined
    }
    if (key==="polymorph" && t.team!==ctx.actor.team) return profileFor("frog")
    const wet=ctx.state.world?.hasWater && !!ctx.state.world.waterAt(t)?.full
    const preferred=profileFor(ordinaryChoice(key,t,wet))
    if (eligibleForm(key,t,preferred)) return preferred
    // Only inspect a restricted list supplied with this actor. Normal AI
    // decisions never build a roster of 88 alternative creature models.
    if (key!=="wild-shape" || !Array.isArray(t.srd?.seenBeasts)) return
    let best=-1,choice
    for (const k of t.srd.seenBeasts) {
        const p=profileFor(k)
        if (!eligibleForm(key,t,p) || p.waterOnly && !wet) continue
        const score=(wet && p.swim ? 500 : 0)+(p.canFight ? 200 : 0)+100*p.cr+p.hp
        if (score>best) {best=score;choice=p}
    }
    return choice
}

// Preselect candidates by volume. Forms in this catalogue have square
// footprints with matching depth. A failed placement rules out that size.
const alternatives=[2,1,.5].map(width=>{
    const byPower=beastOptions.filter(p=>p.canFight && p.width===width && p.height===width && p.depth===width)
        .sort((a,b)=>b.cr-a.cr || b.hp-a.hp)
    return {width,land:byPower.filter(p=>!p.waterOnly),water:byPower.filter(p=>p.swim)}
})
export function smallerBody(ctx,t,preferred) {
    const key=ctx.key ?? keyOf(ctx.action)
    if (ctx.action.srd.formProfile!=null || (key!=="wild-shape" && key!=="polymorph") ||
        t.team!==ctx.actor.team) return
    const rescue=key==="polymorph"
    if (rescue && (ctx.actor.concentration || t.currentHP>t.maxHP/2)) return
    const wet=ctx.state.world?.hasWater && ctx.state.world.waterAt(t)?.full
    for (const group of alternatives) {
        if (group.width>=preferred.width) continue
        const form=(wet ? group.water : group.land).find(p=>(!rescue || p.hp>t.currentHP) && eligibleForm(key,t,p))
        if (!form) continue
        const position=formPosition(ctx.state,t,form)
        if (position) return {form,position}
    }
}

// Growth may occupy any footprint containing the old space. No free
// movement, and no shift to the far side of a wall or another creature.
export function formPosition(state,t,p,occupants=state.combatants) {
    const pos=t.position
    if (!pos) return
    const shape={id:t.id,team:t.team,size:{width:p.width,height:p.height},depth:p.depth,creatureType:p.kind,etherealPlane:ethereal(t)}
    if (!fitsLevel(state,shape,pos)) return
    // Legacy encounters can start with stacked tokens. A body wholly
    // contained in its prior volume cannot introduce a new obstruction.
    if (p.width<=t.size.width && p.height<=t.size.height && p.depth<=(t.depth ?? 1)) return pos
    const places=shapePlacement(state,shape,occupants)
    if (places(pos)) return pos
    const dx=p.width-t.size.width,dy=p.height-t.size.height
    for(let y=0;y<=dy;y++) for(let x=0;x<=dx;x++) {
        if (!x && !y) continue
        const candidate={...pos,x:pos.x-x,y:pos.y-y}
        if (places(candidate)) return candidate
    }
}

function restoredVolume(t,volume) {
    return {id:t.id,team:t.team,tokenId:t.tokenId,position:t.position,etherealPlane:ethereal(t),
        size:volume.size,depth:volume.depth,creatureType:volume.creatureType}
}

// The body is restored even on a failed concentration save. Unlike re-entry
// from the Ethereal Plane the smaller body cannot pass through solid matter.
export function returnPosition(state,t,original,small=t) {
    const shape=restoredVolume(t,original)
    const p=t.position
    if (!p || !fitsLevel(state,shape,p)) return
    const grid=state.world?.grid ?? {type:1,feet:5}
    const place=shapePlacement(state,shape,state.combatants)
    if (place(p)) return p
    const clear=state.world?.forcedMovement({...shape,size:small.size,depth:small.depth},state.combatants)
    for (const pos of rings(grid,p,16)) {
        if ((pos.x!==p.x || pos.y!==p.y) && place(pos) && (!clear || clear(pos))) return pos
    }
}

export function restoreVolume(state,t,p) {
    if (!t.position || t.dead || t.srdIsolated ||
        p.width>=t.size.width && p.height>=t.size.height && p.depth>=t.depth) return
    const size={width:p.width,height:p.height}
    const position=returnPosition(state,t,t,{size,depth:p.depth})
    if (position) {
        t.position=position
        return
    }
    t.srdTight={size:t.size,depth:t.depth,creatureType:t.creatureType}
    t.size=size
    t.depth=p.depth
    state.warnings.push(t.name+" — нет места для прежнего размера. До выхода сохраняется занимаемая область меньшего тела.")
}

export function expandBody(state,t) {
    const shape=restoredVolume(t,t.srdTight)
    if (!shape.position || !fitsLevel(state,shape,shape.position) ||
        !shapePlacement(state,shape,state.combatants)(shape.position)) return
    t.size=shape.size
    t.depth=shape.depth
    delete t.srdTight
    state.visibilityDirty=true
}

export const validFormTarget=v=>v==null || v==="ally" || v==="enemy"
export function polymorphGroup(ctx,candidates) {
    const {actor,action}=ctx
    const {formTarget,metamagic,formProfile}=action.srd
    if (!validFormTarget(formTarget)) return []
    const foes=[],friends=[]
    for(const t of candidates) (t.team===actor.team ? friends : foes).push(t)
    friends.sort((a,b)=>a.currentHP/a.maxHP-b.currentHP/b.maxHP)
    const twin=metamagic==="twinned-spell"
    const hostile=formTarget==="enemy" || formTarget==null && !formProfile && (
        foes.length>(twin?2:1) &&
        (!friends.length || friends[0].currentHP>friends[0].maxHP/2))
    if (!hostile && metamagic==="heightened-spell") return []
    const targets=hostile ? foes.sort((a,b)=>b.currentHP-a.currentHP) : friends
    return twin ? reserveBodies(ctx,targets,2) : targets
}

// Preserve harmless forms while a dangerous opponent is in reach. Keep the
// only available target for attacks when the rest have fallen or escaped.
export function preferThreats(state,targets) {
    if (!state.srdHarmless?.size || targets.length<2) return targets
    const dangerous=targets.filter(t=>!state.srdHarmless.has(t))
    return dangerous.length ? dangerous : targets
}

// Plans already exclude existing occupants. Only re-run a placement when
// a previous recipient grew into a square needed by this one.
export function reserveBodies(ctx,targets,limit=Infinity) {
    if (targets.length<2) return limit===2 ? [] : targets
    const {formPlans,state}=ctx
    const picked=[],reserved=[]
    const grid=state.world?.grid ?? {type:1,feet:5}
    for (const t of targets) {
        const plan=formPlans.get(t)
        if (!plan) continue
        const {form}=plan
        const shape={position:plan.position,depth:form.depth,size:{width:form.width,height:form.height},
            team:t.team,id:t.id,etherealPlane:ethereal(t)}
        let volume=body(grid,shape)
        if (reserved.some(r=>r.shape.etherealPlane===shape.etherealPlane && hitsBody(volume,volume,r.volume))) {
            const position=formPosition(state,t,form,state.combatants.concat(reserved.map(r=>r.shape)))
            if (!position) continue
            plan.position=shape.position=position
            volume=body(grid,shape)
        }
        reserved.push({volume,shape})
        picked.push(t)
        if (picked.length===limit) break
    }
    return limit===2 && picked.length!==2 ? [] : picked
}
