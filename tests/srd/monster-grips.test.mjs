import {treat,treatmentsFor} from "../../scripts/srd/restoration.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {fighter} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {applyCondition,detach,effect,has} from "../../scripts/srd/core.mjs"
import {escapeHold} from "../../scripts/srd/compulsion.mjs"
import {freeWebbedAlly} from "../../scripts/srd/monster-powers.mjs"

const check=(name,fn)=>test(name,{skip:!existsSync(packDirectory)},fn)
const at=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const foe=(i,x,y)=>fighter("foe"+i,"enemy",[],{start:true,position:at(x,y)})
const multi="roper-multiattack",tendril="roper-tendril",reel="roper-reel",toxin="chuul-tentacles"
const held=t=>effect(t,"grapple")
const action=(c,key)=>c.actor.actions.find(a=>a.srd?.key===key)
const event=(c,t,phase,n=.5)=>srdEvent({...c,actor:t,roller:dice(n)},phase)
async function arena(name,key,opts={}) {
    const c=power(await monster(name),key,opts)
    assert.ok(c.action?.executable,name+" missing "+key)
    return c
}

check("roper uses the actual tendrils, reels up to 25 feet and bites once with one action",async()=>{
    const c=await arena("Roper",multi,{x:8})
    const {actor,target,sim,state}=c
    assert.equal(action(c,tendril).attackBonus,7)
    assert.equal(action(c,tendril).range,50)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,multi)
    target.reactionAvailable=true
    const hp=target.currentHP
    c.use(.65)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.actionUses.Tendril,1)
    assert.equal(actor.actionUses.Reel,1)
    assert.equal(actor.actionUses.Bite,1)
    assert.equal(held(target)?.escapeDC,15)
    assert.ok(has(target,"grappled") && has(target,"restrained"))
    assert.equal(target.position.x,3)
    assert.equal(target.reactionAvailable,true)
    assert.ok(target.currentHP<hp)
    for(const ability of ["str","con"]) {
        const mode={}
        srdEvent({...c,actor:target},"saveMode",{ability,mode})
        assert.equal(!!mode.disadvantage,ability==="str")
    }
    assert.ok(escapeHold({...c,actor:target,roller:dice(.99)}))
    assert.ok(!held(target) && !has(target,"restrained"))
    assert.equal(actor.srdTendrils?.size??0,0)
})

check("a roper retries a missed attack up to four times, cannot bite out of reach or through walls",async()=>{
    const c=await arena("Roper",multi,{x:12})
    const {actor,target}=c
    c.use(0)
    assert.equal(actor.actionUses.Tendril,4)
    assert.ok(!held(target))
    c.next()
    c.use(.7)
    assert.equal(actor.actionUses.Tendril,5)
    assert.ok(held(target))
    assert.equal(target.position.x,7)
    assert.equal(target.currentHP,target.maxHP)
    assert.ok(!actor.actionUses.Bite)
    c.next()
    c.use(.7)
    assert.equal(actor.actionUses.Bite,1)
    assert.equal(target.position.x,3)
    const wall={c:[500,0,500,1500],move:1,sight:1,sound:1,light:1}
    const b=await arena("Roper",multi,{x:7,walls:[wall]})
    assert.equal(b.score(),0)
    assert.equal(b.use(),false)
    assert.equal(b.actor.actionSlotsRemaining,1)
})

check("a roper stops at a blocker, releases on displacement, incapacity and on death",async()=>{
    for (const end of ["move","stun","death"]) {
        const friend=fighter("friend","party",[],{position:at(5)})
        const c=await arena("Roper",multi,{x:7,extra:[friend]})
        const {actor,target,sim,state,roundStats}=c
        c.use(.7)
        assert.ok(held(target))
        assert.equal(target.position.x,6)
        if(end==="move") {
            target.position=at(16)
            sim.moved(state,target,dice(.5),roundStats,50)
        } else if (end==="stun") applyCondition({...c,actor:target},actor,"stunned")
        else sim.applyDamage(state,target,actor,{name:"light",damageType:"radiant"},500,roundStats,{roller:dice(.5)})
        assert.ok(!held(target),end)
        assert.ok(!has(target,"grappled") && !has(target,"restrained"),end)
    }
})

