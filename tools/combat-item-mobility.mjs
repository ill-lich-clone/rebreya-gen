import assert from "node:assert/strict"
import {trial} from "./combat-origin-context.mjs"
import {captureScene,createSceneRuntime} from "../scripts/scene/scene.mjs"
import {CombatActionModel} from "../scripts/combat-simulator.mjs"
import {check} from "../scripts/srd/checks.mjs"

export const mobilityItems=new Set(["ring-of-water-walking","slippers-of-spider-climbing",
    "boots-of-speed","winged-boots","wings-of-flying","potion-of-climbing"])

export function checkMobility(doc,carrier) {
    const key=doc.system.identifier
    const ring=key==="ring-of-water-walking",shoes=key==="slippers-of-spider-climbing"
    const speed=key==="boots-of-speed",wings=key==="wings-of-flying",dose=key==="potion-of-climbing"
    const map=captureScene({id:"gear",width:1500,height:800,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}},levels:[{id:"base",elevation:{bottom:0,top:100}}],
        walls:shoes?[{id:"grip",c:[100,0,100,800],move:20,sight:20}]:[],
        regions:ring?[{id:"lake",shapes:[{type:"rectangle",x:0,y:0,width:1500,height:800}],
            behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["liquid"]}}]}]:[]})
    const hit=new CombatActionModel({id:"hit",name:"Контакт",type:"attack",range:5,attackBonus:10,
        damageFormula:"5",tags:["weaponAttack","melee"]})
    const variants=dose ? [null,{identified:false},{quantity:0}] :
        [null,{equipped:false},{magicAvailable:false},...ring?[]:[{attuned:false}]]
    for (const patch of variants) {
        const actor=carrier(doc,patch ?? {}).cloneForRun()
        const c=trial(actor),{target,sim,state,roller,roundStats}=c
        state.scene=map
        state.world=createSceneRuntime(map)
        actor.position={x:1,y:2,levelId:"base",elevation:0}
        actor.movementSpent=actor.diagonalSteps=0
        target.position={x:ring?8:speed?11:2,y:2,levelId:"base",elevation:ring||speed||dose?0:wings?45:20}
        state.world.setTokens(state.combatants)
        const a=actor.actions.find(a=>a.executable && !a.disabled && a.sourceId===doc._id)
        if (patch || !wings && !speed && !dose) assert.ok(!a)
        else {
            assert.equal(a?.actionSlot,speed?"bonus":"action")
            assert.ok(c.cast(a))
            assert.equal(actor.pools[(dose?"quantity:":"uses:")+doc._id],0)
            assert.equal(actor.actionSlotsRemaining,speed?1:0)
            assert.equal(actor.bonusSpent,speed)
            assert.ok(!c.cast(a))
        }
        assert.equal(actor.resourcesUsed,!patch && (wings || speed || dose) ? 1 : 0)
        if (ring || speed) {
            const path=state.world.path(actor,target,5,state.combatants)
            assert.equal(path.reduce((n,s)=>n+s.cost,0),ring?(patch?60:30):45)
            assert.equal(sim.availableMovement(actor),speed && !patch?60:30)
            if (!patch) {
                sim.prepareMovementForAction(state,actor,hit,roller,roundStats)
                assert.equal(actor.position.x,speed?10:7)
                assert.ok(!actor.actionUses.Dash)
            }
        } else if (dose) {
            assert.equal(actor.movement.climb || 0,patch?0:30)
            roller.d20=m=>m.advantage?15:4
            const roll=activity=>check(c,actor,"str",30,{skill:"ath",activity})
            assert.equal(roll("climb")-roll("grapple"),patch?0:11)
            assert.ok(!actor.concentration)
        } else {
            assert.equal(actor.movement[shoes?"climb":"fly"] || 0,patch?0:wings?60:30)
            sim.prepareMovementForAction(state,actor,hit,roller,roundStats)
            assert.equal(actor.position.elevation,patch?0:wings?40:15)
            if (!patch) assert.equal(actor.movementSpent,wings?40:15)
        }
    }
    return "movement"
}
