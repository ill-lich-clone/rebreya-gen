import {refreshMovement} from "./movement-effects.mjs"
// Exact 2014 item origins are resolved by the normal equipment importer.
const traits=new Map([
    ["KKWBLKQIWHtcpymp","silentSteps"],
    ["Aq1rhgcgFnwu2T4I","batStealth"],
    ["U4PI6l96QJUk6TGb","eagleEyes"]
])

const elf="Jvf1NWFxcjfHnMQ5",manta="hGrxC676XmlnS9y0"

export function stealthGear(actor,item,id,rows,add) {
    if (id===elf || id===manta) return addHood(actor,item,id,rows,add)
    const key=traits.get(id),s=item.system
    if (!key || key!=="silentSteps" && !s.attuned || s.type?.value!==(key==="eagleEyes"?"trinket":"clothing")) return
    ;(actor.srd.wards ??= {})[key]=true
}

export const quietSteps=t=>!!(t?.srdQuietStep && t.srd?.wards?.silentSteps)

export function stealthBenefit(actor,opts) {
    const wards=actor.srd?.wards
    return wards?.batStealth || opts.activity==="hide" && (wards?.elvenUp || quietSteps(actor))
}

function addHood(actor,item,id,rows,add) {
    const s=item.system
    const kind=id===elf?"elven":"manta"
    if (s.type?.value!=="clothing" || id===elf && !s.attuned) return
    const activity=rows(s.activities).find(a=>(a.id??a._id)==="dnd5eactivity000" && !a.disabled &&
        a.type==="utility" && a.activation?.type==="action" && Number(a.activation.value)===1 &&
        !rows(a.consumption?.targets).length && !a.uses?.max)
    const sourceId=item.id ?? item._id
    if (!activity || !sourceId) return
    const wards=actor.srd.wards ??= {}
    const hoodUp=item.flags?.["rebreya-gen"]?.hoodUp===true
    const prior=wards[kind+"Hood"]
    if (prior) {
        if (!hoodUp) return
        const i=actor.actions.findIndex(a=>a.sourceId===prior && a.srd?.key==="adjust-hood")
        if (i<0 || actor.actions[i].srd.hoodUp) return
        actor.actions.splice(i,1)
    }
    wards[kind+"Hood"]=sourceId
    add({id:sourceId+"-hood",sourceId,sourceUuid:item.uuid,sourceName:item.name,name:item.name+" — капюшон",
        type:"srd",actionSlot:"action",range:0,tags:["magicItem"],
        srd:{key:"adjust-hood",hood:kind,hoodUp}})
}

export function validHood(actor,action) {
    const {hood,hoodUp}=action.srd
    return (hood==="manta" || hood==="elven") && typeof hoodUp==="boolean" && !!action.sourceId &&
        actor.srd?.wards?.[hood+"Hood"]===action.sourceId && action.actionSlot==="action" &&
        action.type==="srd" && action.tags?.includes("magicItem")
}

export function toggleHood(actor,action) {
    const wards=actor.srd.wards, key=action.srd.hood+"Up"
    wards[key]=!wards[key]
    if (action.srd.hood==="manta") {
        refreshMovement(actor)
        if (wards.mantaUp && actor.srdBreath) delete actor.srdBreath
    }
}

export function prepareHoods(actor) {
    const wards=actor.srd?.wards
    if (!wards?.mantaHood && !wards?.elvenHood) return
    for (const a of actor.actions) {
        if (!a.executable || a.disabled || a.srd?.key!=="adjust-hood" || !a.srd.hoodUp ||
            wards[a.srd.hood+"Up"] || !validHood(actor,a)) continue
        toggleHood(actor,a)
    }
}

export function hoodScore({actor,action,sim,state}) {
    const kind=action.srd.hood
    if (actor.srd.wards[kind+"Up"] || !state.world) return 0
    if (kind==="manta") {
        const water=state.world.waterAt(actor)
        if (!water) return 0
        if (water.full && actor.srdBreath && actor.srdBreath.left<2) return 180
        return (actor.movement?.swim || 0)<60 ? 8 : 0
    }
    const f=actor.srd.features
    if (!state.options.useAdvantage || actor.sneaking || !f?.["naturally-stealthy"] &&
        (actor.bonusSpent || !f?.["cunning-action"] && !f?.["natures-veil"] && !actor.srd.monster?.nimbleEscape)) return 0
    const foes=sim.aliveTeam(state,actor.team==="party"?"enemy":"party")
    if (!foes.length || !foes.every(t=>state.world.canHideFrom(t,actor))) return 0
    return 5
}
