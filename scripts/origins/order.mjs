import {originRule} from "./rules.mjs"
import {self} from "./active-common.mjs"

const live=a=>a.engaged!==false && !a.dead && a.currentHP>0 && !a.srdIsolated && !a.srdBanished
const first=(sim,state)=>sim.initiativeOrder(state).find(live)
const strikes=a=>a.actions.some(eligible)
const eligible=a=>a.type==="attack" && a.actionSlot==="action" && !a.disabled &&
    a.tags?.includes("weaponAttack") && !a.tags.includes("spell") && !a.tags.includes("loading") &&
    !a.tags.includes("noExtraAttack") && !a.components?.length && !a.srd?.specialThrow

export function initialSwap(sim,state,swappers){
    const opener=first(sim,state)
    if(!opener || originRule(opener,"swift-action"))return
    const ally=swappers.find(a=>live(a) && opener.team===a.team && opener.initiative>a.initiative &&
        originRule(a,"swift-action") && strikes(a) && !opener.srd?.features?.assassinate)
    if(!ally)return
    const value=opener.initiative
    opener.initiative=ally.initiative
    ally.initiative=value
    state.initiativeOrder=null
    sim.logSetup(state,ally.name+" и "+opener.name+" меняются инициативой")
}

function queue(state,a,amount){
    const changes=state.orderChanges??=new Map()
    const was=changes.get(a)
    changes.set(a,{at:state.round+1,amount:(was?.amount??0)+amount})
}
export function applyOrder(state){
    for(const [a,change] of state.orderChanges){
        if(change.at>state.round)continue
        a.initiative+=change.amount
        state.orderChanges.delete(a)
        state.initiativeOrder=null
    }
}
export function swiftStart({actor:a,sim,state}){
    delete a.swiftAttack
    if(!state.options.useInitiative || a.srdSlowed || a.srdPossessed || a.srdFetid ||
        state.turn?.actor!==a || first(sim,state)!==a || !strikes(a) || !sim.canAct(a))return
    const r=originRule(a,"swift-action")
    const after=a.initiative-r.cost
    a.swiftAttack={turn:state.srdTurn,cost:r.cost,critical:!state.combatants.some(t=>t!==a && live(t) && t.initiative>=after)}
}
export function swiftBlow(sim,state,a,action,attacks){
    const grant=a.swiftAttack
    if(grant.turn!==state.srdTurn || state.turn?.actor!==a || a.srdSlowed || !eligible(action) || !attacks.length)return
    delete a.swiftAttack
    queue(state,a,-grant.cost)
    const name="Стремительное действие"
    a.actionUses[name]=(a.actionUses[name]??0)+1
    sim.emit(state,"origin",a,{name})
    attacks.push({...attacks[0],swiftCritical:grant.critical})
}

const swap={
    variants:()=>["up","down"],
    data:(a,r,v)=>({name:"Инициативный боец · "+(v==="up"?"+":"−")+r.distance,actionSlot:"bonus"}),
    targets:self,
    allowed:({state,actor})=>state.options.useInitiative && actor.orderShiftTurn!==(state.srdTurn??0),
    score({actor:a,action,state},ts,r){
        const current=a.initiative+(state.orderChanges?.get(a)?.amount??0)
        const increase=action.srd.originVariant==="up"
        const ahead=t=>live(t) && t!==a && t.initiative>=current && t.initiative<current+r.distance
        if(increase){
            if(state.combatants.some(t=>ahead(t) && t.team!==a.team))return 6
            if(originRule(a,"swift-action") && state.combatants.some(ahead))return 5
            return state.combatants.some(t=>live(t) && t.team!==a.team && t.initiative>=current)?1:0
        }
        if(!a.srd.features?.["sneak-attack"])return 0
        const crossed=state.combatants.filter(t=>live(t) && t.initiative<current && t.initiative>current-r.distance)
        return crossed.length && crossed.every(t=>t.team===a.team) && !state.combatants.some(t=>t!==a && live(t) &&
            t.team===a.team && t.initiative>=current)?2:0
    },
    run({actor:a,state,action},ts,r){
        a.orderShiftTurn=state.srdTurn??0
        queue(state,a,action.srd.originVariant==="up"?r.distance:-r.distance)
    }
}
export const orderPowers={"initiative-swap":swap}
