import {lamp,lampActions} from "./lantern.mjs"
import {activityCosts} from "../combat/resources.mjs"
import {antimagicAt,outlined,registerFields} from "../scene/space-guards.mjs"
import {applyCondition,attach,canSee,detach,effect,has,nearby,srdCanTarget} from "./core.mjs"
import {recognize} from "./detection.mjs"
import {freeHand,refreshHands} from "./objects.mjs"

export const dust="dust-of-disappearance",gem="gem-of-seeing"

export function visionItem(item,id,doc,rows,add) {
    const key=id==="cGUPm15mLfhGDz2b" ? dust : id==="7FLs8qIGdOFnz9oL" ? lamp : gem
    const s=item.system,sourceId=item.id??item._id
    if (!sourceId || s.source?.rules!=="2014" || item.type!=="consumable" ||
        s.type?.value!=="trinket" || s.identifier!==key || s.magicAvailable===false || key===gem && !s.attuned) return
    const a=rows(s.activities).find(a=>(a.id??a._id)==="dnd5eactivity000")
    if (!a || a.disabled || a.type!=="utility" || a.activation?.type!=="action" ||
        +(a.activation.value??1)!==1 || a.duration?.concentration || a.uses?.max) return
    const prices=rows(a.consumption?.targets)
    if (prices.some(t=>t.type!=="itemUses" || t.target && t.target!==sourceId)) return
    const costs=activityCosts(item,a,doc,prices,x=>x)
    const [price]=costs
    if (costs.length!==1 || price.error || price.key!=="uses:"+sourceId || !Number.isInteger(price.cost) ||
        !(price.cost>0 && +s.uses?.max>0)) return
    if (key===lamp) return lampActions(item,a,costs,add)
    const field=key===dust ? a.target?.template : a.range
    const range=Number(key===dust?field?.size:field?.value)
    if (field?.units!=="ft" || !(range>0 && Number.isFinite(range))) return
    const srd={key,visionItem:true,activeItem:true,magical:true,commandWord:key===gem}
    if (key===dust) {
        if (field.type!=="radius" || !s.uses.autoDestroy || +s.uses.max!==1) return
        price.key="quantity:"+sourceId
        const used=s.uses.value==null ? Number(s.uses.spent??0) : 1-Number(s.uses.value)
        if (!Number.isSafeInteger(used) || used<0) return
        price.remaining=Number(s.quantity??1)-used
        if (!Number.isSafeInteger(price.remaining) || price.remaining<price.cost) return
    } else {
        srd.rounds=Number(a.duration?.value)*({round:1,minute:10,hour:600})[a.duration?.units]
        if (!Number.isSafeInteger(srd.rounds) || srd.rounds<=0) return
    }
    add({id:sourceId+":"+key,sourceId,sourceName:item.name,name:item.name,img:item.img,sourceUuid:item.uuid??"",
        type:"srd",tags:["magicItem"],targetMode:"self",actionSlot:"action",costs,srd,range})
}

export function visionTargets({actor,action}) {
    if (!freeHand(actor) || actor.srdIsolated || action.srd.key===gem && actor.srdViewing) return []
    return [actor]
}

// Read a single shared base while true seeing from a spell and a gem overlap.
// Restoring an older snapshot on each detach would erase the other source.
export function refreshSight(t) {
    if (t.srdBaseSight==null) return
    const spell=effect(t,"true-seeing")
    const stone=t.srdViewing
    const next=Math.max(t.srdBaseSight,spell?120:0,stone && !t.srdMobilityBlocked ? stone.action.range : 0)
    if (t.senses?.truesight!==next) t.senses={...t.senses,truesight:next}
    if (!spell && !stone) delete t.srdBaseSight
}

export function rebaseSight(t) {
    if (t.srdBaseSight==null) return
    t.srdBaseSight=t.senses?.truesight ?? 0
    refreshSight(t)
}

export function trueSight(ctx,t,entry) {
    t.srdBaseSight??=t.senses?.truesight ?? 0
    const prior=entry.onDetach
    entry.onDetach=(turn,e)=>{
        prior?.(turn,e)
        refreshSight(t)
        turn.state.visibilityDirty=true
    }
    refreshSight(t)
    ctx.state.visibilityDirty=true
    recognize(ctx,t)
}

