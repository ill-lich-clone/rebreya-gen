import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {rawMonster,monster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {has,effect,detach} from "../../scripts/srd/core.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"

const pack={skip:!existsSync(packDirectory)}
const web="monster-web",breath="blinding-breath"
test("the dust cone has a real save, repeat at turn end, footprint and recharge without a spell slot",()=>{
    const c=power("dust-mephit",breath)
    assert.ok(c.available())
    const {action:a,actor,target,state,sim}=c
    assert.deepEqual([a.saveAbility,a.saveDC,a.areaSize,a.aoeShape,a.areaOrigin,a.recharge],["dex",10,15,"cone","self",6])
    assert.ok(!a.consumesSpellSlot && !a.tags.includes("spell") && c.score()>0)
    const hp=target.currentHP
    assert.ok(c.use(.01))
    assert.equal(target.currentHP,hp)
    assert.ok(has(target,"blinded") && !has(actor,"blinded"))
    assert.equal(effect(target,breath).remaining,10)
    assert.ok(!c.available())
    c.next()
    srdEvent({...c,actor:target,roller:dice(.01)},"end")
    assert.ok(has(target,"blinded"))
    srdEvent({...c,actor:target,roller:dice(.99)},"end")
    assert.ok(!has(target,"blinded"))
    sim.rollRecharges(actor,dice(.71),state.options,state)
    assert.ok(!c.available())
    sim.rollRecharges(actor,dice(.99),state.options,state)
    assert.ok(c.available())
    target.position.x=6
    assert.equal(c.candidates().length,0)
})

test("a web attack restrains on hit without damage and only a successful Strength check breaks the net",()=>{
    const c=power("giant-spider",web,{x:7})
    assert.ok(c.available())
    const {target,action:a}=c
    assert.deepEqual([a.range,a.srd.normalRange,a.attackBonus,a.saveDC,a.recharge],[60,30,5,12,5])
    assert.ok(c.score()>0)
    assert.ok(c.use(.8))
    assert.equal(target.currentHP,target.maxHP)
    assert.ok(has(target,"restrained"))
    assert.equal(c.actor.damageDealt,0)
    assert.equal(c.actor.concentration??null,null)
    assert.ok(!c.available())
    target.abilityMods.dex=20
    const escape=r=>srdEvent({...c,actor:target,roller:dice(r)},"escape")
    c.next()
    assert.ok(escape(0) && has(target,"restrained"))
    c.next()
    assert.ok(escape(.95) && !has(target,"restrained"))
    assert.equal(target.actionUses.Escape,2)
})

test("the web uses the normal ranged attack path, including miss, long range, immunity and AI",()=>{
    const c=power("giant-spider",web,{x:10})
    assert.ok(c.available())
    const roller=dice(.01), original=roller.d20Result.bind(roller)
    let mode
    roller.d20Result=m=>{mode=m;return original(m)}
    assert.ok(c.use(roller))
    assert.ok(mode?.disadvantage)
    assert.ok(!has(c.target,"restrained") && !c.available())
    c.next()
    c.sim.rollRecharges(c.actor,dice(.8),c.state.options,c.state)
    assert.ok(c.available())
    c.target.conditionImmunities.push("restrained")
    assert.equal(c.score(),0)
    c.target.conditionImmunities=[]
    c.target.position.x=16
    assert.equal(c.candidates().length,0)
    c.target.position.x=7
    c.sim.runTurn(c.state,c.actor,dice(.8),c.roundStats)
    assert.ok(has(c.target,"restrained"))
    assert.ok(!c.available())
})

test("specific 2014 powers keep translated labels, explicit DC and spent charges and reject forged provenance",pack,async()=>{
    const trap=power(await monster("Ettercap"),web)
    assert.ok(trap.available())
    assert.equal(trap.action.saveDC,11)
    trap.target.srd.sizeRank=4
    assert.equal(trap.candidates().length,0)
    const doc=await rawMonster("Dust Mephit")
    const item=doc.items.find(i=>i.system.identifier==="blinding-breath")
    item.name="Ослепляющее дыхание"
    item.system.identifier="local"
    const activity=Object.values(item.system.activities)[0]
    const read=()=>FoundryActorAdapter.fromActor(doc).actions.find(a=>a.srd?.key===breath)
    item.system.uses.spent=1
    activity.save.dc={calculation:"",formula:"13"}
    assert.equal(read().saveDC,13)
    assert.equal(read().name,item.name)
    assert.equal(read().rechargeCharged,false)
    doc._stats={compendiumSource:"Compendium.other.monsters.Actor."+doc.id}
    assert.ok(!read())
    delete doc._stats.compendiumSource
    item.system.source.rules="2024"
    assert.ok(!read())
})

test("an adjacent ally can cut silk without injuring the trapped creature, and pays the weapon use only once",async()=>{
    const {fighter}=await import("./duel.mjs")
    const {CombatActionModel}=await import("../../scripts/combat-simulator.mjs")
    const helper=fighter("friend","enemy")
    helper.position={x:5,y:3,levelId:"base"}
    const c=power("giant-spider",web,{x:5,extra:[helper]})
    const {sim,state,target}=c
    assert.ok(c.use(.8))
    const victim=[target,helper].find(t=>has(t,"restrained"))
    const ally=victim===target?helper:target
    const strike=new CombatActionModel({type:"attack",id:"blade",name:"blade",range:5,attackBonus:10,
        damageFormula:"3",damageType:"fire",costs:[{key:"edge",label:"edge",remaining:1,cost:1}],tags:["weaponAttack","melee"]})
    ally.actions=[strike]
    ally.pools.edge=1
    const before=victim.currentHP
    sim.runTurn(state,ally,dice(.65),c.roundStats)
    assert.equal(victim.currentHP,before)
    assert.equal(ally.pools.edge,0)
    assert.equal(ally.actionUses.blade,1)
    assert.ok(!has(victim,"restrained"))
    assert.equal(state.srdWebs.size,0)
})

test("a net has five HP, ignores bludgeoning, does not regenerate, and a trapped creature attacks at disadvantage",async()=>{
    const {CombatActionModel}=await import("../../scripts/combat-simulator.mjs")
    const c=power("giant-spider",web)
    assert.ok(c.use())
    c.target.abilityMods.str=-4
    const hit={type:"attack",id:"edge",name:"edge",range:5,attackBonus:12,damageFormula:"3",tags:["melee","weaponAttack"]}
    c.target.actions=["bludgeoning","slashing"].map((damageType,i)=>new CombatActionModel({...hit,id:"w"+i,name:"w"+i,damageType}))
    let disadvantage=false
    const roller=dice(.7),old=roller.d20Result.bind(roller)
    roller.d20Result=m=>{disadvantage=m.disadvantage;return old(m)}
    const cut=()=>srdEvent({...c,actor:c.target,roller},"escape")
    const entry=effect(c.target,web)
    c.next()
    assert.ok(cut())
    assert.equal(c.target.actionUses.w1,1)
    assert.ok(disadvantage)
    assert.equal(entry.webHP,2)
    assert.ok(has(c.target,"restrained"))
    c.next()
    assert.ok(cut())
    assert.equal(c.target.actionUses.w1,2)
    assert.ok(!has(c.target,"restrained"))
})

test("invisibility of both fey-sized attackers is a concentration power with no slot, broken on their own attack",()=>{
    for (const [kind,key] of [["sprite","sprite-invisibility"],["green-hag","invisible-passage"]]) {
        const c=power(kind,key,{x:3})
        assert.ok(c.available())
        assert.ok(c.use())
        const {actor,target,sim,state}=c
        assert.ok(actor.concentration && has(actor,"invisible"))
        assert.equal(c.score(),0)
        assert.equal(state.world.canSee(target,actor),false)
        c.next()
        target.position.x=2
        const strike=actor.actions.find(a=>a.type==="attack" && a.tags.includes("melee"))
        assert.ok(strike)
        sim.resolveAttackDamage(state,actor,target,strike,dice(.01),c.roundStats)
        assert.ok(!actor.concentration && !has(actor,"invisible"))
        assert.equal(c.score(),0,"do not spend every second turn hiding in melee")
        c.next()
        assert.ok(c.use())
        sim.endConcentration(state,actor)
        assert.ok(!has(actor,"invisible"))
    }
})

test("a magmin can light itself as a bonus, move the glow and extinguish it without changing scene lighting",()=>{
    const c=power("magmin","ignited-illumination",{globalLight:false,x:5})
    assert.ok(c.available())
    const {state,actor,sim}=c
    const before=JSON.stringify(state.scene)
    const at=x=>state.world.illumination({position:{x,y:2,levelId:"base",elevation:0},size:{width:1,height:1}})
    assert.equal(at(1),"dark")
    assert.ok(c.use())
    assert.ok(actor.bonusSpent && actor.actionSlotsRemaining===1)
    assert.equal(at(1),"bright")
    assert.equal(at(4),"dim")
    assert.equal(at(8),"dark")
    c.next()
    actor.position.x=10
    sim.moved(state,actor,c.roller,c.roundStats)
    assert.equal(at(1),"dark")
    assert.equal(at(10),"bright")
    assert.equal(c.score(),0)
    assert.ok(c.use())
    assert.equal(at(10),"dark")
    assert.equal(JSON.stringify(state.scene),before)
})

test("ink only works underwater and leaves a stationary cloud while the octopus escapes",()=>{
    const regions=[{id:"sea",flags:{"rebreya-gen":{water:{depth:20,surface:15}}},
        shapes:[{type:"rectangle",x:0,y:0,width:2400,height:1500}]}]
    for(const [kind,radius] of [["octopus",5],["giant-octopus",20]]) {
        const dry=power(kind,"ink-cloud")
        assert.ok(dry.action && !dry.candidates().length)
        const c=power(kind,"ink-cloud",{regions,x:6})
        const {state,actor,target}=c
        actor.currentHP=Math.ceil(actor.maxHP/3)
        const origin={...actor.position}
        assert.ok(c.available() && c.score()>0)
        assert.ok(c.use())
        const ink=state.srdZones.find(e=>e.key==="ink-cloud")
        assert.equal(ink.zone.radius,radius)
        assert.equal(ink.remaining,10)
        assert.deepEqual(ink.zone.position,origin)
        assert.ok(!state.world.canSee(target,{position:origin,size:actor.size}))
        assert.ok(actor.bonusSpent && actor.actionUses.Dash===1)
        assert.notDeepEqual(actor.position,origin)
        c.next()
        assert.ok(!c.available())
    }
})

test("a blink dog teleports to a visible free square and bites once with the same action",()=>{
    const c=power("blink-dog","blink-dog-teleport",{x:9})
    const {state,actor,sim,target,action}=c
    assert.ok(c.available() && c.score()>0)
    assert.equal(action.recharge,4)
    assert.equal(sim.chooseAction(state,actor)?.id,action.id)
    const hp=target.currentHP
    assert.ok(c.use(.8))
    assert.ok(sim.distance(state,actor,target)<=5)
    assert.ok(actor.position.x!==target.position.x || actor.position.y!==target.position.y)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.movementSpent||0,0)
    assert.ok(hp-target.currentHP>=2 && hp-target.currentHP<=7)
    assert.equal(actor.actionUses.Bite,1)
    c.next()
    assert.equal(c.available(),false)
})

