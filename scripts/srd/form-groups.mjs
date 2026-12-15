import {commandInsect,releaseInsect} from "./giant-insect.mjs"
import {eligibleForm,formPosition,memberForm,reserveBodies} from "./beast-forms.mjs"
import {profileFor} from "./summon-catalog.mjs"
import {blockedByMoon} from "./moving-fields.mjs"

// Each body owns its own duration and saved sheet. The group owns only the
// ongoing command. It can outlast the caster's *body*, never concentration.
function install(group) {
    const {actor,follow}=group
    if (!actor.actions.includes(follow)) actor.actions.push(follow)
}

export function joinShapes(ctx,entry) {
    const {actor,action,state}=ctx
    if (!ctx.shapeGroup) {
        const insect=ctx.key==="giant-insect"
        const key=insect?"dismiss-giant-insect":"change-animal-shapes"
        const follow=new action.constructor({id:entry.id+"-change",name:insect?"Гигантское насекомое · Вернуть облик":"Превращение в животных · Сменить облик",
            type:"srd",actionSlot:"action",tags:["repeat",key],srd:{key,link:entry.id,follow:true}})
        actor.srdShapeGroup=ctx.shapeGroup={actor,key:ctx.key,follow,entries:new Set(),turn:state.srdTurn??0}
    }
    const group=entry.shapeGroup=ctx.shapeGroup
    group.entries.add(entry)
    if (entry.key==="giant-insect") commandInsect(entry)
    install(group)
}

export function leaveShapes(entry) {
    const group=entry.shapeGroup
    if (!group) return
    const {actor,follow,entries}=group
    entries.delete(entry)
    if (entry.key==="giant-insect") releaseInsect(entry)
    if (entries.size) {
        if (entry.target===actor) install(group)
        return
    }
    delete actor.srdShapeGroup
    const remove=actions=>{
        const index=actions.indexOf(follow)
        if (index>=0) actions.splice(index,1)
    }
    remove(actor.actions)
    for (const saved of actor.srdEffects??[]) if (saved.original?.actions) remove(saved.original.actions)
}

export function changedShapes(ctx) {
    const {state,actor,action}=ctx
    const group=actor.srdShapeGroup
    if (!group || group.follow!==action || group.turn===(state.srdTurn??0)) return []
    const candidates=[]
    for (const entry of group.entries) {
        const {target:t,profile}=entry
        if (entry.removed || t.dead || t.currentHP<=0 || t.srdIsolated || t.srdTight ||
            entry.concentrationId!==actor.concentration?.id || !t.position) continue
        const pick=memberForm(action.srd,t) ?? action.srd.formProfile
        if (!pick && (action.srd.formProfiles || t.currentHP>t.maxHP/2)) continue
        if (blockedByMoon(state,t)) continue
        const wet=state.world?.hasWater && state.world.waterAt(t)?.full
        const choices=wet ? ["giant-octopus","hunter-shark"] : ["giant-scorpion","saber-toothed-tiger"]
        const form=profileFor(pick ?? (profile===choices[0] ? choices[1] : choices[0]))
        if (form?.key===profile || !eligibleForm("animal-shapes",t,form)) continue
        const position=formPosition(state,t,form)
        if (!position) continue
        ;(ctx.formPlans??=new Map()).set(t,{form,position,entry})
        candidates.push(t)
    }
    return reserveBodies(ctx,candidates)
}

export function changedBody(ctx,entry) {
    const group=entry.shapeGroup
    group.turn=ctx.state.srdTurn??0
    if (entry.target===group.actor) install(group)
}
