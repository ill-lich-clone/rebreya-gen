import {servantCard} from "../origins/servant.mjs"
import {challengeRating} from "../srd/core.mjs"
import {bondFor} from "../origins/summoner.mjs"
import {summoningItem} from "../srd/summon-item-sources.mjs"
import {srdRule} from "../srd/rules.mjs"
import {animated,animationCost,animationLimit} from "../srd/animation.mjs"
import {linkFamiliars} from "../srd/possession.mjs"
import {arrivalProfile,profileFor,profileCasts} from "../srd/summon-catalog.mjs"
import {isCalling,legalSummon} from "../srd/summoning.mjs"
import {validAmmunition} from "./monster-ammunition.mjs"
import {copyCount,copyId} from "./identity.mjs"

// Check structured-clone input before it reaches any mutable accumulator.
const quantity=value=>Number.isFinite(value) && value>=0
const record=value=>value!==null && typeof value==="object" && !Array.isArray(value)
const counters=value=>record(value) && Object.values(value).every(quantity)
const fields=["currentHP","damageDealt","damageTaken","healingDone","resourcesUsed","turns"]
const rounds=["partyDamage","enemyDamage","aliveParty","aliveEnemies"]
const winners=new Set(["party","enemy","noContact","timeout"])

// Build once per series. Unalerted enemies may be absent from a scene result.
// Neutral bystanders can join either faction; a summoned actor keeps its origin.
export function expectedParticipants({combatants,scene}) {
    const members=new Map()
    let required=0, links
    for(const fighter of combatants) {
        if(fighter.excluded) continue
        const mandatory=fighter.team==="party" || fighter.team==="enemy" && (!scene || fighter.start)
        const entry={servant:servantCard(fighter),baseId:fighter.baseId,team:fighter.team,mandatory,
            summoning:fighter.actions?.filter(a=>a.executable && !a.disabled && (isCalling(a.srd?.key) || ["ooze-split","children-of-the-night","create-specter","finger-of-death","magic-jar","wand-of-wonder","antimagic-field"].includes(a.srd?.key))),
            ...(fighter.srd?.origins?.rules["summon-boost"] && {bond:bondFor(fighter)}),
            aid:fighter.actions?.filter(a=>a.executable && !a.disabled && a.srd?.key==="aid"),
            ...(fighter.srd?.split && {splitRank:fighter.srd.sizeRank,splitMax:fighter.maxHP}),
            humanoid:(fighter.srd?.kind || fighter.creatureType)==="humanoid",
            ...((fighter.srd?.kind||fighter.creatureType)==="beast" && fighter.cr!=="" && fighter.cr!=null &&
                {beastRating:challengeRating(fighter.cr)}),
            ...(fighter.srd?.origins?.rules.tame && fighter.actions?.some(x=>x.srd?.originKey==="tame" && !x.disabled) &&
                {trainer:fighter.level}),
            initialHP:Math.min(fighter.currentHP,fighter.maxHP),ammoKinds:fighter.srd?.ammoKinds}
        for(let i=0;i<copyCount(fighter,scene);i++) {
            const id=copyId(fighter,i)
            if (fighter.srd?.familiarOrigins?.length || fighter.srd?.summonOrigin) {
                const item={...entry,id,srd:fighter.srd}
                ;(links??=[]).push(item)
                members.set(id,item)
            } else members.set(id,entry)
            if(mandatory) required++
        }
    }
    if (links) linkFamiliars(links)
    return {members,required,hasScene:!!scene,night:scene?.night===true && !scene.globalLight?.sunlight,
        outdoors:scene?.outdoors===true}
}

// Validate a whole group, including split allegiances, against a single
// owner's actual actions and slots after all rows have been collected.
function groupMember(check,row,action) {
    const {summonedById:owner,summonGroup:id,summonSource:key,summonSize:size,summonSlot:slot}=row
    if (!action || !Number.isSafeInteger(id) || id<1 || !Number.isSafeInteger(size) || size<1 || size>32) return false
    if (!Number.isSafeInteger(row.summonedRound) || row.summonedRound<1 || row.summonedRound>check.rounds ||
        (row.firstTurnRound!==row.summonedRound && row.firstTurnRound!==row.summonedRound+1)) return false
    if (!Number.isInteger(row.turns) || row.turns>check.rounds-row.firstTurnRound+1) return false
    const all=check.groups??=new Map()
    if (!all.has(owner)) all.set(owner,new Map())
    const groups=all.get(owner)
    if (!groups.has(id)) groups.set(id,{action,size,slot,first:row,used:0,count:0})
    const g=groups.get(id)
    if (g.action!==action || g.size!==size || g.slot!==slot || row.initiative!==g.first.initiative ||
        row.summonedRound!==g.first.summonedRound || row.firstTurnRound!==g.first.firstTurnRound ||
        !animated(key) && row.summonProfile!==g.first.summonProfile || ++g.count>size) return false
    if (!row.dead && !row.beforeLoss) g.controlled=true
    g.used+=animationCost(row)
    return g.used<=(animated(key) || key==="finger-of-death"?animationLimit(key,slot):size)
}

