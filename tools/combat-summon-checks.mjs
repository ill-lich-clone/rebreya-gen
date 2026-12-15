import {bindFigure} from "../scripts/srd/figurines.mjs"
import {isDeepStrictEqual} from "node:util"
import {eligibleSource,project} from "./compile-summons.mjs"
import {observePayment} from "./combat-observations.mjs"
import {verticalScene} from "../tests/srd/vertical-scene.mjs"
import {summoningItem} from "../scripts/srd/summon-item-sources.mjs"
import {CombatActionModel,DiceRoller} from "../scripts/combat-simulator.mjs"
import {profileFor,instantiate} from "../scripts/srd/summon-catalog.mjs"
import {remainingAmmo,validAmmunition} from "../scripts/combat/monster-ammunition.mjs"
import {enterGroup} from "../scripts/combat/summon-turns.mjs"
import {bindGroup} from "../scripts/srd/summon-control.mjs"
import {detach} from "../scripts/srd/core.mjs"
import {cards} from "./combat-bestiary.mjs"

const presentation=new Set(["actorId","position","img","sourceImg","sourceUuid","warnings","coverage","abilityGroups","summonProfile","creatureType"])
const plain=o=>JSON.parse(JSON.stringify(o,(k,v)=>presentation.has(k)?undefined:v))

const water=[{id:"lake",flags:{"rebreya-gen":{water:{depth:30,surface:25}}},
    shapes:[{type:"rectangle",x:0,y:0,width:2400,height:1500}]}]

// Exercise the shared queue, order, turn and removal in isolation. Spell
// eligibility, duration and item prices have their own end-to-end tests.
function play(p,row) {
    const device={berserker:"silver-horn-of-valhalla",djinni:"ring-of-djinni-summoning",
        griffon:"figurine-of-wondrous-power-bronze-griffon",nightmare:"figurine-of-wondrous-power-obsidian-steed"}[p.key]
    const key=device ?? (p.kind==="beast"?(p.cr>2?"conjure-fey":"conjure-animals"):p.kind==="celestial"?"conjure-celestial":
        p.kind==="fey"?(p.cr>2?"conjure-fey":"conjure-woodland-beings"):p.kind==="undead"?"animate-dead":"conjure-elemental")
    const c=verticalScene(device?[]:[key],{x:8+p.width,regions:p.waterOnly?water:[]})
    const {sim,state,actor,target,roundStats}=c
    const deviceRule=device && summoningItem(key)
    const action=device ? new CombatActionModel({id:key,sourceId:deviceRule?.id??key,name:key,type:"srd",
        tags:["magicItem"],srd:{key,device:true}}) : c.action
    const slot=device?0:9
    const roller=new DiceRoller(()=>.72)
    state.options.useTacticalVariance=false
    state.ammoRng=state.summonRng=()=>.42
    state.turn.roller=state.roller=roller
    const npc=instantiate(actor.constructor,p,"ally",actor.team)
    npc.position={...actor.position,x:8}
    npc.flying=!npc.movement.walk && npc.movement.fly>0
    target.AC=6
    for(const k of ["str","dex","con","cha","int","wis"]) target.saveBonuses[k]=-30
    actor.actionSlotsRemaining=1
    const scene=JSON.stringify(state.scene)
    enterGroup(sim,state,actor,roller,[npc],{key,slot,action,count:1})
    const ctx={...c,key,slot,roller,action}
    bindGroup(ctx,[npc],deviceRule?.figurine ? bindFigure(ctx,deviceRule) : undefined)
    const entry=npc.srdCommand
    row.ordered=entry?.ordered===true && entry.actor===actor
    if (p.key==="nightmare") row.defended=entry?.actor===actor && entry.defendOnly===true &&
        !entry.ordered && sim.distance(state,npc,target)<=5
    const available=()=>Object.values(npc.spellSlots).reduce((n,s)=>n+s.value,0)
    const slots=available()
    const original=sim.payActionResources
    sim.payActionResources=function(who,a) {
        if (who!==npc) return original.call(this,who,a)
        const before=who.resourcesUsed
        const slot=observePayment(who,a,()=>original.call(this,who,a),row.issues)
        row.paid.push({id:a.id,source:a.sourceId,slot,cost:who.resourcesUsed-before})
        return slot
    }
    ++state.round
    sim.runTurn(state,npc,roller,roundStats)
    row.damage=target.maxHP-target.currentHP
    row.effects=[...target.conditions.filter(c=>c.sourceCombatantId===npc.id).map(c=>c.id),
        ...npc.srdEffects.filter(e=>!e.summon && e.actor===npc && !e.removed).map(e=>e.key)]
    // Engine buffs live outside srdEffects. Capture the actual recipient before dismissal.
    const bless=npc.activeEffects.find(e=>e.kind==="bless")
    if (bless) {
        const {sourceId,casterId,targetId,concentrationOwnerId,concentrationId,attackBonusFormula,saveBonusFormula}=bless
        row.blessing={sourceId,casterId,targetId,concentrationOwnerId,concentrationId,attackBonusFormula,saveBonusFormula,
            recipient:npc.id,active:npc.concentration?.id,rounds:bless.remainingRounds}
        row.effects.push(bless.kind)
    }
    row.dodge=npc.actionUses.Dodge===1 && npc.activeEffects.some(e=>e.kind==="dodge")
    if (p.ammo?.length) row.ammunition=remainingAmmo(npc)
    const fired=Object.values(row.ammunition??{}).reduce((s,a)=>s+a.fired,0)
    row.resourcesUsed=npc.resourcesUsed
    row.slotsUsed=slots-available()
    row.costVerified=!row.issues.length && Object.values(npc.resourceUses).reduce((s,n)=>s+n,0)===row.resourcesUsed &&
        validAmmunition(row.ammunition,p.ammo) &&
        Object.values(row.ammunition??{}).every(a=>(npc.resourceUses[a.label]??0)===a.fired) &&
        row.paid.reduce((s,t)=>s+t.cost,fired)===row.resourcesUsed && row.paid.filter(t=>t.slot>0).length===row.slotsUsed
    detach({...c,roller},entry)
    if (bless) row.blessing.cleared=!npc.concentration && [npc,actor,target].every(who=>
        !who.activeEffects.some(e=>e.concentrationId===bless.concentrationId || e.kind==="bless" && e.casterId===npc.id))
    row.dismissed=!!(npc.excluded && npc.dead && !actor.srdFollowers.size &&
        ![...state.srdEffects].some(e=>e.target===npc || e.actor===npc && !e.persistentObject))
    row.sceneIntact=scene===JSON.stringify(state.scene)
}

