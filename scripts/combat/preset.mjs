import {validRide} from "../origins/mount.mjs"
import {validBook} from "../origins/memory.mjs"
import {validAmmo} from "../origins/supplies.mjs"
import {validMagazines} from "../origins/arsenal.mjs"
import {validOriginAction} from "../origins/actions.mjs"
import {toggledGear,validMobility} from "../srd/mobility-gear.mjs"
import {validOrigins} from "../origins/registry.mjs"
import {validHandSelection} from "../srd/hand-source.mjs"
import {validHood} from "../srd/stealth-items.mjs"
import {validDisease} from "../srd/contagion.mjs"
import {validAlteration} from "../srd/alter-self.mjs"
import {validSizeChoice} from "../srd/size-change.mjs"
import {validResistanceArmor} from "../srd/resistance-armor.mjs"
import {validItemSummon} from "../srd/summon-item-sources.mjs"
import {beastForm,validBeast,validGiant,validKnown,validFormTarget} from "../srd/beast-forms.mjs"
import {validPassword} from "../srd/faithful-hound.mjs"
import {validEnhancement} from "../srd/enhance-ability.mjs"
import {CombatActionModel} from "../combat-simulator.mjs"
import { FoundryActorAdapter } from "../foundry-actor-adapter.mjs"
import {validFixedSummon,validMonsterTransfer} from "./monster-origin.mjs"

const record=value=>value!==null && typeof value==="object" && !Array.isArray(value)
const records=list=>Array.isArray(list) && list.every(record)
const point=p=>record(p) && Number.isFinite(p.x) && Number.isFinite(p.y) &&
    (p.elevation==null || Number.isFinite(p.elevation))

function requireData(valid) {
    if (!valid) throw new Error("Некорректные данные пресета симулятора.")
}

function snapshotTokens(scene) {
    requireData(record(scene) && point(scene.bounds) && Number.isFinite(scene.bounds.width) &&
        Number.isFinite(scene.bounds.height) && scene.bounds.width>=0 && scene.bounds.height>=0 &&
        Number.isFinite(scene.grid?.feet) && scene.grid.feet>0 && records(scene.tokens))
    for(const key of ["levels","walls","regions","tiles","objects","lights"]) {
        requireData(records(scene[key]??=[]))
    }
    requireData(Array.isArray(scene.warnings??=[]) && scene.warnings.every(w=>typeof w==="string"))
    for(const region of scene.regions) {
        requireData(records(region.behaviors) && records(region.shapes) && Array.isArray(region.levels??=[]))
        for(const shape of region.shapes) {
            if(shape.type==="polygon") requireData(Array.isArray(shape.points) && shape.points.length>=6 &&
                shape.points.length%2===0 && shape.points.every(Number.isFinite))
            else requireData(point(shape) && (shape.type==="rectangle"
                ? [shape.width,shape.height] : [shape.radiusX??shape.radius,shape.radiusY??shape.radius])
                .every(value=>Number.isFinite(value) && value>=0))
        }
        for(const behavior of region.behaviors) {
            if(behavior.type==="dnd5e.difficultTerrain") requireData(Array.isArray(behavior.types??=[]) && Array.isArray(behavior.ignoredDispositions??=[]))
            if(behavior.type==="modifyMovementCost") requireData(record(behavior.difficulties))
        }
    }
    for(const light of scene.lights) requireData(point(light) && Array.isArray(light.levels??=[]))
    for(const wall of scene.walls??[]) {
        requireData(Array.isArray(wall.c) && wall.c.length===4 && wall.c.every(Number.isFinite) && Array.isArray(wall.levels))
    }
    const ids=new Set()
    for(const token of scene.tokens) {
        requireData(token.id && !ids.has(token.id) && point(token.position))
        ids.add(token.id)
    }
    return ids
}