test("teleport can follow the bite in danger but cannot aim through an opaque wall",()=>{
    const blocked=power("blink-dog","blink-dog-teleport",{x:8,
        walls:[{id:"wall",c:[450,0,450,1500],move:1,sight:1,light:1,sound:1}]})
    assert.ok(blocked.available() && !blocked.candidates().length)
    assert.equal(blocked.use(),false)
    assert.equal(blocked.action.rechargeCharged,true)
    const c=power("blink-dog","blink-dog-teleport",{x:2})
    assert.equal(c.score(),0)
    c.actor.currentHP=2
    assert.ok(c.score()>0)
    const hp=c.target.currentHP
    assert.ok(c.use(.8))
    assert.ok(c.target.currentHP<hp)
    assert.equal(c.actor.actionUses.Bite,1)
    assert.ok(c.sim.distance(c.state,c.actor,c.target)>5)
})

test("unicorn pays two legendary actions for +2 AC and removes it at the end of its own next turn",async()=>{
    const {getArmorClass}=await import("../../scripts/srd/armor.mjs")
    const c=power("unicorn","shimmering-shield",{x:11})
    const {sim,state,actor,target,action,roundStats}=c
    assert.ok(c.available())
    assert.equal(action.legendaryCost,2)
    assert.equal(action.actionSlot,"legendary")
    assert.equal(actor.legendaryActionsRemaining,3)
    const ac=getArmorClass(actor,0)
    actor.actionSlotsRemaining=0
    actor.turnActionSpent=true
    actor.srdCommand={ordered:false}
    sim.resolveLegendaryActions(state,target,dice(.6),roundStats)
    assert.equal(actor.legendaryActionsRemaining,3)
    actor.srdCommand.ordered=true
    sim.resolveLegendaryActions(state,target,dice(.6),roundStats)
    assert.equal(actor.legendaryActionsRemaining,1)
    assert.equal(getArmorClass(actor,0),ac+2)
    assert.equal(actor.actionSlotsRemaining,0)
    sim.resolveLegendaryActions(state,target,dice(.6),roundStats)
    assert.equal(actor.legendaryActionsRemaining,1,"no hooves out of reach")
    c.next()
    srdEvent(c,"start")
    assert.equal(getArmorClass(actor,0),ac+2)
    srdEvent(c,"end")
    assert.equal(getArmorClass(actor,0),ac)
})