// Children may arrive before a parent (including across two different
// sides). Follow the immediate links to an independently validated root.
function nestedGroups(check) {
    if (!check.nested) return true
    const accepted=new Set()
    for (const row of check.nested) {
        let current=row
        const path=new Set()
        while (current.summonedById!==row.createdById && !accepted.has(current)) {
            if (path.has(current)) return false
            path.add(current)
            const parent=check.seen.get(current.summonedById)
            if (!parent?.summonSource || parent.createdById!==row.createdById) return false
            const summoning=profileCasts(profileFor(parent.summonProfile))
            if (!summoning?.length || !groupMember(check,current,
                legalSummon(current,{summoning},profileFor(current.summonProfile)))) return false
            current=parent
        }
        for (const member of path) accepted.add(member)
    }
    return true
}

function paidThrow(check,id,record) {
    const action=check.members.get(id)?.summoning?.find(a=>a.id===record.actionId)
    const table=summoningItem(action?.srd?.key)?.table
    if (!table || !table.includes(record.miss) || record.planned!==1) return
    const min=profileFor(table[0]),actual=profileFor(record.miss)
    if (!actual || actual.width===min.width && actual.height===min.height && actual.depth===min.depth) return
    return {action,count:0,size:0,slot:0,first:{summonedRound:record.round}}
}

function paidWard(check,id,record) {
    const action=check.members.get(id)?.summoning?.find(a=>a.id===record.actionId && a.srd.key==="antimagic-field")
    const {slot,ward}=record
    const wards=check.wards??=new Set()
    if (!action || typeof ward!=="string" || !ward || wards.has(ward) || record.count!==0 ||
        record.planned!==0 || record.miss || !Number.isSafeInteger(slot) ||
        slot<(action.srd.level || action.spellLevel || 8) || slot>9) return
    wards.add(ward)
    check.suppressed?.delete(ward)
    return {action,count:0,size:0,slot,first:{summonedRound:record.round}}
}

function splitReceipt(check,owner,index,receipt,group) {
    const {first,action,slot}=group
    const root=check.members.get(first.createdById)
    const nested=owner.id!==first.createdById
    if (!root?.splitRank || first.summonSource!=="ooze-split" || first.summonSize!==1 || receipt.planned!==1 ||
        first.summonProfile!==action.srd.split || !action.srd.sizes.includes(slot) ||
        first.suppressed || first.initiative!==owner.initiative || !Number.isFinite(owner.initiative) ||
        first.firstTurnRound!==receipt.round+1 || first.team!==owner.team) return false
    if (nested && (owner.createdById!==first.createdById || owner.summonSource!=="ooze-split" ||
        owner.summonProfile!==first.summonProfile || receipt.round<owner.firstTurnRound)) return false
    const rank=nested ? owner.summonSlot : root.splitRank
    const prior=index && owner.summonLedger[index-1]
    let max=prior ? Math.floor(prior.splitHP/2) : nested ? owner.initialHP : root.splitMax
    if (receipt.splitAid!=null) {
        const {caster,action:id,slot:level}=receipt.splitAid
        const aid=check.members.get(caster)?.aid?.find(a=>a.id===id)
        const row=check.seen.get(caster)
        if (!aid || !Number.isInteger(level) || level<2 || level>9 || !(row?.actionUses[aid.name]>=1) ||
            aid.consumesSpellSlot && !(row.resourceUses["Ячейка "+level+" ур."]>=1)) return false
        max+=5*(level-1)
    }
    return slot===rank-1-index && (!prior || receipt.round>=prior.round) &&
        Number.isSafeInteger(receipt.splitHP) && receipt.splitHP>=10 && receipt.splitHP<=max &&
        first.initialHP===Math.floor(receipt.splitHP/2)
}

