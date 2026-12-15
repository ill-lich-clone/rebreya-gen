import {context,rule} from "./fixture.mjs"
import {fighter} from "../srd/duel.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {originActions} from "../../scripts/origins/actions.mjs"

export function battle(...entries){
    const c=context(...entries)
    c.actor.actionSlotsRemaining=1
    c.actor.bonusSpent=false
    c.state.turn={actor:c.actor}
    c.prepare=()=>originActions(c.actor,CombatActionModel)
    c.get=(key,mode)=>c.actor.actions.find(a=>a.srd?.originKey===key && (!mode || a.srd.originVariant===mode))
    c.resolve=(key,mode)=>c.sim.resolveTurnAction(c.state,c.actor,c.get(key,mode),c.roller,c.roundStats)
    c.next=()=>{
        c.state.round++
        c.actor.actionSlotsRemaining=1
        c.actor.disengaged=c.actor.bonusSpent=c.actor.turnActionSpent=false
        c.turn(c.actor)
    }
    c.ally=(id,props)=>{const a=fighter(id,"party",[],props);c.state.combatants.push(a);return a}
    c.enemy=(id,props)=>{const a=fighter(id,"enemy",[],props);c.state.combatants.push(a);return a}
    c.prepare()
    return c
}
export const breath=(fields={})=>rule("breath",{range:15,slot:"action",shape:"cone",damage:"fire",ability:"con",save:"dex",uses:1,...fields})