check("four different victims per multiattack and six connected tendrils at most",async()=>{
    const c=await arena("Roper",multi,{x:10,extra:[0,1,3,4,5,6].map(y=>foe(y,10,y))})
    c.use(.9)
    assert.equal(c.actor.srdTendrils.size,4)
    c.next()
    c.use(.9)
    assert.equal(c.actor.srdTendrils.size,6)
    assert.equal(c.actor.actionUses.Tendril,6)
    assert.equal(c.state.combatants.filter(t=>held(t)).length,6)
    c.next()
    assert.equal(c.sim.resolveTurnAction(c.state,c.actor,action(c,tendril),dice(.8),c.roundStats),false)
})

check("chuul follows its pincers with one poison save, including a grapple acquired on that turn",async()=>{
    const c=await arena("Chuul",toxin,{x:4})
    const {actor,target,sim,state,roundStats}=c
    assert.equal(c.score(),0)
    assert.equal(c.use(),false)
    const pair=sim.chooseAction(state,actor)
    assert.equal(pair.components.length,2)
    assert.equal(pair.srd?.afterGrip,toxin)
    target.saveBonuses.con=-20
    target.abilityMods.con=-10
    sim.resolveTurnAction(state,actor,pair,dice(.6),roundStats)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.actionUses.Tentacles,1)
    assert.equal(held(target)?.escapeDC,14)
    assert.ok(has(target,"poisoned") && has(target,"paralyzed"))
    detach(c,held(target))
    assert.ok(has(target,"paralyzed"))
    target.saveBonuses.con=20
    target.abilityMods.con=10
    event(c,target,"end",.99)
    assert.ok(!has(target,"poisoned") && !has(target,"paralyzed"))
})
check("chuul grapples up to Large, respects immunity and disabled activities",async()=>{
    for (const mode of ["huge","immune","disabled","other"]) {
        const doc=await rawMonster("Chuul")
        if (mode==="disabled") doc.items.find(t=>t.system.identifier==="tentacles").system.activities.BrAr9lF8TvsDoyxu.disabled=true
        if (mode==="other") doc._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.other"
        const c=power(FoundryActorAdapter.fromActor(doc,{team:"enemy"}),toxin,{x:3})
        const {actor,target,sim,state,roundStats}=c
        if(mode==="huge") target.srd.sizeRank=4
        if(mode==="immune") target.conditionImmunities.push("poisoned")
        const pair=actor.actions.find(a=>a.components.length)
        assert.ok(pair)
        sim.resolveTurnAction(state,actor,pair,dice(.8),roundStats)
        assert.ok(!actor.actionUses.Tentacles)
        assert.equal(!!held(target),mode==="immune" || mode==="disabled")
        assert.ok(!has(target,"paralyzed"))
    }
})

check("breaking a tendril uses AC 20, its own ten HP, one strike and one replacement next turn",async()=>{
    const club=new CombatActionModel({name:"Club",type:"attack",attackBonus:12,damageFormula:"10",damageType:"bludgeoning",tags:["melee"]})
    const ally=fighter("rescuer","enemy",[],{position:at(10,3),actions:[club],start:true})
    const c=await arena("Roper",tendril,{x:10,extra:[ally]})
    c.use(.6)
    const victim=c.state.combatants.find(held)
    const helper=c.state.combatants.find(t=>t!==victim && t.team==="enemy")
    helper.actions=[club]
    assert.ok(victim && helper)
    const before=c.actor.currentHP
    const cut=n=>freeWebbedAlly({...c,actor:helper,roller:dice(n)})
    assert.ok(cut(.3))
    assert.equal(held(victim).webHP,10)
    assert.ok(cut(.5))
    assert.ok(!held(victim))
    assert.equal(c.actor.currentHP,before)
    assert.equal(c.actor.srdBrokenTendrils,1)
    event(c,c.actor,"start")
    assert.equal(c.actor.srdBrokenTendrils??0,0)
})
check("an adjacent ally can break the tendril by Strength and disabling advantage also disables the grip penalty",async()=>{
    const ally=foe("s",10,3)
    const c=await arena("Roper",tendril,{x:10,extra:[ally]})
    c.use(.6)
    const victim=c.state.combatants.find(held)
    const helper=c.state.combatants.find(t=>t!==victim && t.team==="enemy")
    assert.equal(checkMode(c,victim,"str").disadvantage,true)
    c.state.options.useAdvantage=false
    assert.ok(!checkMode(c,victim,"str").disadvantage)
    const mode={}
    srdEvent({...c,actor:victim},"saveMode",{ability:"str",mode})
    assert.ok(!mode.disadvantage)
    assert.ok(freeWebbedAlly({...c,actor:helper,roller:dice(.99)}))
    assert.ok(!held(victim))
    assert.equal(helper.actionUses.Escape,1)
})
check("roper respects active and spent tendrils and never gains one for a suppressed activity",async()=>{
    for (const key of ["spent","disabled","foreign"]) {
        const doc=await rawMonster("Roper")
        const grips=doc.items.find(t=>t.system.identifier==="grasping-tendrils")
        if (key==="spent") grips.system.uses.spent=6
        if (key==="disabled") grips.system.activities.tmKWsSAfWOtSqU7h.disabled=true
        if (key==="foreign") doc._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.other"
        const c=power(FoundryActorAdapter.fromActor(doc,{team:"enemy"}),tendril,{x:7})
        if (key==="spent") {
            assert.equal(c.score(),0)
            event(c,c.actor,"start")
            assert.ok(c.score()>0)
        } else assert.ok(!c.action)
    }
})

