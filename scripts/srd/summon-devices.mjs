import {initialSummonHP} from "../origins/summoner.mjs"
import {legalItemSummon,planSummoningItem,resolveSummoningItem} from "./summon-items.mjs"
import {summoningItem} from "./summon-item-sources.mjs"
import {transferLight} from "./light-sources.mjs"
import {activityCosts} from "../combat/resources.mjs"
import {enterGroup} from "../combat/summon-turns.mjs"
import {detach} from "./core.mjs"
import {dropObject} from "./objects.mjs"
import {instantiate,profileFor} from "./summon-catalog.mjs"
import {bindGroup} from "./summon-control.mjs"
import {findSpaces} from "./summon-placement.mjs"

const staff="staff-of-the-python",ring="ring-of-djinni-summoning"
const devices=new Map([
    ["MOeFq5MLAQzVQC7z",{key:staff,type:"weapon",actor:"NpvwE1feOHyEqAbP",range:10,requires:["cleric","druid","warlock"]}],
    ["hdlBOEbEjiwUjTW5",{key:ring,type:"equipment",actor:"5P1VGAZQwOilwZQf",range:120,requires:"any"}]
])
export const summoningDevices=Array.from(devices,([id,data])=>[id,data.requires])
const byKey=new Map(Array.from(devices.values(),v=>[v.key,v]))
export const deviceSummon=key=>byKey.has(key) || !!summoningItem(key)

export function deviceAction(id,document,item,activities,add) {
    const data=devices.get(id)
    if (!data) return false
    if (!item.system.attuned || item.system.magicAvailable===false || item.type!==data.type) return true
    const {key,range}=data, profile=profileFor(data.actor)
    const activity=activities.find(a=>a.type==="summon" && !a.disabled && a.activation?.type==="action" &&
        a.profiles?.length===1 && a.profiles[0].uuid===profile?.uuid)
    if (!activity || !profile) return true
    const sourceId=item.id ?? item._id
    const targets=activity.consumption?.targets ?? []
    const costs=activityCosts(item,activity,document,
        !targets.length && key===ring?[{type:"itemUses",value:1}]:targets,s=>s)
    if (key===ring && (costs.length!==1 || costs[0].key!=="uses:"+sourceId || costs[0].cost!==1)) return true
    add({id:sourceId+"-"+(activity.id ?? activity._id),sourceId,sourceUuid:item.uuid,sourceName:item.name,
        name:item.name,img:item.img,range,type:"srd",actionSlot:"action",tags:["magicItem"],costs,
        srd:{key,device:true,commandWord:true,concentration:key===ring,summonProfile:profile.uuid}})
    return true
}

export function legalDevice(row,owner,p) {
    const key=row.summonSource
    if (summoningItem(key)) return legalItemSummon(row,owner,p)
    if (!owner || !p || p.id!==byKey.get(key)?.actor || row.initialHP!==initialSummonHP(owner,row,p) || row.summonSlot!==0 ||
        row.summonSize!==1 || !Number.isFinite(row.initiative)) return false
    return owner.summoning?.find(a=>a.id===row.summonAction && a.srd.key===key && a.srd.summonProfile===p.uuid)
}

export function planDevice(ctx,key,anchor) {
    const d=summoningItem(key)
    if (d) return planSummoningItem(ctx,d,anchor)
    const {actor,action}=ctx
    const profile=profileFor(byKey.get(key).actor)
    if (action.srd.recall) {
        const recall=actor.srdFollowers && Array.from(actor.srdFollowers).find(e=>e.follow===action && e.key===staff &&
            e.target.currentHP>0 && !e.target.dead && !e.target.srdIsolated && !e.target.srdBanished)
        return recall && {recall}
    }
    if (profileFor(action.srd.summonProfile)!==profile || actor.srdDropped?.has(action.sourceId)) return
    const hand=key===staff && actor.srd?.heldObjects?.find(o=>o.sourceId===action.sourceId)
    if (key===staff && !hand) return
    const position=findSpaces(ctx,anchor,profile)?.(1)[0]
    return position && {position,profile,hand}
}

function onReturn(ctx,{actor,target,key,action,item}) {
    const {state,sim}=ctx
    const id=action.sourceId
    if (target.fellToZero || target.deathRound!=null) {
        const broken=key===staff ? (actor.srdDestroyed??=new Set()) : (actor.srdMundane??=new Set())
        broken.add(id)
        if (item) for (const e of state.srdZones ?? []) {
            if (e.anchor===target && e.heldId===item.sourceId) detach(ctx,e)
        }
        sim.emit(state,key===staff?"shatterStaff":"mundaneRing",actor,{itemId:id,action:action.name})
    } else if (item) {
        item.position={...target.position}
        ;(state.srdObjects??=[]).push(item)
        transferLight(ctx,target,item,item)
        sim.emit(state,"dropItem",actor,{itemId:id,name:item.name})
    }
}

export function resolveDevice(ctx) {
    if (ctx.summonPlan.d) return resolveSummoningItem(ctx)
    const {sim,state,actor,key,action,summonPlan:{recall,profile,position,hand}}=ctx
    if (recall) return detach(ctx,recall)
    const npc=instantiate(actor.constructor,profile,actor.id+"-summon-"+state.combatants.length,actor.team)
    npc.position=position
    const link={onReturn}
    if (hand) {
        link.item=dropObject(ctx,actor,hand,actor,{reserve:true})
        link.follow=new action.constructor({id:action.id+"-recall",sourceId:action.sourceId,sourceUuid:action.sourceUuid,
            name:action.name+" · Вернуть посох",type:"srd",tags:["magicItem"],actionSlot:"bonus",
            srd:{key,device:true,follow:true,recall:true,commandWord:true}})
        actor.actions.push(link.follow)
        link.remaining=Infinity
    } else npc.srdCalledFromBeyond=true
    enterGroup(sim,state,actor,ctx.roller,[npc],{key,slot:0,action,count:1})
    bindGroup(ctx,[npc],link)
    if (hand) transferLight(ctx,actor,npc,link.item)
}
