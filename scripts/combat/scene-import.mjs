import {tokenRide} from "../origins/mount.mjs"
import { captureScene } from "../scene/scene.mjs"
import { FoundryActorAdapter } from "../foundry-actor-adapter.mjs"

export function sceneEncounter(source) {
    if (!source) throw new Error("Сначала откройте сцену.")
    // Retain live documents only for this import, never in the snapshot.
    const tokenActors=new Map()
    let rides
    const scene = captureScene(source,{tokenActors,onToken(id,token){
        const ride=tokenRide(token,source.id??source._id)
        if(ride)(rides??=new Map()).set(id,ride)
    }})
    const combatants = []
    for (const token of scene.tokens) {
        if (!tokenActors.has(token.id)) continue
        const actor=tokenActors.get(token.id)
        if (!actor) {
            scene.warnings.push(`${token.name} — нет связанного персонажа, останется на карте.`)
            continue
        }
        const team = token.disposition === 1 || actor.hasPlayerOwner && token.disposition !== -1 ? "party"
            : token.disposition === -1 ? "enemy" : "neutral"
        const fighter = FoundryActorAdapter.fromActor(actor, {team,tokenId:token.id,
            source:{ride:rides?.get(token.id),position:token.position,size:token.size,img:token.img}})
        for (const [key,range] of Object.entries(token.senses)) fighter.senses[key]=Math.max(fighter.senses[key]??0,Number(range)||0)
        Object.assign(fighter,{id:token.id, baseId:token.id, name:token.name, quantity:1,
            position:{...token.position}, size:{...token.size}, hidden:token.hidden, depth:token.depth, team,
            weight:token.weight,anchored:token.anchored,handhold:token.handhold,flying:token.flying,
            light:token.light, rotation:token.rotation, sight:token.sight})
        combatants.push(fighter)
    }
    return {scene,combatants,warnings:scene.warnings}
}