const smother="rug-smother",rug="Rug of Smothering"
const spit="blinding-spittle",mouth="Gibbering Mouther"
check("the rug hits with no upfront damage, then squeezes, prevents breathing and releases the victim",async()=>{
    const c=await arena(rug,smother,{x:3})
    const {actor,action,target,sim,state}=c
    const hp=target.currentHP
    assert.equal(action.attackBonus,5)
    assert.equal(sim.chooseAction(state,actor),action)
    c.use(.6)
    assert.equal(target.currentHP,hp)
    assert.equal(held(target)?.escapeDC,13)
    assert.ok(has(target,"restrained") && has(target,"grappled") && has(target,"blinded"))
    assert.ok(target.srdSmother)
    c.next()
    assert.equal(c.score(),0)
    event(c,target,"start",0)
    assert.equal(target.currentHP,hp-5)
    assert.equal(target.srdBreath.left,0)
    event(c,target,"end")
    assert.ok(escapeHold({...c,actor:target,roller:dice(.99)}))
    assert.ok(!has(target,"blinded") && !target.srdSmother && !target.srdBreath)
    event(c,target,"start")
    assert.equal(target.currentHP,hp-5)
})
check("the rug cannot grab Large targets and cannot suffocate creatures that do not breathe",async()=>{
    const c=await arena(rug,smother,{x:3})
    c.target.srd.sizeRank=3
    assert.equal(c.score(),0)
    c.target.srd.sizeRank=2
    c.target.conditionImmunities.push("grappled")
    assert.equal(c.score(),0)
    c.target.conditionImmunities=[]
    c.target.srd.kind="construct"
    c.use(.7)
    event(c,c.target,"start")
    assert.ok(!c.target.srdBreath)
    assert.ok(c.target.currentHP<c.target.maxHP)
})
check("the rug shares damage once, including the killing blow, and respects each victim's traits",async()=>{
    for (const resist of [false,true]) {
        const c=await arena(rug,smother,{x:3})
        const {actor,target,sim,state,roundStats}=c
        c.use(.6)
        const hp=target.currentHP
        target.resistances.push("fire")
        state.options.useResistances=resist
        actor.currentHP=6
        sim.applyDamage(state,target,actor,{name:"flash",damageType:"fire"},12,roundStats,{roller:dice(.6)})
        assert.equal(actor.currentHP,0)
        assert.equal(target.currentHP,hp-(resist?3:6))
        assert.ok(!held(target))
        assert.ok(!target.srdSmother)
    }
})
check("damage transfer requires its own enabled card and ends when no one is held",async()=>{
    for(const mode of ["disabled","unheld"]) {
        const doc=await rawMonster(rug)
        if(mode==="disabled") doc.items.find(t=>t.system.identifier==="damage-transfer").system.activities.zCjol5maXdc3qylg.disabled=true
        const c=power(FoundryActorAdapter.fromActor(doc,{team:"party"}),smother,{x:3})
        const {actor,target,sim,state,roundStats}=c
        c.use(.6)
        if (mode==="unheld") detach(c,held(target))
        const hp=actor.currentHP
        sim.applyDamage(state,target,actor,{name:"flash",damageType:"fire"},10,roundStats,{roller:dice(.6)})
        assert.equal(actor.currentHP,hp-10)
        assert.equal(target.currentHP,target.maxHP)
    }
})

