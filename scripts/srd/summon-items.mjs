import {initialSummonHP} from "../origins/summoner.mjs"
import {bindFigure,figureAvailable,figureBody,figureData,planRecall} from "./figurines.mjs"
import {activityCosts} from "../combat/resources.mjs"
import {enterGroup,recordGroup} from "../combat/summon-turns.mjs"
import {instantiate,profileFor} from "./summon-catalog.mjs"
import {bindGroup,loseControl} from "./summon-control.mjs"
import {findSpaces} from "./summon-placement.mjs"
import {itemSource,summoningItem,validItemSummon} from "./summon-item-sources.mjs"

function hornTraining(document,key) {
    if (!key) return true
    const values=document.system?.traits?.[key==="med"?"armorProf":"weaponProf"]?.value
    const has=x=>values?.has?.(x) || Array.isArray(values) && values.includes(x)
    return !!(has("all") || has(key))
}

export function importSummoningItem(id,document,item,activities,add) {
    const d=itemSource(id)
    if (!d) return false
    const s=item.system
    if (item.type!=="consumable" || s.type?.value!=="trinket" || s.magicAvailable===false ||
        s.attunement==="required" && !s.attuned) return true
    const list=activities?.contents ?? (activities?.values ? Array.from(activities.values()) : Object.values(activities ?? {}))
    const activity=list.find(a=>a.type===d.activity && !a.disabled && a.activation?.type==="action")
    const sourceId=item.id ?? item._id
    if (!activity || !sourceId) return true
    const fig=d.figurine && figureData(d,document,activity)
    if (d.figurine && !fig) return true
    // These four dnd5e damage activities encode a *count* (Nd4+N).
    // Only a matching unmodified count is safe to interpret as a summon.
    let horn
    if (d.horn) {
        const parts=activity.damage?.parts
        const dice=parts?.[0]
        if (parts?.length!==1 || dice.custom?.enabled || dice.number!==d.horn ||
            dice.denomination!==4 || Number(dice.bonus)!==d.horn || dice.types?.length || dice.types?.size) return true
        horn={hornDice:dice.number,trained:hornTraining(document,d.requires)}
    }
    const costs=activityCosts(item,activity,document,activity.consumption?.targets ?? [],x=>x)
    // Auto-destroying gems have a charge per stone. The partial top
    // stone and the untouched stack share one private pool in the run.
    const cost=costs[0]
    if (d.gem && s.uses?.autoDestroy && cost && cost.key==="uses:"+sourceId && s.quantity>1 &&
        Number.isSafeInteger(Number(s.quantity)) && Number(s.uses.max)===1)
        cost.remaining+=Number(s.quantity)-1
    const action={id:sourceId+"-"+(activity.id ?? activity._id),sourceId,sourceUuid:item.uuid,sourceName:item.name,
        name:d.pair?"Золотой лев":d.label??item.name,img:item.img,range:d.range,type:"srd",actionSlot:"action",tags:["magicItem"],costs,
        srd:{key:d.key,device:true,summonItem:id,commandWord:!!d.command,concentration:!!d.concentration,...horn,...fig,
            ...(d.preparation && {readyForSummoning:item.flags?.["rebreya-gen"]?.readyForSummoning===true})}}
    if (!validItemSummon(action)) return true
    add(action)
    if (d.pair) add({...action,id:action.id+"-pair",name:d.label+" × 2",
        srd:{...action.srd,figurines:2},costs:[{...cost,cost:2}]})
    return true
}

export function legalItemSummon(row,owner,p) {
    const d=summoningItem(row.summonSource)
    if (!owner || !d || !p || row.initialHP!==initialSummonHP(owner,row,p) || row.summonSlot!==0 || !Number.isFinite(row.initiative)) return false
    if (row.summonSize>(d.horn?d.horn*5:d.pair?2:1) || (d.table ? !d.table.includes(p.key) ||
        row.firstTurnRound!==row.summonedRound : d.profile!==p.key)) return false
    return owner.summoning?.find(a=>a.id===row.summonAction && a.srd.key===d.key &&
        (!d.pair || a.srd.figurines===row.summonSize) &&
        (!d.preparation || a.srd.readyForSummoning===true) && validItemSummon(a) &&
        (!d.horn || (a.srd.trained ? !row.beforeLoss : row.beforeLoss?.turns===0 && row.beforeLoss.damageDealt===0 &&
            row.beforeLoss.damageTaken===0 && row.beforeLoss.healingDone===0)))
}