test("a wounded unicorn can spend all three points healing itself even if nobody has fallen",()=>{
    const {sim,state,actor,target,roundStats}=power("unicorn","shimmering-shield",{x:11})
    actor.currentHP=3
    sim.resolveLegendaryActions(state,target,dice(.6),roundStats)
    assert.equal(actor.legendaryActionsRemaining,0)
    assert.ok(actor.currentHP>3)
    assert.equal(actor.actionSlotsRemaining,1)
})

test("a transparent barrier blocks walking but does not stop a blink dog from landing in sight",()=>{
    const c=power("blink-dog","blink-dog-teleport",{x:8,
        walls:[{id:"wall",c:[450,0,450,1500],move:1,sight:0,light:0,sound:1}]})
    assert.ok(c.state.world.canSee(c.actor,c.target))
    assert.ok(!c.state.world.lineOfEffect(c.actor,c.target))
    const hp=c.target.currentHP
    assert.ok(c.use(.8))
    assert.ok(c.actor.position.x>=5 && c.target.currentHP<hp)
})

test("cutting silk breaks invisibility on a miss and preserves real Extra Attack after the net is gone",async()=>{
    const {CombatActionModel}=await import("../../scripts/combat-simulator.mjs")
    const {attach,applyCondition}=await import("../../scripts/srd/core.mjs")
    for (const [rolls,damage,hits,freed] of [[[.01,.7],5,0,true],[[.8,.8],3,0,true],[[.8,.8],6,1,true],[[.01,.01],6,0,false]]) {
        const c=power("giant-spider",web,{x:4})
        assert.ok(c.use(.8))
        const {sim,state,actor,target,roundStats}=c
        target.abilityMods.str=-4
        target.position.x=3
        const blade=new CombatActionModel({type:"attack",id:"edge",name:"sword",range:5,attackBonus:15,attackCount:2,
            damageFormula:String(damage),damageType:"slashing",tags:["melee","weaponAttack","mwak","extraAttack"]})
        target.actions=[blade]
        const ctx={...c,actor:target,action:{srd:{key:"invisibility"}},concentrationId:"hidden"}
        target.concentration={id:"hidden"}
        applyCondition(ctx,target,"invisible")
        attach(ctx,target,{condition:"invisible"})
        const hp=actor.currentHP
        const roller=dice(.7)
        roller.d20=()=>Math.ceil((rolls.shift()??.8)*20)
        assert.ok(srdEvent({...ctx,roller,roundStats},"escape"))
        assert.equal(has(target,"invisible"),false)
        assert.equal(!!target.concentration,false)
        assert.equal(has(target,"restrained"),!freed)
        assert.equal(target.actionUses.sword,1)
        assert.equal(hp-actor.currentHP,damage*hits)
    }
})

test("fey actions keep authored saves and distances and cannot be activated by translated names alone",pack,async()=>{
    for(const [name,key] of [["Dryad","fey-charm"],["Sea Hag","death-glare"],["Sea Hag","horrific-appearance"]]) {
        const doc=await rawMonster(name)
        const item=doc.items.find(i=>i.system.identifier===key)
        const activity=Object.values(item.system.activities).find(a=>a.type==="save")
        const read=()=>{
            const npc=FoundryActorAdapter.fromActor(doc)
            return key==="horrific-appearance" ? npc.srd.monster?.horror : npc.actions.find(a=>a.srd?.key===key)
        }
        item.name="Изменённое название"
        item.system.identifier="translated"
        activity.save.dc={calculation:"",formula:"17"}
        activity.save.ability=["cha"]
        if (key==="horrific-appearance") activity.target.template.size="25"
        else activity.range.value="25"
        const action=read()
        assert.ok(action && action.saveAbility==="cha" && action.saveDC===17 && action.range===25)
        activity.disabled=true
        assert.ok(!read())
        activity.disabled=false
        doc._stats={compendiumSource:"Compendium.homebrew.monsters.Actor."+doc.id}
        assert.ok(!read())
    }
})
