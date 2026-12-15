// Only a cast (or arrival of a summon) indexes recipients. Check distance and
// allegiance at use time so walking across the boundary requires no writes.
const encounters=new WeakMap()
export function rememberSpellAuras(state,t){
    if(state.spellAuras)encounters.set(t,state)
    else encounters.delete(t)
}
export function registerSpellAura(ctx,entry){
    if(!entry || entry.removed)return
    const {state,sim}=ctx
    if(!state.spellAuras){
        state.spellAuras=new Set()
        for(const t of state.combatants)rememberSpellAuras(state,t)
    }
    const source={entry,sim}
    state.spellAuras.add(source)
    entry.onDetach=()=>state.spellAuras.delete(source)
}
export function withinAura(state,sim,actor,t,radius=30){
    return actor===t || !t.excluded && !actor.excluded && !t.srdIsolated && !actor.srdIsolated &&
        sim.distance(state,actor,t)<=radius && state.world?.lineOfEffect?.(actor,t)!==false
}
export function spellAura(t,key){
    const state=encounters.get(t)
    if(!state)return
    for(const {entry,sim} of state.spellAuras){
        const a=entry.actor
        if(entry.key!==key || entry.removed || a.dead || a.currentHP<=0 ||
            (a.team!==t.team && t.team!=="neutral") || a!==t && (a.srdUncontrolled || t.srdUncontrolled))continue
        if(withinAura(state,sim,a,t))return a
    }
}
export const preservesLife=t=>!!spellAura(t,"aura-of-life")
export const purified=t=>!!spellAura(t,"aura-of-purity")
const cleansed=new Set(["deafened","frightened","blinded","poisoned","charmed","stunned","paralyzed"])
export const puritySave=(t,condition)=>cleansed.has(condition) && purified(t)

export function inWardingWind(t){
    const state=encounters.get(t)
    if(!state || !t?.position)return false
    for(const {entry,sim} of state.spellAuras){
        if(entry.key==="warding-wind" && !entry.removed && withinAura(state,sim,entry.actor,t,10))return true
    }
    return false
}
export const windDeaf=t=>inWardingWind(t) && !t.conditionImmunities?.includes("deafened")
