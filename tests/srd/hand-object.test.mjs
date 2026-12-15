import test from "node:test"
import assert from "node:assert/strict"
import {hand} from "./arcane-hand-fixture.mjs"
import {fighter} from "./duel.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"

const walls=[200,400].map(y=>({id:"wall"+y,c:[0,y,2400,y],move:20,sight:20}))
function start({mode="guard",scene={walls},...opts}={}){
    const c=hand({mode,scene,...opts})
    const {target}=c
    assert.ok(c.cast())
    const e=c.entry()
    const strike=({bonus=10,type="slashing",formula="10",range=5,ammo=0,tags=[],...options}={})=>{
        const act=new CombatActionModel({
            id:"jab",name:"jab",type:"attack",range,attackBonus:bonus,damageFormula:formula,damageType:type,
            tags:["weaponAttack",range===5?"melee":"ranged",...tags],...options
        })
        if (ammo) {
            act.srd={ammunition:[{key:"arrows",cost:1,remaining:ammo,label:"arrow"}]}
            target.pools.arrows=ammo
        }
        target.actions.push(act)
        return act
    }
    const attack=(action,entry=e,t=target)=>srdEvent({...c,actor:t,action},"attackHand",{entry,action})
    const reset=()=>{target.actionSlotsRemaining=1;target.turnActionSpent=false}
    reset()
    return {...c,e,strike,attack,reset}
}

test("ordinary attacks can destroy the AC 20 object, without hurting anyone or crediting a kill",()=>{
    for (const mode of ["grasp","guard","fist"]){
        const c=start({mode}),{actor,target,e}=c
        const {hand:object}=e
        const hp=[target.currentHP,actor.currentHP]
        const follow=e.follow
        const weak=c.strike({bonus:5,ammo:2,range:80})
        assert.ok(c.attack(weak))
        assert.equal(target.pools.arrows,1)
        assert.equal(target.actionSlotsRemaining,0)
        assert.equal(object.hp,120)
        assert.equal(c.attack(weak),false)
        c.reset()
        assert.ok(c.attack(c.strike({bonus:6})))
        assert.equal(object.hp,110)
        for (const type of ["poison","psychic"]) {
            c.reset()
            assert.ok(c.attack(c.strike({formula:"99",type})))
            assert.equal(object.hp,110)
        }
        c.reset()
        c.roller.die=n=>n===20?20:3
        assert.ok(c.attack(c.strike({bonus:0,formula:"2d6+3"})))
        assert.equal(object.hp,95)
        c.reset()
        assert.ok(c.attack(c.strike({formula:"200"})))
        assert.equal(object.hp,0)
        assert.equal(c.state.srdHands.size,0)
        assert.equal(c.state.combatants.length,2)
        assert.deepEqual([target.currentHP,actor.currentHP],hp)
        assert.ok(!actor.concentration && !c.entry() && !actor.actions.includes(follow))
        assert.ok(!target.srdGuards?.size && !target.conditions.some(x=>x.id==="grappled"))
        c.next()
        assert.equal(c.use(follow),false)
        c.reset()
        assert.equal(c.attack(weak),false)
        assert.equal(target.pools.arrows,1)
    }
})

test("wrong target, wrong range, creature-only and empty ammunition decline before cost",()=>{
    const c=start()
    const bow=c.strike({range:80,ammo:1})
    assert.equal(c.attack(bow,{...c.e}),false)
    assert.equal(c.attack(c.strike({tags:["creatureOnly"]})),false)
    assert.equal(c.attack(c.strike({tags:["spell"]})),false)
    c.target.position.x=13
    assert.equal(c.attack(c.strike()),false)
    assert.equal(c.target.pools.arrows,1)
    c.target.pools.arrows=0
    assert.equal(c.attack(bow),false)
    assert.equal(c.target.actionSlotsRemaining,1)
    assert.equal(c.object().hp,120)
})

test("AI breaks a blocking hand instead of dodging and does not prefer a healthy hand to a clear attack",()=>{
    for (const blocked of [true,false]){
        const c=start()
        const {state,sim,actor,target,roller,roundStats,e}=c
        target.actions=[c.strike({formula:"23",range:blocked?5:80})]
        sim.takeTurn(state,target,roller,roundStats)
        assert.equal(e.hand.hp,blocked?97:120)
        assert.equal(actor.currentHP,blocked?120:97)
        assert.equal(target.actionUses.jab,1)
        assert.ok(!target.actionUses.Dodge)
    }
})

