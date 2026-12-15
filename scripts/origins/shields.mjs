import {active,has,mod,sizeRank,takeReaction} from "../srd/core.mjs"
import {originRule} from "./rules.mjs"

export function shieldBonus(ctx,a){
    const save=originRule(a,"shield-save")
    if(!save || !a.srd.carriesShield || !active(ctx,a))return 0
    return save.mode==="replace"?Math.max(0,(a.srd.shieldBonus??2)-mod(a,"dex")):2
}

// Announce before the die. This is a real reaction, not a prediction
// made while the AI is estimating possible spell damage.
export function raiseShield(ctx,t){
    if(!t.srd?.carriesShield || t.srd.evasion || !originRule(t,"shield-master") ||
        !active(ctx,t) || !takeReaction(t))return false
    const name="Поднять щит"
    t.actionUses[name]=(t.actionUses[name]??0)+1
    ctx.sim.emit(ctx.state,"origin",t,{name,targetId:t.id})
    return true
}

function adjacent(state,a,t){
    return t.team===a.team && t!==a && t.currentHP>0 && !t.dead && t.engaged!==false && !t.srdIsolated &&
        sizeRank(t)<=sizeRank(a) && a.position && t.position &&
        state.world?.lineOfEffect?.(a,t)!==false && (state.world?.distance?.(a,t)??state.shieldDistance(a,t))<=5
}
export function shieldCover(state,t){
    for(const a of state.shieldBearers){
        if(!a.srd?.carriesShield || !originRule(a,"shield-cover") || a.currentHP<=0 || a.dead || a.engaged===false ||
            a.srdIsolated || has(a,"incapacitated") || has(a,"unconscious") || !adjacent(state,a,t))continue
        // The same ally is chosen regardless of the order in which potential
        // attacks are evaluated. Prefer the lowest armor class.
        let chosen
        for(const other of state.combatants)if((!chosen || other.AC<chosen.AC) && adjacent(state,a,other))chosen=other
        if(chosen===t)return true
    }
    return false
}
