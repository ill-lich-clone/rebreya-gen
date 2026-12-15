import {setup} from "./duel.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"

export function verticalScene(keys,{enemy=[],extra=[],walls=[],ceiling=150,x=5,regions=[],diagonals,lights=[],flags,levels,globalLight=true,tiles=[]}={}) {
    const ctx=setup(keys,enemy,extra)
    const {actor,target,sim,state}=ctx
    const snapshot=captureScene({id:"field",width:2400,height:1500,lights,flags,tiles,grid:{type:1,size:100,distance:5,units:"ft",diagonals},
        levels:levels ?? [{id:"base",elevation:{bottom:0,top:ceiling}}],walls,regions,
        environment:{globalLight:{enabled:globalLight,bright:globalLight}}})
    actor.position={x:1,y:2,elevation:0,levelId:"base"}
    target.position={x,y:2,elevation:0,levelId:"base"}
    target.start=true
    startEncounter(sim,state,snapshot)
    state.roller=ctx.roller
    state.srdTurn=1
    state.turn={...ctx}
    return ctx
}
export function attack(range=60) {
    return new CombatActionModel({id:"test"+range,name:"strike",type:"attack",attackBonus:12,
        range,damageFormula:"5",tags:["weaponAttack",range>10?"ranged":"melee"]})
}