check("the mouther bites once and blinds from a visible point, paying recharge in multiattack",async()=>{
    const c=await arena(mouth,spit,{x:2})
    const {actor,target,sim,state,action,roundStats}=c
    target.saveBonuses.dex=target.saveBonuses.str=-20
    assert.equal(action.range,15)
    assert.equal(action.recharge,5)
    const pair=sim.chooseAction(state,actor)
    assert.equal(pair.srd?.afterGrip,spit)
    const hp=target.currentHP
    sim.resolveTurnAction(state,actor,pair,dice(.6),roundStats)
    assert.ok(target.currentHP<hp)
    assert.ok(has(target,"prone"))
    assert.equal(actor.actionUses[action.name],1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(has(target,"blinded") && !has(actor,"blinded"))
    assert.equal(action.rechargeCharged,false)
    event(c,actor,"end")
    event(c,target,"start")
    event(c,target,"end")
    assert.ok(has(target,"blinded"))
    event(c,actor,"start")
    sim.rollRecharges(actor,dice(.5),state.options,state)
    assert.ok(!c.available())
    event(c,actor,"end")
    assert.ok(!has(target,"blinded"))
    sim.rollRecharges(actor,dice(.7),state.options,state)
    assert.ok(c.available())
})
check("the spittle covers the edge of a five-foot burst, respects walls, saves and the recharge switch",async()=>{
    const extra=[foe("a",5,3),foe("b",4,3),foe("c",6,2)]
    extra[1].saveBonuses.dex=30
    const c=await arena(mouth,spit,{x:5,extra})
    c.use(0)
    assert.ok(has(c.target,"blinded"))
    assert.ok(has(extra[0],"blinded"))
    assert.ok(!has(extra[1],"blinded"))
    assert.ok(!has(extra[2],"blinded"))
    c.next()
    assert.ok(!c.available())
    c.state.options.useRecharge=false
    assert.ok(c.available())
    const wall=await arena(mouth,spit,{x:4,walls:[{c:[300,0,300,1500],move:1,sight:1,light:1}]})
    assert.equal(wall.score(),0)
    assert.equal(wall.use(),false)
    assert.ok(wall.action.rechargeCharged)
})
check("the mouther only absorbs an actual kill, never a survivor or a miss",async()=>{
    for(const mode of ["miss","large","dead"]) {
        const c=await arena(mouth,spit,{x:2})
        const {actor,target,sim,state,roundStats}=c
        const bite=actor.actions.find(a=>a.name==="Bites")
        if (mode==="large") target.srd.sizeRank=3
        else target.currentHP=1
        target.saveBonuses.str=-30
        sim.resolveTurnAction(state,actor,bite,dice(mode==="miss"?0:.75),roundStats)
        assert.equal(!!target.srdAbsorbed,mode==="dead")
        if(mode==="large") assert.ok(!has(target,"prone"))
    }
})

check("ending the chuul poison also ends paralysis and further saves, while removing paralysis alone leaves poison",async()=>{
    for (const cure of ["protection-from-poison","lay-on-hands","lesser-restoration"]) {
        const c=await arena("Chuul",toxin,{x:3})
        const {actor,target,sim,state,roundStats}=c
        target.saveBonuses.con=-30
        sim.resolveTurnAction(state,actor,sim.chooseAction(state,actor),dice(.6),roundStats)
        assert.ok(has(target,"poisoned") && has(target,"paralyzed"))
        treat(c,target,treatmentsFor(target,cure,1))
        const onlyParalysis=cure==="lesser-restoration"
        assert.equal(has(target,"poisoned"),onlyParalysis)
        assert.ok(!has(target,"paralyzed"),cure)
        assert.equal(!!effect(target,toxin),onlyParalysis)
        assert.ok(held(target))
    }
})
