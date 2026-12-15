import assert from "node:assert/strict"
import {test} from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {rawMonster,monster} from "./monster-fixture.mjs"
import {fighter} from "./duel.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {attach,canSee,effect,has} from "../../scripts/srd/core.mjs"
import {srdActionScore,srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"

const check=existsSync(packDirectory)?test:test.skip
const wisp="Will-o'-Wisp", veil="monster-invisibility", glow="variable-illumination",feed="consume-life",fear="quasit-scare"
const scene=async (name,key,opts={})=>power(await monster(name),key,opts)
const pos=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const get=(c,key)=>c.actor.actions.find(a=>a.srd?.key===key)
const cast=(c,key,roller=dice(.05))=>resolveSrdAction({...c,action:get(c,key),roller})
const light=(c,x)=>c.state.world.illumination({position:pos(x),size:c.actor.size})

check("only the original, enabled SRD features map and the healing rider cannot be used separately",async()=>{
    const sheets=[["Imp","invisibility",veil],["Quasit","invisibility",veil],["Quasit","scare",fear],
        [wisp,"invisibility",veil],[wisp,feed,feed],[wisp,glow,glow]]
    for(const [name,id,key] of sheets){
        const doc=await rawMonster(name)
        const item=doc.items.find(i=>i.system.identifier===id)
        const parent=doc.id,source=item.id
        doc._stats={compendiumSource:"Compendium.dnd5e.monsters.Actor."+parent}
        doc.id="localized-copy"
        doc.name=item.name="Тест"
        const activity=Object.values(item.system.activities).find(t=>t.activation.type!=="special")
        const adapted=()=>FoundryActorAdapter.fromActor(doc,{team:"enemy"}).actions.filter(a=>a.sourceId===source)
        const actions=adapted()
        assert.equal(actions.length,1,name+" "+id)
        assert.equal(actions[0].srd?.key,key)
        assert.equal(actions[0].actionSlot,activity.activation.type)
        assert.ok(!actions[0].tags.includes("spell") && !actions[0].consumesSpellSlot)
        const disabled=()=>assert.ok(!adapted().some(a=>a.srd?.key===key))
        activity.disabled=true
        disabled()
        activity.disabled=false
        const slot=activity.activation.type
        activity.activation.type="special"
        disabled()
        activity.activation.type=slot
        activity._id="wrong"
        disabled()
        const next=await rawMonster(name)
        item.system.activities=next.items.find(i=>i.id===source).system.activities
        item.system.source.rules="2024"
        disabled()
        item.system.source.rules="2014"
        doc._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.0000000000000000"
        disabled()
    }
})

check("an imp, a quasit and a will-o'-wisp gain advantage on the first attack, even a miss breaks their own concentration",async()=>{
    for(const name of ["Imp","Quasit",wisp]) {
        const c=await scene(name,veil,{x:2})
        const {actor,target,sim,state}=c
        assert.ok(c.available(),name)
        assert.equal(c.score(),0,"prefer an immediate attack")
        const slots=structuredClone(actor.spellSlots)
        assert.ok(c.use())
        assert.ok(actor.concentration && has(actor,"invisible") && !canSee(c,target,actor))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.deepEqual(actor.spellSlots,slots)
        c.next()
        assert.equal(c.score(),0)
        const strike=actor.actions.find(a=>a.type==="attack")
        const roller=dice(.01), roll=roller.d20Result.bind(roller)
        let first
        roller.d20Result=m=>{first??=m;return roll(m)}
        const before=target.currentHP
        sim.resolveAttackDamage(state,actor,target,strike,roller,c.roundStats)
        assert.ok(first?.advantage && !first.disadvantage,name)
        assert.equal(before,target.currentHP)
        assert.ok(!actor.concentration && !has(actor,"invisible"))
        assert.ok(canSee(c,target,actor))
        c.next()
        assert.ok(c.use())
        sim.endConcentration(state,actor,{reason:"test"})
        assert.ok(!has(actor,"invisible"))
    }
})

check("approach under cover only when a sighted opponent can be deceived",async()=>{
    const c=await scene("Imp",veil,{x:12})
    const {target,actor,state,sim}=c
    assert.ok(c.available())
    assert.ok(c.score()>0)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,veil)
    target.senses={truesight:120}
    assert.equal(c.score(),0)
    target.senses={blindsight:120}
    assert.equal(c.score(),0)
    target.senses={}
    actor.srdOutline={kind:"light"}
    assert.equal(c.score(),0)
    delete actor.srdOutline
    state.round=state.options.maxRounds
    assert.equal(c.score(),0)
})