export function planSummoningItem(ctx,d,anchor) {
    const {actor,action}=ctx
    if (d.figurine) {
        if (Number.isFinite(actor.actionSlotsRemaining) ? actor.actionSlotsRemaining<=0 : actor.turnActionSpent) return
        if (action.srd.recall) return planRecall(ctx)
        if (!figureAvailable(ctx,d)) return
    }
    if (!validItemSummon(action) || actor.srdMundane?.has(action.sourceId) || actor.srdDestroyed?.has(action.sourceId)) return
    if (d.preparation && !action.srd.readyForSummoning) return
    if (d.ground) {
        const level=ctx.state.scene?.levels?.find(l=>l.id===(actor.position?.levelId || ctx.state.world?.grid.defaultLevel))
        const floor=actor.srdFlightFloor ?? level?.bottom ?? 0
        if (actor.flying || (actor.position?.elevation??0)>floor+.001) return
    }
    // Each bag's first result is its smallest body. Validate that at least
    // that throw is possible, without leaking the upcoming roll to the AI.
    const profile=profileFor(d.profile ?? d.table[0])
    // The two lion actions differ only in number. Share the iterator
    // until the simulator invalidates this decision's declarations.
    const cache=d.pair && ctx.planning && (ctx.planning.declarations??=new Map())
    const prior=cache && cache.get(d)
    const place=prior && prior.anchor===anchor && prior.actor===actor ? prior.place :
        profile && findSpaces(ctx,anchor,profile,null,null,{groundClear:d.figurine})
    if (cache && place!==prior?.place) cache.set(d,{anchor,actor,place})
    if (d.pair && place && place(action.srd.figurines).length<action.srd.figurines) return
    if (place) return {d,anchor,profile,place}
}

export function resolveSummoningItem(ctx) {
    const {state,sim,actor,action,key,summonPlan:{d,anchor,profile,place}}=ctx
    const index=d.table ? Math.min(7,Math.floor(state.summonRng()*8)) : -1
    const selected=d.table ? profileFor(d.table[index]) : profile
    const same=selected.width===profile.width && selected.height===profile.height && selected.depth===profile.depth
    const position=(same ? place : findSpaces(ctx,anchor,selected))?.(1)[0]
    if (!position) {
        const note=actor.name+" · "+action.name+" · к8 = "+(index+1)+" · "+selected.name+" не помещается"
        recordGroup(actor,state.round,action,0,1,selected.key)
        state.warnings.push(note)
        sim.log(state,note)
        return
    }
    let count=action.srd.figurines??1
    if (d.horn) {
        count=action.srd.hornDice
        for (let i=0;i<action.srd.hornDice;i++) count+=1+Math.min(3,Math.floor(state.summonRng()*4))
    }
    const positions=count===1 ? [position] : place(count)
    const members=positions.map((point,i)=>{
        const npc=instantiate(actor.constructor,selected,actor.id+"-summon-"+(state.combatants.length+i),actor.team)
        npc.position=point
        if (d.concentration || d.horn) npc.srdCalledFromBeyond=true
        if (d.figurine) figureBody(npc,d)
        npc.flying=!npc.movement.walk && npc.movement.fly>0
        return npc
    })
    enterGroup(sim,state,actor,ctx.roller,members,{key,slot:0,action,count,shared:d.shared})
    bindGroup(ctx,members,d.figurine ? bindFigure(ctx,d) : d.shared ? {shared:true,natural:true} :
        d.horn ? {expireOnTarget:true,hostile:!action.srd.trained} : {onConcentrationEnd:loseControl})
    sim.log(state,actor.name+" · "+action.name+(d.table ? " · к8 = "+(index+1) : "")+" · "+selected.name+
        (d.horn ? " × "+members.length+(members.length<count ? " из "+count : "") : ""))
}
