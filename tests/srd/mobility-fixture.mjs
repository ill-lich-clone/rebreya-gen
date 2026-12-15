import assert from "node:assert/strict"
import {item} from "./device-fixture.mjs"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"

export const [ring,shoes,speed,winged,wings,dose]="ring-of-water-walking slippers-of-spider-climbing boots-of-speed winged-boots wings-of-flying potion-of-climbing".split(" ")
export const wall=(door=0)=>({id:"support",c:[100,0,100,1400],door,ds:0,move:20,sight:20})
export const strip=type=>({id:"terrain",shapes:[{type:"rectangle",x:0,y:0,width:1800,height:1400}],
    behaviors:[{type:"dnd5e.difficultTerrain",system:{types:[type]}}]})
export function wear(keys,{change=()=>{},walk=25,swim=0,fly=0}={}) {
    const gear=keys.map((k,i)=>({...item(k),id:"gear"+i}))
    const doc={type:"character",id:"pc",name:"pc",items:gear,system:{details:{level:5},
        abilities:{str:{value:10,mod:0},con:{value:14,mod:2}},skills:{ath:{value:1}},
        attributes:{hp:{value:45,max:45},prof:3,ac:{calc:"default"},movement:{units:"ft",speeds:{walk,fly,swim}}}}}
    change(doc,gear,doc.system)
    const source=JSON.stringify(doc)
    const actor=imported(doc)
    assert.equal(JSON.stringify(doc),source)
    return actor
}

export function route(keys,{walls=[],x=2,z=0,ceiling=80,regions=[],levels,actor=wear(keys),turn=true}={}) {
    const c=trial(actor),{target,state,sim,roller,roundStats}=c
    const snapshot=captureScene({id:"terrain",width:1800,height:1400,grid:{type:1,size:100,distance:5,units:"ft"},
        levels:levels ?? [{id:"base",elevation:{bottom:0,top:ceiling}}],walls,regions,
        environment:{globalLight:{enabled:true,bright:true}}})
    actor.position={x:1,y:2,elevation:0,levelId:"base"}
    target.position={x,y:2,elevation:z,levelId:"base"}
    target.start=true
    if (turn) actor.actions.push(attack(5))
    startEncounter(sim,state,snapshot)
    actor.movementSpent=actor.diagonalSteps=0
    const path=()=>state.world.path(actor,target,5,state.combatants)
    const move=()=>sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    const cost=()=>path().reduce((n,step)=>n+step.cost,0)
    const gear=actor.actions.find(a=>a.sourceId==="gear0")
    const next=()=>{
        state.round++
        state.srdTurn++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=actor.bonusSpent=false
        actor.movementSpent=actor.diagonalSteps=0
    }
    return {...c,path,move,cost,gear,next}
}

export function suppress(c) {
    const actor=c.target
    const key="antimagic-field"
    const action=fighter(actor.id,actor.team,[key]).actions.find(a=>a.srd?.key===key)
    actor.spellSlots={8:{value:1,max:1}}
    assert.ok(resolveSrdAction({...c,actor,action}))
    return c.state.srdZones.find(e=>e.key===key)
}