check("antimagic prevents activating a veil and suppresses it on entry without ending concentration",async()=>{
    const mage=fighter("mage","enemy",["antimagic-field"],{position:pos(10)})
    const c=await scene("Imp",veil,{x:5,extra:[mage]})
    const {actor,sim,state,target}=c
    const action=mage.actions.find(a=>a.srd?.key==="antimagic-field")
    assert.ok(resolveSrdAction({...c,actor:mage,action}))
    assert.ok(c.available() && c.use())
    assert.ok(!canSee(c,target,actor))
    mage.position=pos(2)
    sim.moved(state,mage,c.roller,c.roundStats,5)
    assert.ok(canSee(c,target,actor))
    assert.ok(actor.concentration)
    mage.position=pos(10)
    sim.moved(state,mage,c.roller,c.roundStats,5)
    assert.ok(!canSee(c,target,actor))
    sim.endConcentration(state,actor,{reason:"test"})
    mage.position=pos(2)
    sim.moved(state,mage,c.roller,c.roundStats,5)
    c.next()
    assert.ok(!c.available() && !c.use() && !actor.concentration)
    assert.equal(actor.actionSlotsRemaining,1)
})

check("a quasit reveals itself to scare once, later saves depend on line of sight",async()=>{
    const c=await scene("Quasit",fear,{x:5})
    const {actor,target,action,state}=c
    assert.ok(action && c.available())
    assert.deepEqual([action.range,action.saveDC,action.saveAbility],[20,10,"wis"])
    assert.equal(action.costs.length,1)
    const pool=action.costs[0].key
    assert.equal(actor.pools[pool],1)
    assert.ok(cast(c,veil))
    assert.ok(!canSee(c,target,actor))
    c.next()
    const modes=[], roller=dice(.01)
    roller.d20=m=>{modes.push(!!m.disadvantage);return 1}
    assert.ok(c.use(roller))
    assert.equal(actor.pools[pool],0)
    assert.ok(!actor.concentration && !has(actor,"invisible"))
    assert.ok(has(target,"frightened"))
    c.next()
    assert.ok(!c.available() && !c.use())
    const end=()=>srdEvent({...c,actor:target,roller},"end")
    end()
    target.conditions.push({id:"blinded"})
    end()
    assert.deepEqual(modes,[false,true,false])
    srdEvent({...c,actor:target,roller:dice(.99)},"end")
    assert.ok(!has(target,"frightened"))
    assert.equal(state.round,3)
})

check("a quasit keeps the daily use for an eligible target in range",async()=>{
    const c=await scene("Quasit",fear,{x:6})
    assert.ok(c.available())
    assert.ok(!c.use())
    c.target.position=pos(2)
    c.target.conditionImmunities.push("frightened")
    assert.ok(!c.use())
    c.target.conditionImmunities=[]
    c.target.srdEffects=[{key:"heroism"}]
    assert.ok(!c.use())
    assert.equal(c.actor.pools[c.action.costs[0].key],1)
})

check("a will-o'-wisp's own light follows it, changes by bonus action, disappears with its veil and returns on concentration loss",async()=>{
    const c=await scene(wisp,glow,{globalLight:false,x:12})
    const {actor,action,state,sim}=c
    const before=structuredClone(state.scene)
    assert.ok(action && c.available())
    assert.deepEqual([light(c,2),light(c,3),light(c,4)],["bright","dim","dark"])
    assert.equal(c.score(),0)
    for (const invalid of [0,30,NaN,"10",5]) {
        action.srd.radius=invalid
        assert.ok(!c.use())
        assert.ok(!actor.bonusSpent)
    }
    action.srd.radius=20
    assert.ok(c.use())
    assert.ok(actor.bonusSpent)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.deepEqual([light(c,5),light(c,9),light(c,10)],["bright","dim","dark"])
    assert.ok(cast(c,veil))
    assert.equal(light(c,2),"dark")
    actor.position=pos(8)
    sim.moved(state,actor,c.roller,c.roundStats,35)
    assert.equal(light(c,8),"dark")
    sim.endConcentration(state,actor,{reason:"test"})
    assert.equal(light(c,8),"bright")
    assert.equal(light(c,17),"dark")
    assert.deepEqual(state.scene,before)
    assert.equal(light(await scene(wisp,glow,{globalLight:false}),4),"dark")
})

check("variable illumination helps a night-blind ally, without spending a bonus again on the same radius",async()=>{
    const friend=fighter("friend","party",[],{position:pos(1,3)})
    const c=await scene(wisp,glow,{globalLight:false,extra:[friend],x:8})
    const {target,actor,state,sim}=c
    assert.ok(c.available())
    friend.engaged=target.engaged=true
    target.senses={darkvision:120}
    assert.ok(!canSee(c,friend,target))
    assert.ok(c.score()>0)
    assert.equal(sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})?.srd?.key,glow)
    assert.ok(c.use())
    assert.ok(canSee(c,friend,target))
    c.next()
    assert.equal(c.score(),0)
})

function fall(t) {
    t.lifeState="unstable"
    t.currentHP=0
    t.conditions=[{id:"unconscious"}]
}

