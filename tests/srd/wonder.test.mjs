import assert from "node:assert/strict"
import { readPacks } from "../heroes/srd-fixture.mjs"
import { check, item, owner, devices, trial, monster } from "./device-fixture.mjs"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { detach } from "../../scripts/srd/core.mjs"
import { srdActionScore, srdTargets, srdEvent } from "../../scripts/srd/effects.mjs"

check("object-only and travel-only magic items never become free offensive spells from a granted copy",()=>{
    for (const [id,key] of [["ring-of-telekinesis","telekinesis"],["amulet-of-the-planes","plane-shift"]]) {
        const device=item(id), grant=item(key,"spells")
        grant.id="granted"
        grant.system.sourceItem=device.type+":"+id
        const actor=owner([device,grant],"wizard")
        assert.equal(actor.actions.filter(a=>a.srd?.key===key).length,0,id)
        assert.ok(actor.srd.coverage.some(c=>c.name===device.name && c.reason))
        const learned=item(key,"spells")
        assert.equal(owner([device,grant,learned],"wizard").actions.filter(a=>a.srd?.key===key).length,1)
    }
})

function prepare(roll,{spent=0,x=10,dice=.1}={}) {
    const wand=item("wand-of-wonder")
    wand.system.uses.spent=spent
    const actor=owner([wand],"wizard")
    actor.actionSlotsRemaining=1
    actor.turnSpellCast={}
    const foe=monster("foe","humanoid")
    foe.position.x=x
    const ctx=trial(actor,foe)
    ctx.state.options.showDebugRun=true
    const [action]=devices(actor)
    const roller=new DiceRoller(()=>dice)
    const die=roller.die.bind(roller)
    let rolls=0
    roller.die=n=>n===100 && !rolls++ ? roll : die(n)
    return {...ctx,wand,action,foe,roller,rolls:()=>rolls,
        use:()=>ctx.sim.resolveTurnAction(ctx.state,actor,action,roller,ctx.roundStats)}
}

check("Wand of Wonder offers exactly one action, rolls after target choice and consumes one shared charge",()=>{
    const ctx=prepare(70,{spent:6,x:25})
    const {actor,action,foe,sim,state,wand}=ctx
    assert.equal(devices(actor).length,1)
    assert.equal(action.srd.key,"wand-of-wonder")
    assert.equal(action.range,120)
    assert.equal(action.costs[0].remaining,1)
    assert.deepEqual(srdTargets(ctx),[])
    assert.equal(ctx.use(),false)
    assert.equal(actor.resourcesUsed,0)
    foe.position.x=24
    assert.ok(srdActionScore(ctx)>0)
    assert.equal(sim.chooseAction(state,actor),action)
    assert.equal(ctx.rolls(),0)
    assert.equal(ctx.use(),true)
    assert.equal(ctx.rolls(),1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.turnSpellCast.actionLeveled,true)
    assert.ok(foe.currentHP<foe.maxHP)
    assert.equal(ctx.use(),false)
    assert.equal(ctx.rolls(),1)
    assert.equal(wand.system.uses.spent,6)
    assert.ok(!devices(owner([wand],"fighter")).length)
    wand.system.attuned=false
    assert.ok(!devices(owner([wand],"wizard")).length)
})

check("all 100 d100 values follow the 2014 Wand of Wonder table, including both endpoints",async()=>{
    const {wonderResults}=await import("../../scripts/srd/wonder.mjs")
    const {tables}=await readPacks(["tables"])
    const table=tables.find(t=>t._id==="X03rbSjVcNNJNqa8")
    assert.equal(table.formula,"1d100")
    assert.deepEqual(wonderResults.map(([end],i)=>[i?wonderResults[i-1][0]+1:1,end]),table.results.map(r=>r.range))
    for (let roll=1;roll<=100;roll++) {
        const ctx=prepare(roll)
        const key=wonderResults.find(([through])=>roll<=through)[1]
        assert.equal(ctx.use(),true,"roll "+roll)
        assert.equal(ctx.actor.resourcesUsed,1,key)
        assert.equal(ctx.actor.actionSlotsRemaining,0,key)
        assert.ok(ctx.state.log.some(line=>line.includes("d100="+roll+" ") && line.includes(key)),key)
    }
})

check("spell results include the chosen target or the wielder, respecting concentration and line of effect",()=>{
    for (const [roll,key] of [[1,"slow"],[6,"faerie-fire"],[16,"gust-of-wind"],[21,"detect-thoughts"],[26,"stinking-cloud"],
        [37,"lightning-bolt"],[54,"darkness"],[70,"fireball"],[80,"invisibility"]]) {
        const ctx=prepare(roll)
        const {actor,foe}=ctx
        const other=monster("bystander","humanoid")
        other.position.y=10
        ctx.state.combatants.push(other)
        assert.equal(ctx.use(),true,key)
        assert.equal(actor.turnSpellCast.actionLeveled,true,key)
        const instant=[37,70].includes(roll)
        if (instant) assert.ok(foe.currentHP<foe.maxHP,key)
        else {
            assert.ok(actor.concentration,key)
            const entry=[...ctx.state.srdEffects].find(e=>e.key===key)
            assert.ok(entry,key)
            if ([1,6,21].includes(roll)) assert.equal(entry.target.id,foe.id,key)
            if (roll===6) {
                assert.equal(entry.zone?.radius,10)
                assert.ok(entry.zone.dimOnly && entry.follows)
                assert.equal(entry.anchor,foe)
            }
            if ([26,54].includes(roll)) assert.equal(entry.zone.position.x,foe.position.x,key)
            if (roll===80) assert.ok(actor.conditions.some(c=>c.id==="invisible"))
        }
        assert.equal(other.currentHP,other.maxHP,key)
        assert.ok(!other.srdEffects?.length,key)
    }
})

