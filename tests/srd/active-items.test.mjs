import assert from "node:assert/strict"
import {check,item,owner} from "./device-fixture.mjs"
import {trial} from "../../tools/combat-origin-context.mjs"
import {srdActionScore,srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {effect,has,detach} from "../../scripts/srd/core.mjs"
import {fighter} from "./duel.mjs"
import {dropObject} from "../../scripts/srd/objects.mjs"
import {dice} from "./monster-powers-fixture.mjs"
import {attack} from "./vertical-scene.mjs"
import {exerciseItems} from "../../tools/combat-item-checks.mjs"
import {originProgress} from "../../tools/combat-readiness.mjs"

const ring="ring-of-invisibility",pearl="pearl-of-power",wand="wand-of-paralysis"
const keys=[ring,pearl,wand]
const use=(actor,key,sourceId=key)=>actor.actions.find(a=>a.sourceId===sourceId && a.srd?.key===key)
const next=c=>{
    c.state.round++
    c.state.srdTurn++
    c.actor.bonusSpent=c.actor.turnActionSpent=false
    c.actor.actionSlotsRemaining=1
    c.actor.turnSpellCast={}
}
const copy=(key,id)=>Object.assign(item(key),{id,_id:id})
function setup(key,items=[item(key)],klass="wizard") {
    const c=trial(owner(items,klass))
    c.actor.position={x:1,y:1}
    c.target.position={x:5,y:1}
    c.start()
    const action=use(c.actor,key)
    assert.ok(action?.executable && !action.disabled,key)
    const roll=(x,choice=action)=>c.sim.resolveTurnAction(c.state,c.actor,choice,dice(x),c.roundStats)
    const score=()=>srdActionScore({...c,action})
    return {...c,action,roll,score}
}

function area(c,key) {
    const mage=fighter("mage-"+key,"enemy",[key],{position:{x:3,y:1},engaged:true})
    const action=mage.actions.find(a=>a.srd?.key===key)
    c.state.combatants.push(mage)
    if (key==="faerie-fire")
        c.state.combatants.push(fighter("friend","party",[],{position:{x:1,y:2},engaged:true}))
    c.state.world.setTokens(c.state.combatants)
    assert.ok(resolveSrdAction({...c,actor:mage,action,roller:dice(.05)}))
    return effect(key==="faerie-fire"?c.actor:mage,key)
}

for(const key of keys) {
    check(key+" requires the 2014 activity on a real identified, available and attuned copy",()=>{
        const doc=item(key)
        doc.name="Проверка"
        const c=setup(key,[doc])
        assert.ok(c.action.tags.includes("magicItem") && !c.action.tags.includes("spell"))
        assert.equal(c.action.actionSlot,"action")
        assert.ok(!c.action.consumesSpellSlot)
        for (const patch of [
            i=>i.system.attuned=false,
            i=>i.system.quantity=0,
            i=>i.system.identified=false,
            i=>i.system.magicAvailable=false,
            i=>i.system.source.rules="2024",
            i=>i._stats.compendiumSource="Compendium.other.items.Item."+i._id,
            i=>Object.values(i.system.activities)[0].disabled=true,
            i=>Object.values(i.system.activities)[0].activation.type="bonus",
            i=>Object.values(i.system.activities)[0].consumption.targets=[{type:"spellSlots",value:"1"}],
            ...(key===pearl?[]:[i=>i.system.equipped=false])
        ]) {
            const bad=structuredClone(doc)
            patch(bad)
            const actor=owner([bad],"wizard")
            assert.ok(!actor.actions.some(a=>a.sourceId===bad.id && !a.disabled && a.executable),String(patch))
        }
        const warrior=owner([doc])
        assert.equal(!!use(warrior,key),key===ring)
        c.actor.spellSlots={1:{value:0,max:1}}
        c.actor.actionSlotsRemaining=0
        assert.equal(c.roll(.2),false)
        assert.equal(c.actor.resourcesUsed,0)
    })
    check(key+" accepts a purchase from Main and is inactive in an antimagic field",()=>{
        const doc=item(key)
        const sourceUuid=doc._stats.compendiumSource
        delete doc._stats
        doc.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"tx",rowId:"row",sourceUuid}}}
        const c=setup(key,[doc])
        c.actor.spellSlots={2:{value:0,max:2}}
        const {actor,state}=c
        const antimagic=area(c,"antimagic-field")
        assert.ok(!c.roll(.2))
        assert.equal(actor.resourcesUsed,0)
        assert.equal(actor.actionSlotsRemaining,1)
        detach(c,antimagic)
        assert.ok(c.roll(.2))
    })
}

