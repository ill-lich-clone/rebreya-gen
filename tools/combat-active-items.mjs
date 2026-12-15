import assert from "node:assert/strict"
import {trial} from "./combat-origin-context.mjs"
import {has,effect} from "../scripts/srd/core.mjs"
import {srdEvent} from "../scripts/srd/effects.mjs"

export const activeItems=new Set(["pearl-of-power","ring-of-invisibility","wand-of-paralysis","gem-of-seeing","dust-of-disappearance","lantern-of-revealing"])

function lanternProperty(doc,carrier,key) {
    const find=(t,k=key)=>t.actions.find(a=>a.srd?.key===k && a.sourceId===doc._id && a.executable && !a.disabled)
    for(const patch of [{identified:false},{quantity:0},{magicAvailable:false}])
        assert.ok(!find(carrier(doc,patch)))
    const actor=carrier(doc,{equipped:false,attuned:false})
    const action=find(actor),hood=find(actor,"hood-lantern")
    assert.ok(action && action.actionSlot==="action" && !action.consumesSpellSlot && hood)
    const c=trial(actor),world=c.start()
    c.target.invisible=true
    assert.ok(!world.canSee(actor,c.target) && !c.cast(hood))
    actor.srd.handsFull=true
    assert.ok(!c.cast(action))
    actor.srd.handsFull=false
    assert.ok(c.cast(action))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.srd.handsUsed,1)
    assert.equal(effect(actor,key).remaining,3600)
    assert.equal(actor.pools["uses:"+doc._id],0)
    assert.ok(world.canSee(actor,c.target))
    actor.actionSlotsRemaining=1
    assert.ok(!c.cast(action) && c.cast(hood))
    assert.ok(!world.canSee(actor,c.target) && c.target.invisible)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.srdItemCosts["uses:"+doc._id],1)
    return "condition"
}

function visionProperty(doc,carrier,key) {
    const gem=key==="gem-of-seeing"
    const find=t=>t.actions.find(a=>a.srd?.key===key && a.sourceId===doc._id && a.executable && !a.disabled)
    for(const patch of [{identified:false},{quantity:0},{magicAvailable:false},...(gem?[{attuned:false}]:[])])
        assert.ok(!find(carrier(doc,patch)))
    const actor=carrier(doc,{equipped:false,attuned:gem})
    const action=find(actor)
    assert.ok(action && action.actionSlot==="action" && !action.consumesSpellSlot)
    const c=trial(actor),world=c.start()
    actor.srd.handsFull=true
    assert.ok(!c.cast(action))
    actor.srd.handsFull=false
    if (gem) {
        c.target.invisible=true
        actor.srdSilenced=true
        assert.ok(!c.cast(action))
        actor.srdSilenced=false
        assert.ok(!world.canSee(actor,c.target))
    }
    assert.equal(actor.resourcesUsed,0)
    assert.ok(c.cast(action))
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.actionSlotsRemaining,0)
    const price=(gem?"uses:":"quantity:")+doc._id
    assert.equal(actor.srdItemCosts[price],1)
    assert.equal(actor.pools[price],gem?2:0)
    if (gem) {
        assert.equal(actor.senses.truesight,120)
        assert.equal(actor.srd.handsUsed,1)
        assert.ok(world.canSee(actor,c.target))
    } else {
        assert.ok(has(actor,"invisible") && has(c.target,"invisible"))
        assert.ok(!world.canSee(c.target,actor))
        actor.actionSlotsRemaining=1
        assert.ok(!c.cast(action))
    }
    return "condition"
}

export function activeProperty(doc,items,carrier) {
    const key=doc.system.identifier
    if (key==="lantern-of-revealing") return lanternProperty(doc,carrier,key)
    if (key==="gem-of-seeing" || key==="dust-of-disappearance") return visionProperty(doc,carrier,key)
    const pearl=key==="pearl-of-power",ring=key==="ring-of-invisibility"
    const find=t=>t.actions.find(a=>a.sourceId===doc._id && a.srd?.key===key && a.executable && !a.disabled)
    for (const patch of [{attuned:false},{identified:false},{quantity:0},{magicAvailable:false},
        ...(pearl?[]:[{equipped:false}])]) assert.ok(!find(carrier(doc,patch)))
    const actor=carrier(doc,{equipped:!pearl})
    const action=find(actor)
    assert.ok(action && action.actionSlot==="action" && !action.consumesSpellSlot)
    const c=trial(actor)
    const {target,sim,state}=c
    const world=c.start()
    if (pearl) {
        actor.spellSlots={4:{value:1,max:1}}
        assert.ok(!c.cast(action))
        actor.spellSlots[4].value=0
        actor.srdSilenced=true
        assert.ok(!c.cast(action))
        actor.srdSilenced=false
    } else if (!ring) {
        target.invisible=true
        assert.ok(!c.cast(action))
        target.invisible=false
    }
    assert.equal(actor.resourcesUsed,0)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.ok(c.cast(action))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,ring?0:1)
    assert.ok(!actor.concentration)
    if (ring) {
        assert.ok(!world.canSee(target,actor) && has(actor,"invisible"))
        const cancel=actor.actions.find(a=>a.sourceId===doc._id && a.actionSlot==="bonus")
        assert.ok(cancel && c.cast(cancel))
        assert.ok(actor.bonusSpent && world.canSee(target,actor))
        return "condition"
    }
    const pool="uses:"+doc._id
    if (pearl) {
        assert.equal(actor.spellSlots[3]?.value,1)
        assert.equal(actor.spellSlots[4].value,0)
        assert.equal(actor.pools[pool],0)
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        assert.ok(!sim.isActionAvailable(action,state.options,actor))
        return "resource"
    }
    assert.ok(has(target,"paralyzed") && !sim.canAct(target))
    assert.equal(actor.pools[pool],6)
    target.saveBonuses.con=30
    srdEvent({...c,actor:target},"end")
    assert.ok(!has(target,"paralyzed") && sim.canAct(target))
    return "condition"
}