export function profileMatches(p,raw) {
    return p.kind===raw.srd.kind && p.name===raw.name && p.hp===raw.maxHP &&
        p.width===raw.size.width && p.height===raw.size.height && p.depth===raw.depth &&
        p.rank===raw.srd.sizeRank && p.fly===raw.movement.fly && p.swim===raw.movement.swim &&
        p.waterOnly===(raw.movement.swim>0 && !raw.movement.walk && !raw.movement.fly) &&
        p.canFight===raw.actions.some(a=>a.executable && !a.disabled) &&
        isDeepStrictEqual(p.ammo,raw.srd.ammoKinds)
}

export function exerciseSummons(monsters) {
    return monsters.filter(eligibleSource).map(doc=>{
        const before=JSON.stringify(doc)
        const key=doc.system.identifier,p=profileFor(doc._id)
        const row={key,uuid:"Compendium.dnd5e.monsters.Actor."+doc._id,canFight:p?.canFight,
            cards:[],effects:[],paid:[],issues:[]}
        try {
            if (!p || p.key!==key || p.uuid!==row.uuid) throw Error("Нет соответствующего профиля")
            const raw=project(doc)
            raw.actions=raw.actions.filter(a=>a.id!=="fallback-basic-attack")
            const clone=instantiate(raw.constructor,p,raw.id,raw.team)
            row.cards=cards(doc,clone)
            row.matched=isDeepStrictEqual(plain(raw),plain(clone)) && p.cr===doc.system.details.cr &&
                profileMatches(p,raw)
            play(p,row)
        } catch(e) { row.issues.push(e.message) }
        row.sourceIntact=before===JSON.stringify(doc)
        return row
    }).sort((a,b)=>a.key.localeCompare(b.key,"en"))
}