// Decode everything first so failures keep the open inputs and their recorded series together.
export function readPreset(raw,isGM) {
    const data=JSON.parse(raw)
    requireData(record(data) && (data.version===undefined || [1,2].includes(data.version)) &&
        records(data.combatants) && record(data.options??{}) && records(data.removedTokens??[]))
    const scene=data.scene??null
    requireData(scene===null || isGM)
    const tokens=scene===null?null:snapshotTokens(scene)
    if (scene) {
        for (const k of ["night","outdoors"]) requireData(scene[k]==null || typeof scene[k]==="boolean")
        if (scene.night && scene.globalLight?.sunlight) scene.night=false
    }
    const row=entry=>{
        requireData((entry.team==null || ["party","enemy","neutral"].includes(entry.team)) &&
            validRide(entry.srd?.ride) && validOrigins(entry) && validBook(entry) && validMagazines(entry) && validResistanceArmor(entry.srd?.wards?.resistanceArmor) &&
            validKnown(entry.srd?.seenBeasts) && validPassword(entry.srd?.spokenPassword) && records(entry.actions??[]) && (entry.position==null || point(entry.position)))
        function checkAction(action,nested=false){
            // Origin actions belong to a single top-level source. Wrapping
            // one as part of a manual multiattack would skip its cost.
            requireData(!nested || action.srd?.originKey===undefined)
            requireData(records(action.attacks??[]) && validFixedSummon(action) && validItemSummon(action))
            requireData(validOriginAction(entry,action,CombatActionModel) && validAmmo(action,entry))
            if (action.srd?.key==="monster-teleport") requireData(validMonsterTransfer(action))
            if (action.srd?.key==="adjust-hood") requireData(validHood(entry,action))
            if (toggledGear(action.srd?.key)) requireData(validMobility(entry,action))
            if (action.srd?.key==="contagion") requireData(validDisease(action.srd.disease))
            if (action.srd?.key==="arcane-hand") requireData(validHandSelection(action.srd,scene?.objects))
            if (action.srd?.key==="alter-self") requireData(validAlteration(action.srd.alterMode))
            if (action.srd?.key==="enlarge-reduce") {
                const {objectId}=action.srd
                requireData(validSizeChoice(action.srd) && (!objectId || objectId.startsWith("dropped:") ||
                    scene?.objects.some(o=>o.id===objectId)))
            }
            if (action.srd?.key==="polymorph") requireData(validFormTarget(action.srd.formTarget))
            if (action.srd?.key==="giant-insect") requireData(validGiant(action.srd.formProfile))
            else if (beastForm(action.srd?.key)) requireData(validBeast(action.srd.formProfile))
            if (action.srd?.key==="animal-shapes") {
                const {formSelf,formProfiles}=action.srd
                requireData((formSelf==null || typeof formSelf==="boolean") && (formProfiles==null ||
                    record(formProfiles) && Object.entries(formProfiles).every(([k,v])=>k && v!=null && validBeast(v))))
            }
            if (action.srd?.key==="enhance-ability") requireData(validEnhancement(action.srd.ability))
            if (action.srd?.key==="faithful-hound") requireData(validPassword(action.srd.houndPassword))
            for(const field of ["components","alternatives"]){
                const children=action[field]
                if(children==null)continue
                requireData(records(children))
                for(const child of children)checkAction(child,true)
            }
        }
        for(const action of entry.actions??[])checkAction(action)
        if(entry.srd?.book)for(const action of entry.srd.book.reserve)checkAction(action)
        if(tokens && entry.tokenId) requireData(tokens.delete(entry.tokenId))
        const normalized=FoundryActorAdapter.fromManualRow(entry,entry.team??"enemy")
        return {...normalized,...entry,maxHP:normalized.maxHP,currentHP:normalized.currentHP,
            actions:entry.actions??normalized.actions}
    }
    const combatants=data.combatants.map(row)
    const removedTokens=new Map()
    for(const entry of data.removedTokens??[]) {
        requireData(scene && entry.tokenId)
        removedTokens.set(entry.tokenId,row(entry))
    }
    return {scene,combatants,removedTokens,options:data.options,workerCount:data.workerCount??"auto"}
}
