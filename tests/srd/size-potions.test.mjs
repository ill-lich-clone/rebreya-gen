import assert from "node:assert/strict"
import {check,item,owner} from "./device-fixture.mjs"
import {trial} from "../../tools/combat-origin-context.mjs"
import {attack} from "./vertical-scene.mjs"
import {detach,effect} from "../../scripts/srd/core.mjs"
import {canDrink,drinkScore} from "../../scripts/srd/potions.mjs"
import {fastHands} from "../../scripts/srd/equipment.mjs"

function brew(reduced,edit=()=>{}) {
    const d=item(reduced?"potion-of-diminution":"potion-of-growth")
    d.system.equipped=false
    d.system.quantity=2
    edit(d)
    const snapshot=structuredClone(d)
    const actor=owner([d],"rogue")
    actor.srd.features["fast-hands"]=true
    actor.srd.weight=80
    actor.position={x:2,y:2}
    actor.actions.push(attack(5))
    const c=trial(actor)
    c.start()
    actor.concentration={id:"original"}
    const action=actor.actions.find(a=>a.sourceId===d.id && a.srd?.key==="drink-potion")
    return {...c,d,action,snapshot}
}
check("d4 hours are rolled exactly once after the paid drink and preserve spell concentration",()=>{
    for(const reduced of [false,true]) for(const hours of [1,4]) {
        const c=brew(reduced)
        const {actor,action,d,roller}=c
        let rolls=0
        roller.die=sides=>{assert.equal(sides,4);rolls++;return hours}
        assert.ok(action)
        assert.equal(action.actionSlot,"action")
        assert.equal(fastHands(actor,action),false)
        assert.equal(action.costs.find(o=>o.key==="quantity:"+d.id)?.remaining,2)
        assert.equal(drinkScore(c)>0,!reduced)
        assert.equal(rolls,0)
        const prior=structuredClone(actor.spellSlots)
        assert.ok(c.cast(action))
        const e=effect(actor,"enlarge-reduce")
        assert.equal(rolls,1)
        assert.equal(e?.remaining,600*hours)
        assert.equal(e.reduced,reduced)
        assert.equal(actor.srd.weight,reduced?10:640)
        assert.equal(actor.srd.sizeRank,reduced?1:3)
        assert.equal(actor.pools["quantity:"+d.id],1)
        assert.equal(actor.resourcesUsed,1)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(canDrink(actor,action),false)
        assert.equal(actor.concentration?.id,"original")
        assert.deepEqual(actor.spellSlots,prior)
        detach(c,e)
        assert.equal(actor.srd.weight,80)
        assert.equal(canDrink(actor,action),true)
        assert.equal(actor.concentration?.id,"original")
        assert.deepEqual(d,c.snapshot)
    }
})
check("size potions require a real 2014 source, charge and enabled activation, including purchases via Main",()=>{
    for(const reduced of [false,true]){
        const c=brew(reduced,d=>{
            d.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,rowId:"r",transactionId:"t",sourceUuid:d._stats.compendiumSource}}}
            delete d._stats.compendiumSource
            d.system.uses.spent=1
        })
        assert.ok(c.action)
        assert.equal(c.action.costs.find(o=>o.key==="quantity:"+c.d.id)?.remaining,1)
        for(const edit of [d=>delete d._stats.compendiumSource,d=>d.system.source={rules:"2024"},
            d=>d.system.uses.spent=2,d=>d.system.identified=false,d=>d.system.quantity=0,
            d=>Object.values(d.system.activities)[0].disabled=true]) assert.ok(!brew(reduced,edit).action)
    }
})