check("ring lasts without concentration and ends on an attack, miss, spell or voluntary bonus action",()=>{
    for(const method of ["attack","miss","spell","voluntary","lost"]) {
        const c=setup(ring,[item(ring),item("fire-bolt","spells")])
        const {actor,target,sim,state,action}=c
        actor.concentration={id:"independent"}
        actor.srdSilenced=true
        assert.ok(c.roll(.4))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.ok(!actor.bonusSpent && has(actor,"invisible"))
        assert.equal(actor.concentration?.id,"independent")
        assert.ok(!state.world.canSee(target,actor))
        assert.equal(actor.resourcesUsed,0)
        actor.srdSilenced=false
        next(c)
        assert.ok(!c.roll(.4))
        const stop=actor.actions.find(a=>a.sourceId===ring && a.actionSlot==="bonus")
        assert.ok(stop && !srdActionScore({...c,action:stop}))
        if(method==="voluntary") {
            assert.ok(c.roll(.3,stop))
            assert.ok(actor.bonusSpent)
            assert.equal(actor.actionSlotsRemaining,1)
        } else if (method==="lost") dropObject(c,actor,{sourceId:ring,name:"Кольцо"})
        else if (method==="spell") {
            const spell=actor.actions.find(a=>a.tags.includes("spell"))
            assert.ok(spell && c.roll(.2,spell))
        } else {
            const r=dice(method==="miss"?.01:.9)
            let advantage
            const roll=r.d20Result.bind(r)
            r.d20Result=mode=>{advantage=mode?.advantage;return roll(mode)}
            const hit=sim.resolveAttackDamage(state,actor,target,attack(30),r,c.roundStats)
            assert.equal(hit,method==="attack")
            assert.ok(advantage)
        }
        assert.ok(!has(actor,"invisible") && state.world.canSee(target,actor))
        next(c)
        assert.equal(c.roll(.1,action),method!=="lost")
    }
})

check("ring AI can conceal a distant wearer but does not cycle or hide from blindsight",()=>{
    const c=setup(ring,undefined,"fighter")
    const {actor,target,state,sim}=c
    assert.ok(c.score()>0)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,ring)
    target.senses.blindsight=60
    assert.equal(c.score(),0)
    target.senses.blindsight=0
    assert.ok(c.cast(c.action))
    const status=actor.conditions.find(e=>e.id==="invisible")
    const veil=actor.srdRingVeil
    const spent=actor.resourcesUsed
    assert.ok(status?.magical && veil && has(actor,"invisible") && !state.world.canSee(target,actor))
    const anti=area(c,"antimagic-field")
    assert.ok(state.world.canSee(target,actor) && !has(actor,"invisible"))
    assert.ok(actor.conditions.includes(status) && actor.srdEffects.includes(veil) && !veil.removed)
    detach(c,anti)
    assert.ok(has(actor,"invisible") && !state.world.canSee(target,actor))
    assert.equal(actor.srdRingVeil,veil)
    assert.equal(actor.resourcesUsed,spent)
    const outline=area(c,"faerie-fire")
    assert.ok(state.world.canSee(target,actor))
    detach(c,outline)
    assert.ok(!state.world.canSee(target,actor))
    assert.ok(!c.score())
})

check("pearl is carried, needs speech, restores one actual expenditure up to level three",()=>{
    for (const [level,pact] of [[1,false],[2,false],[3,true],[4,false],[5,true],[9,false]]) {
        const gem=item(pearl)
        gem.system.equipped=false
        const c=setup(pearl,[gem])
        const {actor}=c
        actor.spellSlots={[level]:{value:1,max:1,...(pact && {pact:{value:1,max:1}})}}
        assert.ok(!c.roll(.1))
        const source=actor.spellSlots[level]
        source.value=0
        if (pact) source.pact.value=0
        actor.srdSilenced=true
        assert.ok(!c.roll(.1))
        assert.equal(actor.resourcesUsed,0)
        actor.srdSilenced=false
        assert.ok(c.roll(.1))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.resourcesUsed,1)
        const restored=actor.spellSlots[Math.min(level,3)]
        assert.equal(restored.value,1)
        assert.equal(restored.max,level>3?0:1)
        if (pact) assert.equal(restored.pact.value,1)
        if (level>3) assert.equal(source.value,0)
        next(c)
        restored.value=0
        assert.ok(!c.roll(.6))
    }
})

