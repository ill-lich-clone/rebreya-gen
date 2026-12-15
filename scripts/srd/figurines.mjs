import {ethereal} from "../scene/space-guards.mjs"
import {nearby} from "./core.mjs"
import {dropObject} from "./objects.mjs"

// A figure is a fixed creature, not an entry in a random spell table.
export function figureData(d,document,activity) {
    const {range,duration,consumption}=activity
    const cost=consumption?.targets?.[0]
    if (range?.units!=="ft" || Number(range.value)!==d.range ||
        duration?.units!=="hour" || Number(duration.value)*600!==d.rounds || duration.concentration ||
        consumption?.targets?.length!==1 || cost.type!=="itemUses" || cost.target || Number(cost.value)!==1) return
    if (d.pair) return {figurines:1}
    if (!d.defendOnly) return {}
    const alignment=String(document.system?.details?.alignment??"").trim()
    return {goodAlignment:/^(?:[lnc]g|[знихк]д)$|(?:^|[\s-])(?:good|добр(?:ый|ая|ое|ые))(?=$|[\s-])/i.test(alignment)}
}

export function figureAvailable({actor,action,state},d) {
    if (actor.srdDropped?.has(action.sourceId)) return false
    // A pair has a shared counter but two physical figures. A returned
    // lion on the floor cannot consume the other lion's place in the bag.
    if (!d.pair) return true
    let spare=2
    for (const o of state.srdObjects??[]) if (o.ownerId===actor.id && o.pairId===action.sourceId) --spare
    for (const e of actor.srdFollowers??[]) if (!e.removed && e.action.sourceId===action.sourceId) --spare
    return spare>=(action.srd.figurines??1)
}

export function figureBody(npc,d) {
    if (d.onyx) {
        npc.srd.intelligence=8
        npc.abilityMods.int=npc.saveBonuses.int=-1
        npc.senses.darkvision=npc.senses.seeInvisibility=60
    }
    if (d.pacifist) npc.actions=[]
}

export function planRecall(ctx) {
    const {actor,action}=ctx
    if (!actor.srdFollowers || action.actionSlot!=="action" || !action.srd.follow ||
        !action.srd.commandWord || action.costs?.length) return
    for (const entry of actor.srdFollowers) {
        const t=entry.target
        if (entry.follow===action && entry.key===action.srd.key && entry.action.sourceId===action.sourceId &&
            !entry.removed && !entry.disobedient && t.currentHP>0 && !t.dead && !t.srdBanished &&
            ethereal(actor)===ethereal(t) && nearby(ctx,actor,t,5)) return {recall:entry}
    }
}

function returnFigure({state,sim},{actor,target,item}) {
    item.position={...target.position}
    ;(state.srdObjects??=[]).push(item)
    sim.emit(state,"dropItem",actor,{itemId:item.sourceId,name:item.name})
}

export function bindFigure(ctx,d) {
    const {actor,action}=ctx
    const disobedient=!!action.srd.goodAlignment && ctx.state.summonRng()<.1
    if (disobedient) ctx.sim.log(ctx.state,actor.name+" · Обсидиановый скакун не подчинился")
    return target=>{
        // Reserve the actual item until the body returns. Keep the pair's
        // shared actions on the owner and reserve its two halves separately.
        const sourceId=d.pair ? "lion:"+target.id : action.sourceId
        const name=d.pair ? "Золотой лев" : d.label
        const item=dropObject(ctx,actor,{sourceId,name,magical:true,weight:1,
            ...(d.pair && {pairId:action.sourceId})},actor,{reserve:true})
        const entry={expireOnTarget:true,mental:d.mental,defensive:true,defendOnly:d.defendOnly,
            disobedient,item,onReturn:returnFigure}
        if (!disobedient) {
            entry.follow=new action.constructor({id:action.id+"-recall-"+target.id,sourceId:action.sourceId,
                sourceUuid:action.sourceUuid,name:name+" · Вернуть статуэтку",type:"srd",tags:["magicItem"],
                range:5,actionSlot:"action",srd:{key:d.key,device:true,follow:true,recall:true,commandWord:true}})
            actor.actions.push(entry.follow)
        }
        return entry
    }
}