test("Disintegrate and Dispel Magic can select the actual distant hand but not a stale ID",()=>{
    for(const key of ["disintegrate","dispel-magic"]){
        const c=start({scene:{enemy:[key]}})
        const {sim,state,target,actor,roller,roundStats,e}=c
        actor.position.x=-70
        const action=target.actions.find(a=>a.srd?.key===key)
        action.srd.effectId="old"
        const cast=()=>sim.resolveTurnAction(state,target,action,roller,roundStats)
        assert.equal(cast(),false)
        assert.ok(c.entry())
        assert.equal(target.actionSlotsRemaining,1)
        action.srd.effectId=e.id
        assert.ok(cast())
        assert.ok(!c.entry() && !actor.concentration && !target.srdGuards?.size)
        assert.equal(actor.currentHP,120)
        assert.ok(!actor.disintegrated)
        assert.equal(target.actionSlotsRemaining,0)
    }
})

test("a moving antimagic field suppresses the hand, its cover, commands and attacks without refreshing duration",()=>{
    const key="antimagic-field"
    const c=start({scene:{enemy:[key]}})
    const {target,actor,state,e,sim,roller,roundStats}=c
    const action=target.actions.find(a=>a.srd?.key===key)
    const weapon=c.strike({range:80})
    const move=x=>{target.position={...target.position,x};sim.moved(state,target,roller,roundStats,5)}
    assert.ok(resolveSrdAction({...c,actor:target,action}))
    assert.ok(e.suppressed && actor.concentration)
    assert.equal(state.world.cover(target,actor),0)
    assert.ok(!target.srdGuards?.size)
    c.next()
    c.reset()
    assert.equal(c.attack(weapon),false)
    assert.equal(c.command("fist"),false)
    assert.ok(!actor.bonusSpent)
    const remaining=e.remaining
    move(13)
    assert.ok(!e.suppressed)
    assert.equal(e.remaining,remaining)
    assert.equal(state.world.cover(target,actor),2)
    move(7)
    assert.equal(state.world.cover(target,actor),0)
    sim.endConcentration(state,target)
    assert.equal(state.world.cover(target,actor),2)
    assert.ok(c.command("fist"))
})

test("a second caster's hand survives destruction of the first",()=>{
    const ally=fighter("ally","party",["arcane-hand"])
    ally.position={x:2,y:1,elevation:0,levelId:"base"}
    ally.start=true
    const c=start({extra:[ally],scene:{}})
    const action=ally.actions.find(a=>a.srd?.key==="arcane-hand")
    action.srd.handMode="guard"
    ally.actionSlotsRemaining=1
    assert.ok(resolveSrdAction({...c,actor:ally,action}))
    assert.equal(c.state.srdHands.size,2)
    assert.ok(c.attack(c.strike({formula:"140"})))
    assert.ok(!c.actor.concentration && ally.concentration)
    assert.equal(c.state.srdHands.size,1)
    assert.equal(c.state.world.cover(c.target,ally),2)
    assert.equal(c.state.world.cover(c.target,c.actor),0)
})

test("opposing casters can each protect themselves against the other hand's owner",()=>{
    const c=start({scene:{enemy:["arcane-hand"]}})
    const {state,sim,actor,target,roller,roundStats}=c
    const action=target.actions.find(a=>a.srd?.key==="arcane-hand")
    action.srd.handMode="guard"
    assert.ok(sim.resolveTurnAction(state,target,action,roller,roundStats))
    assert.equal(state.srdHands.size,2)
    assert.equal(state.world.cover(target,actor),2)
    assert.equal(state.world.cover(actor,target),2)
    sim.endConcentration(state,actor)
    assert.equal(state.world.cover(target,actor),0)
    assert.equal(state.world.cover(actor,target),2)
})

test("a forceful hand stops immediately on entering a field or losing concentration during the push",()=>{
    for(const field of [false,true]){
        const mage=fighter("observer","party",["antimagic-field"])
        mage.position={x:9,y:5,elevation:0,levelId:"base"}
        mage.start=true
        mage.actionSlotsRemaining=1
        const c=hand({mode:"push",extra:[mage]})
        if(field){
            const action=mage.actions.find(a=>a.srd?.key==="antimagic-field")
            assert.ok(resolveSrdAction({...c,actor:mage,action}))
        } else {
            const before=c.sim.moved.bind(c.sim)
            c.sim.moved=(...args)=>{before(...args);c.sim.endConcentration(c.state,c.actor)}
        }
        assert.ok(c.cast())
        assert.equal(c.target.position.x,8)
        if(field){
            assert.ok(c.entry().suppressed)
            assert.equal(c.object().position.x,6)
        } else assert.equal(c.entry(),undefined)
    }
})

test("a strong enemy who can walk through to the caster this turn prefers the real foe to a full-health hand",()=>{
    const c=start({scene:{walls,x:5}})
    const {state,sim,target,actor,roller,roundStats}=c
    target.srd.strength=27
    target.actions=[c.strike({formula:"23",range:5})]
    sim.takeTurn(state,target,roller,roundStats)
    assert.equal(c.object().hp,120)
    assert.equal(actor.currentHP,97)
    assert.equal(target.actionUses.jab,1)
    assert.equal(target.movementSpent,25)
})
