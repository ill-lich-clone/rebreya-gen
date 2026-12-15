import {prepare} from "./summon-fixture.mjs"
import {effect} from "../../scripts/srd/core.mjs"

export function hand({slot=5,scene={},mode,objectId,extra=[],direction}={}) {
    const c=prepare("arcane-hand",{scene:scene||undefined,slot,extra})
    const {actor,target,sim,state,action,roller,roundStats}=c
    if (mode) action.srd.handMode=mode
    if (objectId) action.srd.objectId=objectId
    if (direction) action.srd.handDirection=direction
    const current=()=>effect(actor,"arcane-hand")
    target.AC=1
    target.currentHP=target.maxHP=target.baseMaxHP=300
    roller.die=n=>n===20?14:1
    const entry=()=>current()
    const use=a=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    function command(mode,direction){
        const next=current().follow
        if (mode) next.srd.handMode=mode
        if (direction) next.srd.handDirection=direction
        else delete next.srd.handDirection
        return use(next)
    }
    return {...c,entry,command,use,object:()=>current()?.hand,slot:()=>actor.spellSlots[slot].value}
}