check("two pearls cannot convert the same expended high slot twice",()=>{
    const c=setup(pearl,[item(pearl),copy(pearl,"second"),item("fireball","spells")])
    const {actor,sim,state}=c
    actor.spellSlots={5:{value:0,max:1}}
    const other=use(actor,pearl,"second")
    assert.ok(other)
    assert.ok(c.score()>0)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,pearl)
    assert.ok(c.roll(.1))
    assert.equal(actor.spellSlots[3].value,1)
    next(c)
    assert.ok(!c.roll(.1,other))
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.actionSlotsRemaining,1)
    actor.spellSlots[2]={value:0,max:1}
    assert.ok(c.roll(.1,other))
    assert.equal(actor.spellSlots[2].value,1)
    assert.equal(actor.spellSlots[3].value,1)
})

check("wand of paralysis has no undead restriction, requires sight and allows repeat saves on the target's turn",()=>{
    const c=setup(wand)
    const {sim,state,actor,action,target}=c
    assert.equal(action.saveDC,15)
    assert.equal(action.range,60)
    target.srd={...target.srd,kind:"undead"}
    target.conditionImmunities.push("paralyzed")
    assert.ok(!c.roll(.1))
    target.conditionImmunities=[]
    target.invisible=true
    assert.ok(!c.roll(.1))
    target.invisible=false
    assert.equal(actor.resourcesUsed,0)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,wand)
    actor.srdSilenced=true
    assert.ok(c.roll(.1))
    assert.equal(actor.pools["uses:"+wand],6)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.concentration && has(target,"paralyzed"))
    assert.equal(effect(target,wand)?.remaining,10)
    srdEvent({...c,actor,roller:dice(.99)},"end")
    assert.ok(has(target,"paralyzed"))
    srdEvent({...c,actor:target,roller:dice(.1)},"end")
    assert.ok(has(target,"paralyzed"))
    next(c)
    assert.ok(!c.roll(.1))
    srdEvent({...c,actor:target,roller:dice(.99)},"end")
    assert.ok(!has(target,"paralyzed"))
})

check("last charge resolves the save before a one destroys only that wand, success also costs a charge",()=>{
    for(const [success,breaks] of [[true,true],[false,true],[false,false]]) {
        const i=item(wand)
        i.system.uses.spent=6
        const c=setup(wand,[i,copy(wand,"extra")])
        const {actor,action,target,sim,state}=c
        const values=[success?.99:.01,breaks?.01:.5]
        const r=dice(.4)
        let n=0
        r.die=sides=>{assert.equal(sides,20);return Math.floor(values[n++]*20)+1}
        assert.ok(sim.resolveTurnAction(state,actor,action,r,c.roundStats))
        assert.equal(n,2)
        assert.equal(has(target,"paralyzed"),!success)
        assert.equal(!!actor.srdDestroyed?.has(wand),breaks)
        assert.equal(actor.pools["uses:"+wand],0)
        assert.equal(actor.resourcesUsed,1)
        assert.ok(!sim.isActionAvailable(use(actor,wand,"extra"),state.options,actor))
        next(c)
        assert.ok(sim.isActionAvailable(use(actor,wand,"extra"),state.options,actor))
        actor.pools["uses:"+wand]=1
        assert.equal(sim.isActionAvailable(action,state.options,actor),!breaks)
    }
})

check("a configured wand uses its actual price, save, duration and reach",()=>{
    const i=item(wand)
    const a=Object.values(i.system.activities)[0]
    a.consumption.targets[0].value="2"
    a.duration.value="3"
    a.duration.units="round"
    a.save.dc.formula="18"
    a.range.value="15"
    const c=setup(wand,[i])
    assert.ok(!c.roll(.1))
    assert.equal(c.actor.resourcesUsed,0)
    c.target.position.x=4
    assert.equal(c.action.saveDC,18)
    assert.ok(c.roll(.1))
    assert.equal(c.actor.resourcesUsed,2)
    assert.equal(effect(c.target,wand).remaining,3)
})

check("the inventory audit actually exercises the three properties and catches a broken import",()=>{
    const originals=keys.map(key=>item(key))
    const rows=exerciseItems(originals)
    assert.equal(rows.length,3)
    const items=originals.map(doc=>({uuid:"Compendium.dnd5e.items.Item."+doc._id,
        key:doc.system.identifier,magical:true,casts:[]}))
    const progress=originProgress({items,itemChecks:rows,castChecks:[],sources:[]},null)
    assert.equal(progress.itemProperties.count,3)
    assert.equal(progress.magicItems.count,3)
    for(const r of rows) assert.ok(r.triggered && r.sourceIntact && r.costVerified && r.restrictionsVerified,JSON.stringify(r))
    for(const i of originals) Object.values(i.system.activities)[0].disabled=true
    assert.ok(exerciseItems(originals).every(r=>!r.triggered))
})

