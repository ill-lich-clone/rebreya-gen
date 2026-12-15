import assert from "node:assert/strict"
import {devices,item,owner,trial,monster} from "./device-fixture.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"

export function prepared(key,patch={}) {
    const doc=item(key)
    Object.assign(doc.system,{equipped:false,attuned:false,...patch})
    return doc
}

export function activate(key,{doc=prepared(key),others=[],user,klass="fighter",scene,roll=.1}={}) {
    const actor=user??owner([doc,...others],klass)
    const foe=monster("foe","humanoid")
    actor.initiative=18
    actor.saveBonuses.con=18
    foe.currentHP=foe.baseMaxHP=foe.maxHP=450
    foe.AC=8
    foe.start=true
    const c=trial(actor,foe)
    const {sim,state,roller,roundStats}=c
    if(scene) {
        const {x=9,...options}=scene
        const map=captureScene({id:"test",width:2400,height:1200,
            grid:{size:100,distance:5,units:"ft",type:1},environment:{globalLight:{enabled:true,bright:true}},...options})
        actor.position={x:0,y:0,elevation:0}
        foe.position={x,y:0,elevation:0}
        startEncounter(sim,state,map)
    }
    state.roller=roller
    state.srdTurn=1
    let rolls=0
    state.summonRng=()=>{++rolls;return typeof roll==="number"?roll:roll()}
    actor.actionSlotsRemaining=1
    actor.bonusSpent=false
    const action=devices(actor).find(a=>a.srd?.key===key)
    assert.ok(action,key)
    const use=(a=action)=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    const party=()=>state.combatants.filter(t=>t.summonedById===actor.id)
    const turn=(t=actor)=>sim.runTurn(state,t,roller,roundStats)
    function next() {
        actor.actionSlotsRemaining=1
        actor.bonusSpent=actor.turnActionSpent=false
        actor.turnSpellCast={}
        ++state.round
        ++state.srdTurn
    }
    const hit=(t,n)=>sim.applyDamage(state,foe,t,{name:"test",tags:[]},n,roundStats,{roller})
    return {...c,doc,foe,action,use,party,next,hit,turn,rolls:()=>rolls}
}
