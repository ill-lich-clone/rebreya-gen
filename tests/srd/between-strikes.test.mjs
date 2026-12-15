import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {monster} from "./monster-fixture.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"

async function pair(scene,actorType="scout",x=6,walls=[]) {
    let c
    if (scene) {
        const extra=fighter("extra","party",[],{position:{x,y:2,elevation:0,levelId:"base"}})
        const s=verticalScene([],{x:2,extra:[extra],walls})
        const actor=Object.assign(s.target,await monster("Scout"),{id:"attacker",position:s.target.position,engaged:true})
        c={...s,actor,target:s.actor,other:extra}
    } else {
        const extra=fighter("extra","party",[],{position:{x,y:1}})
        c={...await encounter("Scout","Multiattack",[extra]),other:extra}
    }
    c.state.turn={...c}
    c.state.options.useTacticalVariance=false
    c.roller.d20Result=()=>({value:16,rolls:[16],mode:"normal"})
    c.target.currentHP=1
    c.target.AC=10
    c.actor.movementSpent=0
    c.actor.bonusSpent=false
    c.action=c.actor.actions.find(a=>a.components?.[0]?.name==="Shortsword")
    if (actorType==="extra") {
        c.action=new CombatActionModel({id:"a",name:"Две атаки",type:"attack",attackBonus:12,attackCount:2,
            damageFormula:"5",tags:["melee","mwak","weaponAttack","extraAttack"],range:5})
        c.actor.actions=[c.action]
    }
    c.run=()=>c.sim.resolveOffense(c.state,c.actor,c.action,c.roller,c.roundStats)
    return c
}
check("a second attack uses the remaining movement on the same turn after knocking down a foe",async()=>{
    for(const scene of [true,false]) for(const kind of ["scout","extra"]) {
        const c=await pair(scene,kind)
        c.run()
        assert.equal(c.target.currentHP,0)
        assert.ok(c.other.damageTaken>0,kind+" scene="+scene)
        assert.equal(c.actor.movementSpent,15)
        assert.ok(c.actor.turnActionSpent)
        assert.ok(!c.actor.bonusSpent)
        assert.equal(c.actor.actionUses.Dash,undefined)
    }
})
check("no movement between strikes during reactions, beyond budget, through a wall or towards an unseen foe",async()=>{
    for(const reason of ["reaction","budget","blocked","hidden"]) {
        const c=await pair(true)
        if(reason==="reaction") c.state.turn.actor=c.target
        if(reason==="budget") c.actor.movementSpent=25
        if(reason==="blocked") c.state.world.path=()=>[]
        if(reason==="hidden") c.other.hidden=true
        c.run()
        assert.equal(c.target.currentHP,0,reason)
        assert.equal(c.other.damageTaken,0,reason)
        assert.equal(c.actor.position.x,2,reason)
        assert.equal(c.actor.actionUses.Dash,undefined)
    }
})

check("a visible but long detour cannot consume the movement needed for a reachable second hit",async()=>{
    const c=await pair(true,"scout",4,[{id:"glass",c:[300,0,300,700],move:1,sight:0}])
    const easy=fighter("open","party",[],{position:{...c.other.position,x:0,y:5}})
    easy.engaged=true
    c.state.combatants.push(easy)
    c.state.world.setTokens(c.state.combatants)
    c.actor.movementSpent=15
    c.other.currentHP=2
    const route=c.state.world.path(c.actor,c.other,5,c.state.combatants)
    assert.ok(c.state.world.canSee(c.actor,c.other))
    assert.ok(route.reduce((n,s)=>n+s.cost,0)>15)
    c.run()
    assert.equal(c.target.currentHP,0)
    assert.ok(easy.damageTaken>0)
    assert.equal(c.other.damageTaken,0)
    assert.ok(c.actor.movementSpent<=30)
    assert.equal(c.actor.actionUses.Dash,undefined)
})
check("the second strike of a paid action does not require a second charge after movement",async()=>{
    const c=await pair(true,"extra")
    c.action.uses=c.action.usesRemaining=1
    c.run()
    assert.equal(c.target.currentHP,0)
    assert.equal(c.action.usesRemaining,0)
    assert.ok(c.other.damageTaken>0)
})