function monsterReceipt(check,owner,receipt,group) {
    const {first,action,slot}=group
    if (slot!==0 || first.createdById!==owner.id || !Number.isFinite(first.initiative) ||
        first.team!==owner.team || first.suppressed) return false
    if (action.srd.key==="children-of-the-night") {
        const wolf=first.summonProfile==="wolf"
        const delay=receipt.round-receipt.called
        return check.night && Number.isInteger(receipt.called) && receipt.called>0 && delay>=1 && delay<=4 &&
            (!wolf || check.outdoors) && receipt.corpse==null && (!owner.dead || !group.controlled) &&
            receipt.planned>=(wolf?3:2) && receipt.planned<=(wolf?18:8)
    }
    const corpse=check.seen.get(receipt.corpse)
    if (!corpse?.dead || !check.members.get(corpse.id)?.humanoid || !Number.isInteger(corpse.deathRound) ||
        corpse.deathRound<1 || corpse.deathRound>receipt.round || receipt.round-corpse.deathRound>10 ||
        !check.spirits?.delete(corpse.id) || corpse.spiritTakenBy!==owner.id || receipt.called!=null ||
        receipt.planned!==1) return false
    const counts=check.spiritCounts??=new Map()
    if (group.controlled) counts.set(owner.id,(counts.get(owner.id)??0)+1)
    return !(counts.get(owner.id)>7)
}

function paidGroups(check) {
    if (!nestedGroups(check)) return false
    if (!check.groups) return true
    for (const [id,groups] of check.groups) {
        const owner=check.seen.get(id)
        const ledger=owner?.summonLedger
        if (!Array.isArray(ledger) || !ledger.length || (owner.summonCosts!=null && !counters(owner.summonCosts))) return false
        let accounted=0
        const actions=new Map(), slots=new Map(), charges=new Map(), budgets=new Map(), rings=new Set()
        let castingTurns=0,requiredResources=0
        const firstTurn=owner.firstTurnRound ?? 1
        for (const [i,receipt] of ledger.entries()) {
            if (!receipt || !Number.isSafeInteger(receipt.round) || receipt.round<1 || receipt.round>check.rounds ||
                !Number.isSafeInteger(receipt.planned) || receipt.planned<receipt.count) return false
            const group=receipt.ward!=null ? paidWard(check,id,receipt) :
                receipt.count===0 ? paidThrow(check,id,receipt) : groups.get(i+1)
            if (!group) return false
            const {action,size,count,slot,first,controlled}=group
            if (size!==count || count!==receipt.count || receipt.actionId!==action.id ||
                receipt.round!==first.summonedRound || count && receipt.miss) return false
            if (count) ++accounted
            if (action.srd.key==="ooze-split") {
                if (!splitReceipt(check,owner,i,receipt,group)) return false
            } else if (receipt.splitHP!=null || receipt.splitAid!=null) return false
            if (action.srd.key==="children-of-the-night" || action.srd.key==="create-specter") {
                if (!monsterReceipt(check,owner,receipt,group)) return false
            } else if (receipt.corpse!=null || receipt.called!=null) return false
            if(action.srd.key==="infused-servant"){
                if(i!==0 || count!==1 || slot!==0 || receipt.planned!==1 ||
                    first.initialHP!==action.hp || first.summonProfile!==action.srd.key ||
                    first.initiative!==owner.initiative || !Number.isFinite(owner.initiative) ||
                    owner.dead && controlled || first.firstTurnRound!==receipt.round)return false
                continue
            }
            const item=summoningItem(action.srd.key)
            if (item?.shared && count && first.initiative!==owner.initiative) return false
            if (item && (item.horn ? receipt.planned<item.horn*2 || receipt.planned>item.horn*5 :
                receipt.planned!==(item.pair?action.srd.figurines:1))) return false
            const duration=action.srd.castTurns || 1
            if (first.summonedRound<firstTurn+duration-1) return false
            if (duration>1) {
                castingTurns+=duration
                if (castingTurns>owner.turns || castingTurns>check.rounds-firstTurn+1) return false
            }
            if (controlled && (owner.dead || owner.currentHP<=0) &&
                (action.srd.concentration || srdRule(action.srd.key)?.concentration)) return false
            const uses=(actions.get(action.name) ?? 0)+duration
            actions.set(action.name,uses)
            if (!(owner.actionUses[action.name]>=uses)) return false
            if (action.srd.key==="ring-of-djinni-summoning") {
                if (rings.has(action.sourceId)) return false
                rings.add(action.sourceId)
            }
            for(const {key,label,cost,remaining,error} of action.costs??[]) {
                if (error) return false
                if (!cost) continue
                requiredResources+=cost
                const spent=(budgets.get(key) ?? 0)+cost
                if (spent>remaining) return false
                budgets.set(key,spent)
                if (action.srd.summonItem || action.srd.device && action.srd.summonProfile) {
                    const paid=owner.summonCosts?.[key]
                    if (!quantity(paid) || paid<spent || paid>remaining) return false
                }
                const total=(charges.get(label) ?? 0)+cost
                charges.set(label,total)
                if (!(owner.resourceUses[label]>=total)) return false
            }
            if (!action.consumesSpellSlot) continue
            ++requiredResources
            const spent=(slots.get(slot) ?? 0)+1
            slots.set(slot,spent)
            if (!(owner.resourceUses["Ячейка "+slot+" ур."]>=spent)) return false
        }
        if (accounted!==groups.size || owner.resourcesUsed<requiredResources) return false
        if (owner.summonCosts) for (const [key,total] of Object.entries(owner.summonCosts)) {
            if (budgets.get(key)!==total) return false
        }
    }
    return true
}