check("when the last charge destroys the wand it also releases the matching hand only",()=>{
    const i=item(wand)
    i.system.uses.spent=6
    const c=setup(wand,[i,copy(wand,"survivor")])
    const {actor}=c
    const before=actor.cloneForRun()
    assert.equal(actor.srd.handsUsed,2)
    assert.ok(c.roll(.01))
    assert.equal(actor.srd.handsUsed,1)
    assert.deepEqual(actor.srd.heldObjects.map(o=>o.sourceId),["survivor"])
    assert.equal(before.srd.handsUsed,2)
})

check("a ring cannot keep a transformed body invisible or reactivate for free on return",()=>{
    const i=item(ring)
    const c=setup(ring,[i,item("polymorph","spells")])
    const {actor,state,target}=c
    actor.level=8
    actor.spellSlots={4:{value:1,max:1}}
    const mage=fighter("mage","party",["polymorph"],{position:{x:7,y:1},engaged:true})
    const action=mage.actions.find(a=>a.srd?.key==="polymorph")
    action.srd.formProfile="wolf"
    state.combatants.push(mage)
    state.world.setTokens(state.combatants)
    actor.currentHP=4
    assert.ok(c.roll(.2))
    mage.senses.truesight=60
    assert.ok(resolveSrdAction({...c,actor:mage,action,declaredForms:[actor]}))
    assert.ok(actor.srdForm)
    assert.ok(!actor.srdRingVeil && state.world.canSee(target,actor))
    detach(c,actor.srdForm)
    assert.ok(!actor.srdRingVeil && state.world.canSee(target,actor))
    next(c)
    assert.ok(c.roll(.2))
})

check("copies of an active item do not share voluntary cancellation, charges or pact recovery",()=>{
    const c=setup(ring,[item(ring),copy(ring,"other"),item(pearl)])
    const {actor}=c
    const wrong=actor.actions.find(a=>a.sourceId==="other" && a.actionSlot==="bonus")
    assert.ok(c.roll(.4))
    assert.ok(!c.roll(.4,wrong) && !actor.bonusSpent)
    next(c)
    actor.spellSlots={3:{value:1,max:2,pact:{value:1,max:1}}}
    assert.ok(c.roll(.1,use(actor,pearl)))
    assert.equal(actor.spellSlots[3].value,2)
    assert.equal(actor.spellSlots[3].pact.value,1)
    assert.ok(has(actor,"invisible"))
})

check("the wand cannot affect a target in antimagic when the wielder is outside",()=>{
    const c=setup(wand)
    const {actor,target,state}=c
    actor.position.x=10
    const field=area(c,"antimagic-field")
    assert.ok(c.sim.isActionAvailable(c.action,state.options,actor))
    assert.ok(!c.roll(.1))
    assert.equal(actor.resourcesUsed,0)
    detach(c,field)
    field.actor.engaged=false
    assert.ok(c.roll(.1) && has(target,"paralyzed"))
})

check("an additional Cast on an imported ring keeps its original diagnostic even when the base is disabled",()=>{
    for (const disabled of [false,true]) {
        const doc=item(ring)
        const other=structuredClone(Object.values(item("wand-of-web").system.activities)[0])
        other.name="Моя паутина"
        doc.system.activities.dnd5eactivity000.disabled=disabled
        doc.system.activities[other._id]=other
        const actor=owner([doc],"wizard")
        assert.equal(!!use(actor,ring),!disabled)
        assert.ok(actor.srd.coverage.some(r=>r.status==="gap" && r.reason.includes(other.name)))
    }
})

check("two equal names give distinct expense rows and one identifiable activation event per copy",()=>{
    const c=setup(wand,[item(wand),copy(wand,"extra")])
    const {state,actor}=c
    state.options.showDebugRun=true
    assert.ok(c.roll(.99))
    next(c)
    assert.ok(c.roll(.99,use(actor,wand,"extra")))
    const events=state.events.filter(e=>e.type==="action" && e.actorId===actor.id)
    assert.deepEqual(events.map(e=>e.sourceId),[wand,"extra"])
    assert.deepEqual(events.map(e=>[e.name,e.action,e.actionId,e.targetId]),[wand,"extra"].map(id=>{
        const a=use(actor,wand,id)
        return [a.name,a.name,a.id,c.target.id]
    }))
    assert.equal(actor.resourcesUsed,2)
    assert.equal(actor.pools["uses:"+wand],6)
    assert.equal(actor.pools["uses:extra"],6)
    assert.deepEqual(Object.values(actor.resourceUses),[1,1])
    assert.deepEqual({...actor.srdItemCosts},{["uses:"+wand]:1,"uses:extra":1})
    for (const e of events) assert.ok(e.actionId && actor.actions.some(a=>a.id===e.actionId && a.sourceId===e.sourceId))
})
