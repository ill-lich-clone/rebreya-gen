import {bondGroup} from "../origins/summoner.mjs"
import {alertHounds} from "../srd/faithful-hound.mjs"
import {rollNpcStocks} from "./monster-ammunition.mjs"
import {rememberAuras,refreshSilence} from "../srd/core.mjs"
import {registerFields} from "../scene/space-guards.mjs"
import {attachWorld} from "./scene-combat.mjs"

// Arrival updates perception once per group. No movement, attack of
// opportunity or extra turn is triggered just by placing a new token.
export function initializeArrivals(state,members) {
    if (state.srdRegisteredFields) registerFields(state,members)
    if (state.srdZones?.length) refreshSilence(state,members)
    if (state.world) {
        state.world.setTokens(state.combatants)
        state.visibilityDirty=true
    }
}

export function availableThisRound(actor,round) {
    return actor.firstTurnRound!=null ? actor.firstTurnRound<=round : !(actor.summonedRound>=round)
}

// A second turn can have a different initiative. Its position in this
// round's queue is independent of the permanent initiative of the actor.
function insert(queue,members,source,initiative) {
    if (!queue) return initiative<=source.initiative
    const score=i=>queue.scores?.[i] ?? queue.order[i].initiative
    if (initiative>score(queue.index)) return false
    let at=queue.index+1
    while (at<queue.order.length && score(at)>=initiative) ++at
    queue.order.splice(at,0,...members)
    queue.scores?.splice(at,0,...members.map(()=>initiative))
    return true
}

// A single compact record even for a pack of 32 creatures. This lets
// the recipient distinguish an incomplete result from a failed throw.
export function recordGroup(actor,round,action,count,planned=count,miss) {
    const ledger=actor.srdSummonLedger??=[]
    return ledger.push({actionId:action.id,count,planned,round,...(miss && {miss})})
}

export function enterGroup(sim,state,source,roller,members,details) {
    if (!members.length) return
    const first=members[0]
    if(source.srd?.origins?.rules["summon-boost"])bondGroup(source,members,details)
    const group=recordGroup(source,state.round,details.action,members.length,details.count)
    if (details.split) {
        const receipt=source.srdSummonLedger[group-1]
        receipt.splitHP=details.split
        if (details.splitAid) receipt.splitAid=details.splitAid
    }
    const initiative=details.shared || details.split ? source.initiative :
        (state.options.useInitiative ? roller.d20({}) : 10)+(first.initiativeBonus ?? 0)
    const thisRound=details.shared || !details.split && insert(state.turnQueue,members,source,initiative)
    const reserved=new Set(state.combatants.flatMap(t=>[t.id,t.baseId]))
    let i=state.combatants.length
    for (const actor of members) {
        if (!actor.id || reserved.has(actor.id)) {
            do {actor.id=source.id+"-summon-"+(++i)} while(reserved.has(actor.id))
        }
        reserved.add(actor.id)
        actor.baseId=actor.id
        actor.participated=actor.engaged=true
        actor.summonedRound=state.round
        actor.firstTurnRound=state.round+Number(!thisRound)
        actor.summonSource=details.key
        actor.summonAction=details.action.id
        actor.summonGroup=group
        actor.summonSize=members.length
        actor.summonSlot=details.slot
        actor.summonedById=source.id
        actor.createdById=source.createdById ?? source.id
        actor.initiative=initiative
        actor.initialHP=actor.currentHP
        rememberAuras(state,actor)
        if (state.world) attachWorld(state,actor)
    }
    state.combatants.push(...members)
    ;(state.summonedCreatures??=[]).push(...members)
    rollNpcStocks(state,state.ammoRng,members)
    initializeArrivals(state,members)
    if (state.srdHounds?.size) alertHounds(sim,state,members)
    if (!state.options.showDebugRun) return
    const composition=new Map()
    for (const t of members) {
        const row=composition.get(t.summonProfile) ?? {profile:t.summonProfile,name:t.name,count:0}
        ++row.count
        composition.set(t.summonProfile,row)
    }
    sim.emit(state,"summon",first,{sourceId:source.id,action:details.action.name,profile:first.summonProfile,
        members:[...composition.values()],
        count:members.length,planned:details.count,initiative,sourceName:source.name,firstTurnRound:first.firstTurnRound})
}
