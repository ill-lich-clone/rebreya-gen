import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {attach,canRegainHP,detach,effect,has} from "../../scripts/srd/core.mjs"
import {srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {clearSuppression} from "../../scripts/srd/summon-fields.mjs"
import {setup,fighter,item} from "./duel.mjs"

const monk="stunning-strike",touch="chill-touch"
const combat=key=>{
    const c=setup(key===monk?[monk,item("monks-focus",{uses:{max:2,spent:0}})]:[touch],[],[fighter("friend","party")])
    srdEvent(c,"start")
    if(key===monk){
        const attack=new CombatActionModel({id:"fist",name:"fist",type:"attack",attackBonus:10,damageFormula:"3",
            damageType:"bludgeoning",range:5,tags:["melee","weaponAttack","unarmed"]})
        srdEvent(c,"attack",{target:c.target,action:attack,attackPart:attack})
        assert.equal(c.actor.pools["uses:monks-focus"],1)
    }else{
        c.roller.d20=()=>18
        assert.ok(resolveSrdAction(c))
    }
    srdEvent(c,"end")
    assert.ok(effect(c.target,key))
    return c
}

for(const key of [monk,touch])test(key+" cannot outlive a dead source's next slot",()=>{
    const c=combat(key)
    const {actor,target,state,sim,roller,roundStats}=c
    state.options.useDeathSaves=true
    sim.applyDamage(state,target,actor,{name:"hit",type:"damage",damageType:"force",tags:[]},1000,roundStats,{roller})
    assert.ok(actor.dead && !sim.getWinner(state))
    assert.ok(key===monk ? has(target,"stunned") : !canRegainHP(target))
    srdEvent({...c,actor:target},"start")
    srdEvent({...c,actor:target},"end")
    assert.ok(effect(target,key))
    ++state.round
    const used=structuredClone(actor.actionUses)
    assert.ok(!sim.runTurn(state,actor,roller,roundStats))
    assert.deepEqual(actor.actionUses,used)
    assert.ok(!effect(target,key))
    assert.ok(!has(target,"stunned") && canRegainHP(target))
    assert.ok(!actor.srdDeferredTimers?.size)
})

test("only a live next-slot deadline survives reappearance and is removed on early cancellation",()=>{
    const c=combat(touch)
    const {actor,target,state}=c
    const first=effect(target,touch)
    const second=attach(c,target,{key:"stunning-strike",remaining:1,expireEnd:true})
    const longer=attach(c,target,{key:"dodge",remaining:3})
    const targetClock=attach(c,target,{key:"blinding-dust",remaining:1,expireOnTarget:true})
    const unlimited=attach(c,target,{key:"palm-mark",remaining:Infinity})
    const keys=()=>Array.from(actor.srdDeferredTimers??[],e=>e.key)
    assert.deepEqual(keys(),[touch,monk])
    actor.srdSuppressed=true
    actor.srdDeferredTimers.add(longer)
    clearSuppression(state,actor)
    assert.deepEqual(keys(),[touch,monk])
    detach(c,second)
    assert.deepEqual(keys(),[touch])
    detach(c,first)
    assert.ok(!actor.srdDeferredTimers?.size)
    assert.ok(!targetClock.removed && !unlimited.removed && !longer.removed)
})
