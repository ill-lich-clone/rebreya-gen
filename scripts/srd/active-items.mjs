import {lampTargets,lightLamp} from "./lantern.mjs"
import {visionItem,visionTargets,activateVision} from "./vision-items.mjs"
import {refreshHands} from "./objects.mjs"
import {activityCosts} from "../combat/resources.mjs"
import {applyCondition,attach,detach,has} from "./core.mjs"

const ring="ring-of-invisibility",pearl="pearl-of-power",wand="wand-of-paralysis"
const sources=new Map([
    ["1J0dsxyKRhVXYQf5",[ring,"ring","dnd5eactivity000"]],
    ["44XNWmMGnwXn7bNW",[pearl,"trinket","dnd5eactivity000"]],
    ["GcpXNc4dKUNw0Tk6",[wand,"wand","Nz0tgKO1NqwN8vhb"]]
])

export function importActiveItem(id,item,document,rows,add,caster) {
    if (id==="cGUPm15mLfhGDz2b" || id==="jJU8vFhHLQeKe2wu" || id==="7FLs8qIGdOFnz9oL") return visionItem(item,id,document,rows,add)
    const spec=sources.get(id)
    if (!spec) return
    const [key,type,activityId]=spec
    const s=item.system, sourceId=item.id??item._id
    if (!sourceId || s.source?.rules!=="2014" || s.identifier!==key || s.type?.value!==type ||
        item.type!==(key===pearl?"consumable":"equipment") || !s.attuned || s.magicAvailable===false ||
        key!==pearl && !s.equipped || key!==ring && !caster()) return
    const a=rows(s.activities).find(a=>(a.id??a._id)===activityId)
    if (!a || a.disabled || a.activation?.type!=="action" || +(a.activation.value??1)!==1 ||
        a.type!==(key===wand?"save":"utility") || a.duration?.concentration) return
    const prices=rows(a.consumption?.targets)
    if (prices.some(p=>p.type==="spellSlots")) return
    const costs=activityCosts(item,a,document,prices,x=>x)
    if (costs.some(p=>p.error) || key!==ring && !costs.some(p=>p.key==="uses:"+sourceId && p.cost>0)) return
    const base={sourceId,sourceName:item.name,img:item.img,sourceUuid:item.uuid??"",type:"srd",
        tags:["magicItem"],targetMode:key===wand?"enemy":"self"}
    const data={...base,id:sourceId+":"+key,name:item.name,actionSlot:"action",costs,
        srd:{key,activeItem:true,magical:true,commandWord:key===pearl}}
    if (key===wand) {
        const length={round:1,minute:10,hour:600}[a.duration?.units]
        const rounds=Number(a.duration?.value)*length
        const range=Number(a.range?.value), saveDC=Number(a.save?.dc?.formula)
        if (a.range?.units!=="ft" || !(range>0 && Number.isFinite(range)) || !Number.isInteger(rounds) ||
            rounds<1 || !Number.isInteger(saveDC) || saveDC<1 || !rows(a.save?.ability).includes("con")) return
        Object.assign(data,{range,saveAbility:"con",saveDC})
        data.srd.rounds=rounds
    }
    add(data)
    if (key===ring) add({...base,id:sourceId+":reveal",name:item.name+" — стать видимым",actionSlot:"bonus",
        srd:{key:"end-ring-invisibility",activeItem:true,magical:true}})
}

// Keep actual Pact Magic slots as a subset of the combined level total.
// Record spent high slots converted into third-level slots separately so a
// second pearl cannot re-use the same expenditure or change the normal cap.
export function pearlSlot(actor,levels=[3,4,5,6,7,8,9,2,1]) {
    const slots=actor.spellSlots, ledger=actor.srdPearlSlots
    if (!slots) return
    for (const level of levels) {
        const slot=slots[level]
        if (!slot) continue
        const converted=ledger?.[level]
        const bonus=level===3?ledger?.bonus:undefined
        const missing=slot.max+(bonus?.total??0)-slot.value-(converted?.total??0)
        if (missing<1) continue
        const pact=(slot.pact?.max??0)+(bonus?.pact??0)-(slot.pact?.value??0)-(converted?.pact??0)
        return {level,pact:pact>0}
    }
}

export function itemTargets(ctx) {
    const {actor,action}=ctx
    const key=action.srd.key
    if (action.srd.lantern) return lampTargets(ctx)
    if (action.srd.visionItem) return visionTargets(ctx)
    if (key===ring) return !actor.invisible && !has(actor,"invisible") &&
        !actor.conditionImmunities.includes("invisible") && !actor.srdRingVeil ? [actor] : []
    if (key==="end-ring-invisibility") return actor.srdRingVeil?.action.sourceId===action.sourceId ? [actor] : []
    ctx.refill=pearlSlot(actor)
    return ctx.refill ? [actor] : []
}

export function pearlScore({actor,sim,state,refill}) {
    if (!refill || state.round>=state.options.maxRounds) return 0
    const tier=Math.min(3,refill.level)
    return actor.actions.some(a=>a.consumesSpellSlot && a.executable && !a.disabled &&
        a.spellLevel<=tier && (!a.srd?.pactOnly || refill.pact) && !sim.effectiveSlot(actor,a)) ? 9+tier*3 : 0
}

export function recoverSlot(ctx) {
    const {actor,refill:{level,pact},state,sim,action}=ctx
    const tier=Math.min(3,level)
    if (level>3) {
        const ledger=actor.srdPearlSlots??={}
        for (const key of [level,"bonus"]) {
            const spent=ledger[key]??={total:0,pact:0}
            spent.total++
            if (pact) spent.pact++
        }
    }
    const slot=actor.spellSlots[tier]??={value:0,max:0}
    slot.value++
    if (pact) {
        slot.pact??={value:0,max:0}
        slot.pact.value++
    }
    sim.log(state,actor.name+" — "+action.name+" восстанавливает ячейку "+tier+" уровня")
    sim.emit(state,"restoreSlot",actor,{itemId:action.sourceId,level:tier,pact})
}

export function activateItem(ctx) {
    const {actor,action,state}=ctx
    const key=action.srd.key
    if (action.srd.lantern) return lightLamp(ctx)
    if (action.srd.visionItem) return activateVision(ctx)
    if (key===pearl) return recoverSlot(ctx)
    if (key==="end-ring-invisibility") return detach(ctx,actor.srdRingVeil)
    if (key===ring && applyCondition(ctx,actor,"invisible")) {
        actor.srdLastVanish=state.round
        actor.srdRingVeil=attach(ctx,actor,{condition:"invisible",remaining:Infinity,
            onDetach(){delete actor.srdRingVeil}})
    }
}

export function lastWandCharge(ctx) {
    const {actor,roller,action,sim,state}=ctx
    const id=action.sourceId
    if (actor.pools["uses:"+id]!==0 || roller.die(20)!==1) return
    if (!actor.srdDestroyed) actor.srdDestroyed=new Set()
    actor.srdDestroyed.add(id)
    if (actor.srd?.heldObjects) {
        actor.srd.heldObjects=actor.srd.heldObjects.filter(o=>o.sourceId!==id)
        refreshHands(actor)
    }
    sim.log(state,actor.name+" — "+action.name+" рассыпается в пыль")
    sim.emit(state,"destroyItem",actor,{itemId:id,name:action.name})
}
