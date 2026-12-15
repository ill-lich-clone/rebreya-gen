import assert from "node:assert/strict"
import {item,owner} from "./device-fixture.mjs"
import {trial} from "../../tools/combat-origin-context.mjs"
import {srdActionScore,srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {fighter} from "./duel.mjs"
import {dice} from "./monster-powers-fixture.mjs"
import {attachWorld} from "../../scripts/combat/scene-combat.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"

const pos=(x,y=2)=>({x,y,elevation:0})
const wall={id:"gate",c:[300,0,300,1300],door:1,ds:0,move:20,sight:20,sound:20,light:20}
const free=(x,y)=>({id:"obj"+x+y,position:pos(x,y),weight:1,size:{width:1,height:1}})
const find=(actor,key)=>actor.actions.find(a=>a.srd?.key===key && !a.disabled && a.executable)
const next=c=>{
    ++c.state.srdTurn
    ++c.state.round
    c.actor.actionSlotsRemaining=1
    c.actor.bonusSpent=c.actor.turnActionSpent=false
    c.actor.turnSpellCast={}
}
const end=(c,n)=>{for(let i=0;i<n;i++){next(c);srdEvent(c,"start");srdEvent(c,"end")}}
function setup(key,{items=[item(key)],extra=[],walls=[],light=true,x=7,objects=[]}={}){
    const c=trial(owner(items),extra)
    const {actor,target,state,sim}=c
    actor.position=pos(1)
    target.position=pos(x)
    c.start()
    state.scene=captureScene({id:"room",width:3400,height:1300,grid:{type:1,size:100,distance:5,units:"ft"},walls,
        environment:{globalLight:{enabled:light,bright:light}}})
    state.world=createSceneRuntime(state.scene)
    for (const t of state.combatants) attachWorld(state,t)
    state.world.setTokens(state.combatants)
    state.srdObjects=structuredClone(objects)
    const action=find(actor,key)
    assert.ok(action,key)
    const use=(value=.25,a=action)=>sim.resolveTurnAction(state,actor,a,typeof value==="number"?dice(value):value,c.roundStats)
    return {...c,action,use,score:()=>srdActionScore({...c,action})}
}
const field=(c,x)=>{
    const mage=fighter("mage","enemy",["antimagic-field"],{position:pos(x),engaged:true})
    c.state.combatants.push(mage)
    c.state.world.setTokens(c.state.combatants)
    assert.ok(resolveSrdAction({...c,actor:mage,action:find(mage,"antimagic-field")}))
    return mage
}
export {pos,wall,free,find,next,end,setup,field}