check("Consume Life spends a bonus and reveals the wisp, only a death grants healing",async()=>{
    for (const result of ["saved","died","protected","incurable"]){
        const c=await scene(wisp,feed,{x:2})
        const {target,actor,action}=c
        assert.ok(action && c.available())
        assert.deepEqual([action.range,action.saveDC,action.saveAbility],[5,10,"con"])
        actor.currentHP=1
        if (result==="incurable") actor.srdMummyRot=true
        assert.ok(cast(c,veil))
        assert.ok(!canSee(c,target,actor))
        if (result==="protected") attach({...c,actor:target},target,{key:"death-ward"})
        fall(target)
        assert.ok(c.score()>0)
        assert.ok(c.use(result==="saved"?.99:.01))
        assert.ok(actor.bonusSpent)
        assert.ok(!actor.concentration && !has(actor,"invisible"))
        assert.equal(target.dead,result==="died" || result==="incurable",result)
        assert.equal(actor.currentHP,result==="died"?4:1,result)
        assert.ok(!effect(target,"death-ward"))
        assert.ok(!c.available())
    }
})

check("Consume Life ignores living enemies above zero, invisible, dead, distant, neutral and uninvolved bodies",async()=>{
    const c=await scene(wisp,feed,{x:2})
    const {target,actor}=c
    assert.ok(c.available())
    assert.ok(!c.use())
    fall(target)
    for (const patch of [{hidden:true},{invisible:true},{dead:true},{position:pos(3)},{team:"neutral"},{team:"party"},
        {engaged:false},{srdIsolated:true},{excluded:true}]) {
        const old={...target}
        Object.assign(target,patch)
        assert.ok(!c.use(),JSON.stringify(patch))
        assert.ok(!actor.bonusSpent)
        for(const key of Object.keys(patch)) target[key]=old[key]
    }
    target.lifeState="stable"
    assert.ok(c.use(.01))
    assert.ok(target.dead)
})

check("a foreign embedded origin is rejected, but an unrelated authored activity on the same sheet is retained",async()=>{
    const doc=await rawMonster(wisp)
    const item=doc.items.find(i=>i.system.identifier===feed)
    const a=item.system.activities
    const other=a.other=structuredClone(a.XXlHnpAClv3SEWrJ)
    other.name="Другое лечение"
    other._id="other"
    other.activation.type="action"
    const actions=()=>FoundryActorAdapter.fromActor(doc,{team:"enemy"}).actions.filter(t=>t.sourceId===item.id)
    const custom=t=>t.type==="heal" && t.actionSlot==="action" && t.healingFormula==="3d6"
    assert.ok(actions().some(t=>t.srd?.key===feed))
    assert.ok(actions().some(custom))
    item._stats.compendiumSource="Compendium.other.monsterfeatures.Item.r2nM5I77LnSvkLvD"
    assert.ok(!actions().some(t=>t.srd?.key===feed))
    assert.ok(actions().some(custom))
    item._stats.compendiumSource="Compendium.dnd5e.monsterfeatures.Item.r2nM5I77LnSvkLvD"
    assert.ok(actions().some(t=>t.srd?.key===feed))
    a.quvwx7Q5NsmXvFPL.disabled=true
    assert.ok(!actions().some(t=>t.srd?.key===feed))
    assert.ok(actions().some(custom))
})

check("a separate healing price on Consume Life is paid only on death and never borrowed when exhausted",async()=>{
    for (const [spent,save] of [[0,true],[0,false],[1,false]]) {
        const doc=await rawMonster(wisp)
        const item=doc.items.find(i=>i.system.identifier===feed)
        const rider=item.system.activities.XXlHnpAClv3SEWrJ
        rider.uses={max:"1",spent}
        rider.consumption.targets=[{type:"activityUses",target:"",value:"1"}]
        const c=power(FoundryActorAdapter.fromActor(doc,{team:"enemy"}),feed,{x:2})
        const {actor,target}=c
        const id="activity:"+item.id+":"+rider._id
        actor.currentHP=1
        fall(target)
        assert.ok(c.use(save?.99:.01))
        assert.equal(target.dead,!save)
        const paid=Number(!save && !spent)
        assert.equal(actor.currentHP,1+3*paid)
        assert.equal(actor.resourcesUsed,paid)
        assert.equal(actor.pools[id]??1-spent,1-spent-paid)
    }
})

check("an unsupported spell-slot price on a native action or healing rider cannot grant free healing",async()=>{
    for (const id of ["quvwx7Q5NsmXvFPL","XXlHnpAClv3SEWrJ"]) {
        const doc=await rawMonster(wisp)
        const item=doc.items.find(i=>i.system.identifier===feed)
        item.system.activities[id].consumption.targets=[{type:"spellSlots",target:"spell1",value:"1"}]
        const actor=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
        assert.ok(!actor.actions.some(a=>a.sourceId===item.id && a.executable && !a.disabled))
    }
})
