// Only NPCs get virtual stocks. They never come from, or write to, a
// compendium stack. All attacks in a category share one per-combatant pool.
const specs={
    thrown:{key:"npc:thrown",label:"Метательные снаряды",formula:"1к6+2",min:3,max:8},
    arrows:{key:"npc:arrows",label:"Стрелы и болты",formula:"2к8+4",min:6,max:20}
}
export const npcPoison=(actor,item)=>actor?.type==="npc" && item?.type==="consumable" && item.system?.type?.value==="poison"

export function projectileKind(item) {
    if (item?.type!=="weapon" || !item.system) return
    const system=item.system
    const id=system.identifier || system.type?.baseItem
    if (id==="dwarven-thrower") return
    const props=system.properties
    const has=p=>props?.has?.(p) || props?.includes?.(p)
    if (has("thr") || id==="rock" || id==="sling" || system.ammunition?.type==="slingBullet") return "thrown"
    if (has("amm") || system.ammunition?.type || /^(?:(?:long|short)bow|(?:hand|light|heavy)-?crossbow)$/.test(id)) return "arrows"
}

export function npcProjectile(actor,kind,srd,thrownWeapon=false) {
    const {key,label,min}=specs[kind]
    const types=actor.srd.ammoKinds??=[]
    if (!types.includes(kind)) types.push(kind)
    return {...srd,ammunition:[{key,label,cost:1,remaining:min,stock:kind,counter:key+":fired"}],...(thrownWeapon && {thrownPool:key})}
}

export function rollNpcStocks(state,rng,actors=state.combatants) {
    for (const actor of actors) {
        const kinds=actor.srd?.ammoKinds
        if (!kinds?.length) continue
        const initial=actor.initialAmmo={}
        for (const kind of kinds) {
            const spec=specs[kind]
            if (!spec) continue
            const n=kind==="thrown" ? 3+Math.floor(rng()*6) : 6+Math.floor(rng()*8)+Math.floor(rng()*8)
            initial[kind]=actor.pools[spec.key]=n
            actor.pools[spec.key+":fired"]=0
            if (state.options.showDebugRun)
                state.log.push("Боезапас · "+actor.name+" · "+spec.label+" ("+spec.formula+") — "+n)
        }
    }
}

export function validAmmunition(stocks,kinds) {
    if (!kinds?.length) return stocks===undefined
    if (!stocks || typeof stocks!=="object" || Array.isArray(stocks) || Object.keys(stocks).length!==kinds.length) return false
    for (const kind of kinds) {
        const spec=specs[kind], row=stocks[kind]
        if (!spec || !row || row.label!==spec.label || row.formula!==spec.formula ||
            !Number.isSafeInteger(row.initial) || row.initial<spec.min || row.initial>spec.max ||
            !Number.isSafeInteger(row.remaining) || row.remaining<0 || row.remaining>row.initial ||
            !Number.isSafeInteger(row.fired) || row.fired<row.initial-row.remaining ||
            kind==="arrows" && row.fired!==row.initial-row.remaining) return false
    }
    return true
}
export function ammoSnapshot(actor,previous) {
    if (!actor.initialAmmo) return
    if (previous && actor.srd?.ammoKinds?.every(kind=>{
        const old=previous[kind], key=specs[kind].key
        return old?.initial===actor.initialAmmo[kind] && old.remaining===actor.pools[key] && old.fired===actor.pools[key+":fired"]
    })) return previous
    const ammo=remainingAmmo(actor)
    for (const stock of Object.values(ammo)) Object.freeze(stock)
    return Object.freeze(ammo)
}
export function remainingAmmo(actor) {
    const ammo={}
    for (const [kind,initial] of Object.entries(actor.initialAmmo)) {
        const {key,label,formula}=specs[kind]
        ammo[kind]={initial,remaining:actor.pools[key],fired:actor.pools[key+":fired"],label,formula}
    }
    return ammo
}