check("wand stun wears off at next start, blindness and petrification allow the specified saves",()=>{
    const stun=prepare(11)
    assert.ok(stun.use())
    assert.ok(stun.actor.conditions.some(c=>c.id==="stunned"))
    assert.ok(!stun.actor.turnSpellCast.actionLeveled)
    srdEvent(stun,"start")
    assert.ok(!stun.actor.conditions.some(c=>c.id==="stunned"))
    const burst=prepare(91,{x:3})
    assert.ok(burst.use())
    for (const target of [burst.actor,burst.foe]) {
        assert.ok(target.conditions.some(c=>c.id==="blinded"))
        srdEvent({...burst,actor:target,roller:new DiceRoller(()=>.99)},"end")
        assert.ok(!target.conditions.some(c=>c.id==="blinded"))
    }
    const stone=prepare(100)
    assert.ok(stone.use())
    assert.ok(stone.foe.conditions.some(c=>c.id==="petrified"))
    for (const success of [false,true]) {
        const ctx=prepare(99,{dice:.6})
        assert.ok(ctx.use())
        assert.ok(ctx.foe.conditions.some(c=>c.id==="restrained"))
        const turn={...ctx,actor:ctx.foe,roller:new DiceRoller(()=>success ? .99 : .1)}
        srdEvent(turn,"start")
        srdEvent(turn,"end")
        assert.ok(!ctx.foe.conditions.some(c=>c.id==="restrained"))
        assert.equal(ctx.foe.conditions.some(c=>c.id==="petrified"),!success)
    }
})

check("the animal appears near the target as an independent neutral, not as an allied summon",()=>{
    for (const [dice,hp] of [[.24,45],[.25,76],[.49,76],[.5,1]]) {
        const ctx=prepare(34,{dice})
        assert.ok(ctx.use())
        const animal=ctx.state.combatants[2]
        assert.equal(animal.maxHP,hp)
        assert.equal(animal.team,"neutral")
        assert.equal(animal.engaged,false)
        assert.ok(!animal.summonedById)
        const distance=ctx.sim.distance(ctx.state,animal,ctx.foe)
        assert.ok(distance<=5,JSON.stringify({hp,position:animal.position,distance}))
        assert.notDeepEqual(animal.position,ctx.foe.position)
    }
})

check("Enlarge and Reduce apply opposite changes to size, Strength saves and weapon damage, then unwind",()=>{
    for (const reduced of [true,false]) {
        const ctx=prepare(reduced?66:50,{x:4})
        const actor=reduced?ctx.actor:ctx.foe
        const target=reduced?ctx.foe:ctx.actor
        const original={...actor.size}
        assert.ok(ctx.use())
        const entry=actor.srdEffects.find(e=>e.key==="enlarge-reduce")
        assert.equal(actor.srd.sizeRank,reduced?1:3)
        assert.equal(actor.size.width,reduced?1:2)
        const mode={}
        srdEvent({...ctx,actor},"saveMode",{ability:"str",mode,action:ctx.action})
        assert.ok(mode[reduced?"disadvantage":"advantage"])
        const action=new CombatActionModel({id:"hit",name:"Hit",type:"attack",range:30,
            attackBonus:20,damageFormula:"10",damageType:"bludgeoning",tags:["weaponAttack","ranged"]})
        const before=target.currentHP
        ctx.sim.resolveAttackDamage(ctx.state,actor,target,action,new DiceRoller(()=>.5),ctx.roundStats,action.attacks[0])
        assert.equal(before-target.currentHP,reduced?7:13)
        detach(ctx,entry)
        assert.deepEqual(actor.size,original)
        assert.equal(actor.srd.sizeRank,undefined)
    }
})

check("only a single charge is paid even if a spell result affects the caster, allies and enemies",()=>{
    const ctx=prepare(70,{x:3})
    const ally=monster("ally","humanoid")
    ally.team="party"
    ctx.state.combatants.push(ally)
    const before=structuredClone(ctx.actor.spellSlots)
    assert.ok(ctx.use())
    for(const t of ctx.state.combatants) assert.ok(t.currentHP<t.maxHP,t.id)
    assert.deepEqual(ctx.actor.spellSlots,before)
    assert.equal(ctx.actor.resourcesUsed,1)
})

check("butterflies obscure the area and a line of gems divides its total among intersecting creatures",()=>{
    const cloud=prepare(48)
    assert.ok(cloud.use())
    const entry=cloud.state.srdZones[0]
    assert.deepEqual([entry.zone.kind,entry.zone.radius,entry.remaining],["fog",30,100])
    const gems=prepare(88,{x:5})
    const other=monster("other","humanoid")
    const far=monster("far","humanoid")
    far.position.x=9
    gems.state.combatants.push(other,far)
    assert.ok(gems.use())
    assert.equal(other.currentHP,25)
    assert.equal(gems.foe.currentHP,25)
    assert.equal(far.currentHP,30)
    assert.equal(gems.actor.currentHP,gems.actor.maxHP)
})