function validSide(row,team,source) {
    if (row.team===team || team==="neutral") return !row.beforeLoss
    const first=row.beforeLoss
    return (["conjure-fey","conjure-elemental","animate-dead"].includes(source) || summoningItem(source)?.concentration || summoningItem(source)?.horn) &&
        first?.team===team && ["turns","damageDealt","damageTaken","healingDone"].every(k=>
            quantity(first[k]) && first[k]<=row[k])
}

function boundToOwner(row,input,check) {
    const owner=check.members.get(row.srdBoundUndeadOf)
    const uuid=input?.srd?.summonOrigin
    if (!owner || !uuid || owner.team!==input.team || input.srd.kind!=="undead") return false
    const action=owner.summoning?.find(a=>a.srd.key==="animate-dead" && a.sourceUuid===uuid)
    return action && check.seen.get(row.srdBoundUndeadOf)?.actionUses[action.name]>=1
}

// Only these two legacy creators can add a combatant outside enterGroup.
function legacyCreation(row,check) {
    if (row.createdKind!=="magic-jar" && row.createdKind!=="wand-of-wonder") return false
    const owner=check.members.get(row.createdById)
    if (!owner || row.createdKind==="magic-jar" && (row.team!=="enemy" || row.initialHP!==1 || owner.team!==row.team)) return false
    return owner.summoning?.some(a=>a.srd.key===row.createdKind)
}

