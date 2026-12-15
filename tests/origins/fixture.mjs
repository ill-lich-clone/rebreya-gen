import {setup} from "../srd/duel.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
export const rule=(key,params={})=>({key,...params})
export function add(actor,...entries){
    const profile=actor.srd.origins??={id:"sample",source:"rebreya",rules:{}}
    for(const {key,uses,...parameters} of entries){
        const entry={key,uses,...parameters}
        if(uses){
            entry.resource="origin:"+key
            actor.pools[entry.resource]=uses==="pb"?actor.proficiencyBonus:uses
        }
        ;(profile.rules[key]??=[]).push(entry)
    }
    return actor
}
export const strike=fields=>new CombatActionModel({id:"swing",name:"Удар",type:"attack",actionSlot:"action",
    attackBonus:8,range:5,reach:5,tags:["weaponAttack","mwak","melee","str"],damageType:"bludgeoning",damageFormula:"1d6+3",...fields})
export function context(...entries) {
    const c=setup([])
    c.event=srdEvent
    c.action=strike()
    c.actor.actions=[c.action]
    c.target.actions=[strike()]
    c.state.srdTurn=1
    c.actor.proficiencyBonus=3
    c.actor.level=5
    add(c.actor,...entries)
    c.hit=(amount,action=c.action)=>c.sim.applyDamage(c.state,c.actor,c.target,action,amount,c.roundStats,{roller:c.roller})
    c.hurt=(amount,action=c.action)=>c.sim.applyDamage(c.state,c.target,c.actor,action,amount,c.roundStats,{roller:c.roller})
    c.turn=actor=>c.event({...c,actor},"start")
    c.attempt=(target=c.target,action=c.action)=>c.sim.resolveAttackDamage(c.state,c.actor,target,action,c.roller,c.roundStats)
    c.roll=f=>c.roller=new DiceRoller(()=>f)
    return c
}
