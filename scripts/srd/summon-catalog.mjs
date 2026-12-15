import {rows} from "./summon-data.mjs"
import {rows as reinforcements} from "./arrival-data.mjs"

const index=new Map(), builders=new Map()
const register=(data,registry)=>Object.freeze(data.map(([meta,build])=>{
    const profile=Object.freeze({...meta,uuid:"Compendium.dnd5e.monsters.Actor."+meta.id,
        ...(meta.ammo && {ammo:Object.freeze([...meta.ammo])})})
    for(const key of [meta.key,meta.id,profile.uuid]) registry.set(key,profile)
    builders.set(profile,build)
    return profile
}))
export const summonIndex=register(rows,index)
const extras=new Map()
register(reinforcements,extras)
export const profileFor=key=>index.get(key)
export const arrivalProfile=key=>key==="wolf" ? profileFor(key) : extras.get(key)

// Rebuild the same combat model as an ordinary Actor without retaining an
// Actor document, mutable instance or a reference into a previous fight.
export function instantiate(Model,profile,id,team) {
    const build=builders.get(profile)
    if (!build) throw new Error("Неизвестный профиль призыва")
    const npc=new Model({...build(),name:profile.name,id,baseId:id,team})
    npc.creatureType=profile.kind
    npc.summonProfile=profile.key
    return npc
}

// Only build this small read-only action list if a result actually contains
// a second generation. The worker cannot supply the parent's spell or price.
const nested=new Map()
export function profileCasts(profile) {
    const build=builders.get(profile)
    if (!build) return
    if (!nested.has(profile)) {
        const spells=build().actions.filter(a=>a.executable && !a.disabled && a.srd?.key)
        for (const a of spells) {
            Object.freeze(a.srd)
            for (const c of a.costs ?? []) Object.freeze(c)
            Object.freeze(a.costs)
            Object.freeze(a)
        }
        nested.set(profile,Object.freeze(spells))
    }
    return nested.get(profile)
}
