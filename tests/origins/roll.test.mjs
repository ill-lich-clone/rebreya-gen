import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"

function rolling(){
    const c=battle()
    add(c.target,rule("roll-away",{uses:2}))
    c.actor.position={x:1,y:1}
    c.target.position={x:2,y:1}
    c.roll(.5)
    return c
}
test("Удачный перекат заявляется до броска, половинит урон и смещает на десять футов без провокации",()=>{
    for(const hit of [true,false]){
        const c=rolling(),t=c.target,hp=t.currentHP
        const attack=strike({attackBonus:hit?10:-10,damageFormula:"2d6+3"})
        assert.equal(c.attempt(t,attack),hit)
        assert.equal(t.pools["origin:roll-away"],1)
        assert.equal(t.reactionAvailable,false)
        assert.equal(c.actor.reactionAvailable,true)
        assert.equal(hp-t.currentHP,hit?5:0)
        assert.equal(c.sim.distance(c.state,c.actor,t),15)
    }
})
test("Перекат требует прямой свободный путь, запас движения, реакцию и рукопашную атаку",()=>{
    for(const obstacle of ["wall","limit","grip","reaction","ranged","depleted"]){
        const c=rolling(),t=c.target
        if(obstacle==="wall"){
            c.state.world=createSceneRuntime(captureScene({width:700,height:100,grid:{size:100,distance:5,type:1,units:"ft"},
                environment:{globalLight:{enabled:true,bright:true}},walls:[{id:"barrier",c:[400,0,400,100],move:1,sight:1}]}))
            c.actor.position.y=t.position.y=0
        }
        if(obstacle==="grip")t.conditions.push({id:"grappled"})
        if(obstacle==="limit")t.movementSpent=c.sim.fullMovement(t)-10
        if(obstacle==="reaction")t.reactionAvailable=false
        if(obstacle==="depleted")t.pools["origin:roll-away"]=0
        const uses=t.pools["origin:roll-away"]
        const hit=obstacle==="ranged"?strike({range:80,tags:["weaponAttack","rwak","ranged"]}):c.action
        assert.ok(c.attempt(t,hit),obstacle)
        assert.equal(t.pools["origin:roll-away"],uses,obstacle)
        assert.equal(t.position.x,2,obstacle)
    }
})
test("После переката следующий удар серии требует снова подойти к цели",()=>{
    for(const feet of [0,15]){
        const c=rolling()
        c.actor.movementSpent=c.sim.fullMovement(c.actor)-feet
        const twin=strike({attacks:[c.action.attacks[0],c.action.attacks[0]]})
        assert.equal(twin.attacks.length,2)
        const {actor,target:t,state,roller,roundStats}=c,hp=t.currentHP
        c.sim.resolveOffense(state,actor,twin,roller,roundStats)
        assert.equal(hp-t.currentHP,feet?10:3)
        assert.equal(c.sim.distance(state,actor,t),feet?5:15)
    }
})
