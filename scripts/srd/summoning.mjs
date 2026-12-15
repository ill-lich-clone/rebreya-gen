import {initialSummonHP} from "../origins/summoner.mjs"
import {validFixedSummon} from "../combat/monster-origin.mjs"
import {deviceSummon,legalDevice,planDevice,resolveDevice} from "./summon-devices.mjs"
import {animated,legalAnimation,planAnimation,resolveAnimation} from "./animation.mjs"
import {enterGroup} from "../combat/summon-turns.mjs"
import {profileFor,summonIndex,instantiate} from "./summon-catalog.mjs"
import {elements,findSpaces} from "./summon-placement.mjs"
import {keyOf} from "./core.mjs"
import {bindGroup} from "./summon-control.mjs"

const groups=new Map([
    ["conjure-animals",["beast",3]],
    ["conjure-woodland-beings",["fey",4]],
    ["conjure-minor-elementals",["elemental",4]]
])
const kinds=new Map([
    ["conjure-elemental","elemental"],["conjure-celestial","celestial"],["conjure-fey","fey"]
])
const affinity={
    "air-elemental":"air","invisible-stalker":"air","earth-elemental":"earth",
    "water-elemental":"water","fire-elemental":"fire",xorn:"earth",gargoyle:"earth",
    "azer-sentinel":"fire",salamander:"fire",magmin:"fire","ice-mephit":"water",
    "steam-mephit":"water","magma-mephit":"fire","dust-mephit":"air"
}
export const isCalling=key=>groups.has(key) || kinds.has(key) || animated(key) || deviceSummon(key)
const pick=(a,rng)=>a.length===1 ? a[0] : a[Math.min(a.length-1,Math.floor(rng()*a.length))]

function choices(key,slot,requested) {
    const group=groups.get(key)
    if (!group) {
        const limit=key==="conjure-celestial" ? slot>=9?5:4 : slot
        return requested!=null && requested!==1?[]:[{count:1,limit,kind:kinds.get(key)}]
    }
    const [kind,base]=group
    const times=1+Math.floor(Math.max(0,Math.min(slot,9)-base)/2)
    return [1,2,4,8].filter(n=>requested==null || requested===n)
        .map(n=>({count:n*times,limit:2/n,kind}))
}

// Only enumerate the bestiary for an expanded summon card. Runtime
// placement still checks the current terrain and available footprint.
export function callOptions(key,slot,count,element) {
    if (!groups.has(key) && !kinds.has(key)) return
    const tiers=choices(key,slot)
    const legal=count==null?tiers:choices(key,slot,count)
    const profiles=summonIndex.filter(p=>legal.some(c=>p.cr<=c.limit &&
        (p.kind===c.kind || key==="conjure-fey" && p.kind==="beast")) &&
        (key!=="conjure-elemental" || affinity[p.key] && (!element || affinity[p.key]===element)))
    return {groups:groups.has(key) ? tiers.map(c=>({...c,base:2/c.limit})) : [],profiles}
}

// Revalidate a worker result against its owner's declared source.
export function legalSummon(row,owner,p) {
    const {summonSource:key,summonSlot:slot}=row
    if (deviceSummon(key)) return legalDevice(row,owner,p)
    if (animated(key) || key==="finger-of-death") return legalAnimation(row,owner,p)
    if (!p || !owner || !Number.isInteger(slot) || slot<1 || slot>9 ||
        !Number.isFinite(row.initiative) || row.initialHP!==initialSummonHP(owner,row,p) || !isCalling(key)) return false
    return owner.summoning?.find(a=>a.id===row.summonAction && a.srd.key===key && validFixedSummon(a) && slot>=a.spellLevel &&
        (a.consumesSpellSlot || slot===(a.srd.level || a.spellLevel)) &&
        (a.srd.summonProfile==null || profileFor(a.srd.summonProfile)===p) &&
        (!a.srd.summonElement || affinity[p.key]===a.srd.summonElement) &&
        choices(key,slot,a.srd.summonCount).some(c=>row.summonSize<=c.count && p.cr<=c.limit && (p.kind===c.kind || key==="conjure-fey" && p.kind==="beast")))
}

// Validation is deterministic. Profiles sharing a footprint reuse the first
// legal position and search cursor. Only the chosen group fills the rest.
export function planCall(ctx,anchor) {
    const {actor,action,sim}=ctx
    const key=keyOf(action)
    if (deviceSummon(key)) return planDevice(ctx,key,anchor)
    if (!validFixedSummon(action)) return
    const selected=action.srd.summonProfile
    const forced=profileFor(selected)
    if (!anchor?.position || !actor.position || selected!=null && !forced) return
    const slot=ctx.prepaid?.slot ?? sim.effectiveSlot(actor,action) ?? action.spellLevel
    if (animated(key)) return planAnimation(ctx,key,slot,anchor)
    const tiers=choices(key,slot,action.srd.summonCount)
    const media=key==="conjure-elemental" && elements(ctx,action.srd.summonElement || affinity[forced?.key])
    const pool=forced?[forced]:summonIndex
    const space=new Map()
    const options=[]
    for(const {count,limit,kind} of tiers) {
        const possible=[]
        let max=0
        for(const p of pool) {
            if (p.cr>limit || !p.canFight && !forced ||
                p.kind!==kind && !(key==="conjure-fey" && p.kind==="beast")) continue
            const element=media && affinity[p.key]
            if (media && (!element || !media.has(element) ||
                action.srd.summonElement && action.srd.summonElement!==element)) continue
            const shape=[p.width,p.height,p.depth,p.waterOnly,element].join("/")
            if (!space.has(shape)) space.set(shape,findSpaces(ctx,anchor,p,element,
                element ? media.get(element) : null))
            const place=space.get(shape)
            if (!place) continue
            max=Math.max(max,p.cr)
            possible.push({profile:p,place})
        }
        // Use the upper half of available ratings for a combat order.
        // A specified legal creature remains legal at any lower rating.
        if (possible.length) options.push({count,possible:possible.filter(v=>v.profile.cr>=max/2)})
    }
    if (options.length) return {key,slot,options}
}

export function resolveCall(ctx) {
    const {actor,sim,state,key,summonPlan}=ctx
    if (deviceSummon(key)) return resolveDevice(ctx)
    if (animated(key)) return resolveAnimation(ctx)
    const {count,possible}=pick(summonPlan.options,state.summonRng)
    const {profile,place}=pick(possible,state.summonRng)
    const positions=place(count)
    const members=positions.map((position,i)=>{
        const npc=instantiate(actor.constructor,profile,actor.id+"-summon-"+(state.combatants.length+i),actor.team)
        npc.position=position
        npc.flying=!npc.movement.walk && npc.movement.fly>0
        npc.srdCalledFromBeyond=true
        if (key==="conjure-fey") npc.srd.kind=npc.creatureType="fey"
        if (key==="conjure-animals") npc.srd.feySpirit=true
        return npc
    })
    enterGroup(sim,state,actor,ctx.roller,members,{key,slot:ctx.slot,action:ctx.action,count})
    bindGroup(ctx,members)
    sim.log(state,actor.name+" — "+ctx.action.name+" · "+profile.name+" × "+positions.length+
        (positions.length===count ? "" : " из "+count))
}