function participants(list,team,check,category="") {
    const alliedSummons=category==="summons", familiar=category==="familiars", bound=category==="undead"
    if (!Array.isArray(list)) return false
    for (const row of list) {
        if (familiar || bound) team=row?.team
        if (!row || row.team!==team || (team!=="party" && team!=="enemy") || row.baseId==null || typeof row.name!=="string" ||
            !quantity(row.initialHP) || !quantity(row.maxHP) || row.maxHP===0 || row.currentHP>row.maxHP || !fields.every(k=>quantity(row[k])) ||
            typeof row.survived!=="boolean" || typeof row.fellToZero!=="boolean" || typeof row.dead!=="boolean" ||
            typeof row.engaged!=="boolean" || typeof row.banished!=="boolean" || (row.banished && row.engaged) ||
            !counters(row.actionUses) || !counters(row.resourceUses) || row.itemCosts!=null && !counters(row.itemCosts) ||
            row.survived!==(!row.dead && (row.lifeState==="active" || row.lifeState==="stable")) ||
            typeof row.id!=="string" || !row.id || check.seen.has(row.id)) return false
        if (row.suppressed!=null) {
            if (row.suppressed!==true || !row.summonSource || row.banished || row.engaged || row.dead ||
                !row.survived || !row.currentHP || row.summonSource==="animate-dead" || row.summonSource==="finger-of-death") return false
            if (typeof row.suppressedBy!=="string" || !row.suppressedBy) return false
            ;(check.suppressed??=new Set()).add(row.suppressedBy)
        } else if (row.suppressedBy!=null || row.summonSource && !row.engaged && !row.banished && !row.dead) return false
        check.seen.set(row.id,row)
        if (row.summonLedger!=null || row.summonCosts!=null) {
            const groups=check.groups??=new Map()
            if (!groups.has(row.id)) groups.set(row.id,new Map())
        }
        const input=check.members.get(row.id)
        if (familiar!==!!input?.srdFamiliarOf || row.srdFamiliarOf!==input?.srdFamiliarOf) return false
        if (bound!==!!row.srdBoundUndeadOf || bound && !boundToOwner(row,input,check)) return false
        if (row.spiritTakenBy!=null) {
            if (!input?.humanoid || !row.dead || !check.members.has(row.spiritTakenBy)) return false
            check.spirits??=new Set()
            check.spirits.add(row.id)
        }
        const arrival=row.summonSource==="children-of-the-night" || row.summonSource==="create-specter"
        const profile=arrival ? arrivalProfile(row.summonProfile) : profileFor(row.summonProfile)
        if (row.summonSource || row.summonProfile || alliedSummons) {
            const owner=check.members.get(row.createdById)
            if (input || row.createdKind || !owner || !validSide(row,owner.team,row.summonSource) ||
                !row.summonedById || profile && profile.key!==row.summonProfile ||
                team==="party" && !alliedSummons) return false
            if (arrival) {
                const card=owner.summoning?.find(a=>a.id===row.summonAction && a.srd.key===row.summonSource)
                if (!profile || row.suppressed || row.summonedById!==row.createdById || profile.hp!==row.initialHP ||
                    (profile.key==="specter")!==(row.summonSource==="create-specter") || !groupMember(check,row,card)) return false
            } else if (row.summonSource==="infused-servant") {
                if(row.summonedById!==row.createdById || owner.servant?.id!==row.summonAction ||
                    !groupMember(check,row,owner.servant))return false
            } else if (row.summonSource==="ooze-split") {
                const split=owner.summoning?.find(a=>a.id===row.summonAction && a.srd.key==="ooze-split")
                if (!groupMember(check,row,split)) return false
            } else if (row.summonedById!==row.createdById) (check.nested??=[]).push(row)
            else if (!groupMember(check,row,legalSummon(row,owner,profile))) return false
        } else if (!input && !legacyCreation(row,check)) return false
        if (!validAmmunition(row.ammunition,input?.ammoKinds ?? profile?.ammo)) return false
        if(input) {
            if (row.initialHP!==input.initialHP) return false
            if(row.baseId!==input.baseId || !validSide(row,input.team,bound?"animate-dead":null) || row.createdById ||
                row.createdKind || row.summonedById) return false
            if(!row.engaged && !row.banished && !row.dead && row.currentHP>0) return false
            if(input.mandatory) check.remaining--
        } else if(!check.members.has(row.createdById) || row.id!==row.baseId) return false
        if (alliedSummons && row.summonSource!=="ooze-split" || familiar || bound && team==="party") continue
        if(team==="party" && !row.dead) {
            check.survivor=true
            if(!row.banished) check.presentParty=true
        }
        if(row.tamedBy!==undefined){
            const trainer=check.members.get(row.tamedBy)
            if(!input || !row.engaged || row.dead || row.currentHP<=0 || !trainer || trainer.team===row.team ||
                !(trainer.trainer>input.beastRating) || !row.conditions?.some(c=>c.id==="charmed" &&
                    c.sourceCombatantId===row.tamedBy))return false
            ;(check.tamers??=new Set()).add(row.tamedBy)
        }else if(row.engaged && !row.dead && row.currentHP>0) check[team]=true
    }
    return true
}

export function validResult(result,limit,expected) {
    const check={night:expected.night,outdoors:expected.outdoors,members:expected.members,remaining:expected.required,rounds:result?.rounds,seen:new Map(),party:false,enemy:false,survivor:false,presentParty:false}
    if (!winners.has(result?.winner) || result.timeout!==(result.winner==="timeout") ||
        !Number.isInteger(result.rounds) || result.rounds<0 || result.rounds>limit ||
        typeof result.tpk!=="boolean" || !Array.isArray(result.roundStats) || result.roundStats.length!==result.rounds ||
        !participants(result.party,"party",check) || !participants(result.enemies,"enemy",check) ||
        result.familiars!==undefined && !participants(result.familiars,null,check,"familiars") ||
        result.boundUndead!==undefined && !participants(result.boundUndead,null,check,"undead") || check.remaining!==0 ||
        result.summons!==undefined && !participants(result.summons,"party",check,"summons") ||
        !paidGroups(check) || check.spirits?.size || check.suppressed?.size || result.tpk!==(result.party.length>0 && !check.survivor) ||
        (result.winnerReason==="bothSidesOut" ? (!result.timeout || check.party || check.presentParty || check.enemy)
            : result.timeout && result.rounds!==limit) ||
        (result.winner==="enemy" && (!check.enemy || check.party)) ||
        (result.winner==="party" && (check.enemy || !check.presentParty)) ||
        (result.winner==="noContact" && (!expected.hasScene || check.enemy || result.rounds!==0)) ||
        !Array.isArray(result.warnings) || !result.warnings.every(w=>typeof w==="string")) return false
    if(check.tamers)for(const id of check.tamers)if(!check.seen.get(id)?.actionUses["Вожак"])return false
    for (const row of result.roundStats) {
        if (!row || typeof row.firstPartyDrop!=="boolean" || !rounds.every(k=>quantity(row[k]))) return false
    }
    return true
}