function look(ctx) {
    const {actor,action,state}=ctx
    const stone={sourceId:action.sourceId,name:action.name,weight:0,metal:false,magical:true}
    ;(actor.srd.heldObjects??=[]).push(stone)
    refreshHands(actor)
    const viewers=state.mobilityUsers??=new Set()
    const tracked=viewers.has(actor)
    viewers.add(actor)
    const entry=actor.srdViewing=attach(ctx,actor,{remaining:action.srd.rounds,onDetach(){
        actor.srd.heldObjects=actor.srd.heldObjects.filter(o=>o!==stone)
        refreshHands(actor)
        delete actor.srdViewing
        if (!tracked) viewers.delete(actor)
    }})
    trueSight(ctx,actor,entry)
}

function coat(ctx,t,remaining,object=false) {
    const {state,actor,action}=ctx
    if (t.dead || t.excluded || t.srdIsolated || t.srdBanished || t.destroyed || t.srdAnimated ||
        !srdCanTarget(actor,t,action) || !nearby(ctx,actor,t,action.range) || antimagicAt(state,t)) return
    const prior=effect(t,dust)
    if (prior && prior.remaining>=remaining) return
    if (prior) detach(ctx,prior)
    if (object) {
        registerFields(state,[t])
        t.conditions=[...t.conditions??[],{id:"invisible",magical:true,sourceCombatantId:actor.id,sourceActionId:action.id}]
    } else if (!applyCondition(ctx,t,"invisible")) return
    t.srdDust=attach(ctx,t,{condition:"invisible",remaining,keepDeadline:true,onDetach(_,entry){
        delete t.srdDust
        const owner=entry.dustCarrier
        if (owner?.srdDustGear?.delete(t.sourceId) && !owner.srdDustGear.size) delete owner.srdDustGear
    }})
}

export function activateVision(ctx) {
    if (ctx.action.srd.key===gem) return look(ctx)
    const remaining=ctx.roller.roll("2d4")*10
    for (const t of ctx.state.combatants) coat(ctx,t,remaining)
    for (const o of ctx.state.srdObjects??[]) if (o.position) coat(ctx,o,remaining,true)
    ctx.state.visibilityDirty=true
}

function sightValue(ctx,score) {
    const {actor,state,action}=ctx
    if (actor.senses?.truesight>=action.range || has(actor,"blinded") || actor.sight?.visionMode==="blindness") return 0
    let viewer
    const lost=state.turn?.actor===actor ? state.turn.lostSight : null
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || !t.engaged || t.dead || !t.currentHP ||
            t.hidden || t.srdIsolated || t.excluded || canSee(ctx,actor,t)) continue
        const last=actor.memory?.get(t.id) ?? lost?.get(t.id)
        const contact=state.world?.canSense?.(actor,t) ? t :
            last?.position && {position:last.position,size:last.size,invisible:true}
        if (!contact || ctx.sim.distance(state,actor,contact)>action.range) continue
        viewer??={...actor,senses:{...actor.senses,truesight:action.range}}
        if (canSee(ctx,viewer,contact)) return score
    }
    return 0
}

export function visionScore(ctx,score) {
    const {actor,state,action}=ctx
    if (action.srd.key===gem) return sightValue(ctx,score)
    if (state.round>=state.options.maxRounds) return 0
    const friends=[],enemies=[]
    for(const t of state.combatants) {
        if (t.excluded || t.team==="neutral" || t.dead || !t.currentHP || !t.engaged || t.hidden ||
            t!==actor && !canSee(ctx,actor,t)) continue
        if (t.team!==actor.team) enemies.push(t)
        else if (!outlined(t) && !t.invisible && !has(t,"invisible") && !t.conditionImmunities.includes("invisible") &&
            nearby(ctx,actor,t,action.range) && !antimagicAt(state,t)) friends.push(t)
    }
    if (!friends.length || !enemies.length) return 0
    const hidden=enemy=>!outlined(enemy) && !has(enemy,"invisible") && !enemy.invisible &&
        nearby(ctx,actor,enemy,action.range) && !antimagicAt(state,enemy)
    if (enemies.some(hidden)) return 0
    let value=0
    for(const t of friends) {
        let invisible
        if (enemies.some(e=>canSee(ctx,e,t) && !canSee(ctx,e,invisible??={...t,invisible:true}))) value+=score
        if (value>=score*4) break
    }
    return value
}
