import test from "node:test"
import {existsSync} from "node:fs"
import assert from "node:assert/strict"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {CombatActionModel,EncounterSimulator,SimulationState} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {applyCondition,attach,damage,detach,effect,has,save} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {spellSlow} from "../../scripts/srd/movement-effects.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"

const check=(name,fn)=>test(name,{skip:!existsSync(packDirectory)},fn)
const at=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const ally=(n=1,x=2,y=3)=>fighter("ally"+n,"party",[],{position:at(x,y)})
const event=(c,t,phase,n=.5)=>srdEvent({...c,actor:t,roller:dice(n)},phase)
async function arena(name,key,opts={}) {
    const c=power(await monster(name),key,opts)
    assert.ok(c.action?.executable,name+" missing "+key)
    return c
}
const lead="leadership",divine="divine-eminence",quick="clay-haste",slow="stone-golem-slow"
const attackBonus=(c,t)=>c.sim.rollActiveAttackBonus(c.state,t,dice(.6)).total
const saveBonus=(c,t)=>c.sim.rollActiveSaveBonus(c.state,t,"con",dice(.6)).total
const both=(c,t,n)=>assert.deepEqual([attackBonus(c,t),saveBonus(c,t)],[n,n])

check("a knight leads the allied group for ten rounds, spends one use, never stacks two leadership dice",async()=>{
    const friend=ally(),other=await monster("Knight")
    Object.assign(other,{id:"other",team:"party",position:at(3,4)})
    const c=await arena("Knight",lead,{extra:[friend,other]})
    const {actor,target,action,sim,state,roundStats}=c
    assert.ok(c.score()>0)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,lead)
    assert.ok(c.use())
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(c.available(),false)
    both(c,friend,3)
    both(c,target,0)
    both(c,actor,3)
    const second=other.actions.find(a=>a.srd?.key===lead)
    assert.ok(sim.resolveTurnAction(state,other,second,dice(.7),roundStats))
    both(c,friend,3)
    applyCondition({...c,actor:target},actor,"incapacitated")
    assert.ok(!effect(actor,lead))
    both(c,friend,3)
    for (let i=0;i<9;i++) event(c,other,"start")
    both(c,friend,3)
    event(c,other,"start")
    both(c,friend,0)
    assert.ok(!effect(other,lead))
    assert.ok(action.costs.length)
})
check("leadership checks range, sight, sound, language, allegiance and current ability to speak on every roll",async()=>{
    const friend=ally()
    const c=await arena("Knight",lead,{extra:[friend]})
    const {actor}=c
    Object.assign(actor.srd,{languages:["common"],otherLanguages:false})
    Object.assign(friend.srd,{languages:["common"],otherLanguages:false})
    c.use()
    both(c,friend,3)
    friend.position=at(9)
    both(c,friend,0)
    friend.position=at(7)
    both(c,friend,3)
    friend.srd.languages=["elvish"]
    both(c,friend,0)
    friend.srd.languages=["common"]
    for(const [t,id] of [[friend,"deafened"],[actor,"blinded"],[actor,"silenced"]]) {
        const saved=t.conditions
        t.conditions=[...saved,{id}]
        both(c,friend,0)
        t.conditions=saved
    }
    friend.team="enemy"
    both(c,friend,0)
    friend.team="party"
    both(c,friend,3)
})
check("leadership won't cost a use when nobody can hear a command",async()=>{
    const friend=ally()
    const c=await arena("Knight",lead,{extra:[friend]})
    c.actor.srdSilenced=true
    assert.equal(c.score(),0)
    assert.equal(c.use(),false)
    assert.ok(c.available())
    assert.equal(c.actor.resourcesUsed,0)
})
check("priest spends an actual slot as a bonus action and empowers only melee weapon hits until end of turn",async()=>{
    for (const level of [1,2,3]) {
        const c=await arena("Priest",divine,{x:2})
        const {actor,target,sim,state,roundStats,action}=c
        const mace=actor.actions.find(a=>a.name==="Mace")
        for (const [k,pool] of Object.entries(actor.spellSlots)) if (+k!==level) pool.value=0
        actor.turnSpellCast={}
        const before=actor.spellSlots[level].value
        assert.equal(action.actionSlot,"bonus")
        assert.ok(c.use())
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(actor.spellSlots[level].value,before-1)
        assert.equal(actor.resourcesUsed,1)
        assert.ok(actor.bonusSpent && !actor.turnSpellCast.bonusSpell)
        const radiant=a=>srdEvent({...c,action:a,roller:dice(.5)},"attack",{target,action:a}).find(p=>p.type==="radiant")
        assert.equal(radiant(mace)?.formula,(level+2)+"d6")
        assert.ok(!radiant(attack(60)))
        const hp=target.currentHP
        sim.resolveTurnAction(state,actor,mace,dice(.65),roundStats)
        assert.ok(hp-target.currentHP>10)
        event(c,actor,"end")
        assert.ok(!radiant(mace))
        assert.ok(!effect(actor,divine))
    }
})
check("priest does not spend the slot after attacking, without a target in melee or with no slot",async()=>{
    for (const reason of ["far","empty","late"]) {
        const c=await arena("Priest",divine,{x:reason==="far"?10:2})
        if(reason==="empty") for (const p of Object.values(c.actor.spellSlots)) p.value=0
        if(reason==="late") {
            c.actor.turnActionSpent=true
            c.actor.actionSlotsRemaining=0
        }
        assert.equal(c.score(),0)
        assert.equal(c.use(),false)
        assert.ok(!c.actor.bonusSpent && !c.actor.resourcesUsed)
    }
})

check("priest AI never buys extra damage before choosing a spell and still uses it for a mace",async()=>{
    for (const weaponOnly of [false,true]) {
        const c=await arena("Priest",divine,{x:2})
        const {actor,action,target,sim,state,roundStats}=c
        if (weaponOnly) for (const a of actor.actions) if (a!==action && a.name!=="Mace") a.disabled=true
        sim.runTurn(state,actor,dice(.57),roundStats)
        assert.equal(!!actor.actionUses[action.name],!!actor.actionUses.Mace)
        if (weaponOnly) {
            assert.equal(actor.actionUses.Mace,1)
            assert.equal(actor.actionUses[action.name],1)
            assert.ok(target.currentHP<target.maxHP-8)
        }
        assert.ok(!effect(actor,divine))
    }
})

const clay="Clay Golem",stone="Stone Golem"
check("clay haste is a rechargeable action: +2 AC, Dexterity advantage and a bonus slam until the end of the next turn",async()=>{
    const c=await arena(clay,quick,{x:3})
    const {actor,action,state,sim,target,roundStats}=c
    const ac=getArmorClass(actor),speed=actor.speed,original=actor.actions.length
    assert.equal(action.recharge,5)
    assert.ok(c.use())
    const empowered=()=>{
        assert.equal(getArmorClass(actor),ac+2)
        assert.equal(actor.speed,speed)
        const mode={}
        srdEvent(c,"saveMode",{ability:"dex",mode})
        assert.ok(mode.advantage)
        assert.ok(!c.available())
    }
    empowered()
    const hp=target.currentHP
    const strike=sim.chooseAction(state,actor,{slot:"bonus",phase:"postAction",afterAction:action})
    assert.equal(strike?.sourceId,"vEEJei0CNaNbfQ2w")
    sim.resolveTurnAction(state,actor,strike,dice(.55),roundStats)
    assert.ok(actor.bonusSpent)
    assert.ok(target.currentHP<hp)
    assert.equal(actor.actionSlotsRemaining,0)
    event(c,actor,"end")
    event(c,actor,"start")
    empowered()
    state.options.useAdvantage=false
    const mode={}
    srdEvent(c,"saveMode",{ability:"dex",mode})
    assert.ok(!mode.advantage)
    event(c,actor,"end")
    assert.equal(getArmorClass(actor),ac)
    assert.equal(actor.actions.length,original)
    assert.ok(!actor.srdSlowed && !effect(actor,quick))
})
check("a golem slam reduces maximum HP by actual damage only after a failed save and never heals the clay",async()=>{
    for (const success of [true,false]) {
        const c=await arena(clay,quick,{x:3})
        const {actor,target,state,sim,roundStats}=c
        const slam=actor.actions.find(a=>a.name==="Slam")
        assert.equal(slam.srd?.clayDC,15)
        actor.currentHP=30
        target.saveBonuses.con=success?30:-30
        target.resistances=["bludgeoning"]
        const before=target.maxHP
        sim.resolveTurnAction(state,actor,slam,dice(.5),roundStats)
        assert.ok(target.currentHP<before)
        assert.equal(target.maxHP,success?before:target.currentHP)
        assert.equal(actor.currentHP,30)
    }
})
check("stone slow targets all visible chosen enemies within ten feet and repeats without the spell's AC penalty",async()=>{
    const friend=ally("friend",2,4)
    const extra=[fighter("fail","enemy",[],{start:true,position:at(4,3)}),
        fighter("pass","enemy",[],{start:true,position:at(3,3)}),
        fighter("far","enemy",[],{start:true,position:at(5,3)})]
    const c=await arena(stone,slow,{x:3,extra:[friend,...extra]})
    const {actor,target,sim,state,action}=c
    const speed=target.speed,ac=getArmorClass(target)
    target.reactionAvailable=true
    for(const t of [target,friend,...extra]) t.saveBonuses.wis=t===extra[1]?40:-40
    assert.equal(action.recharge,5)
    assert.equal(action.saveDC,17)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,slow)
    c.use()
    assert.equal(target.speed,speed/2)
    assert.ok(target.srdSlowed && !target.reactionAvailable && !spellSlow(target))
    assert.ok(extra[0].srdSlowed)
    for (const t of [friend,extra[1],extra[2]]) assert.ok(!t.srdSlowed)
    assert.equal(getArmorClass(target),ac)
    target.saveBonuses.wis=30
    event(c,target,"end")
    assert.equal(target.speed,speed)
    assert.ok(!target.srdSlowed && target.reactionAvailable)
    assert.ok(!c.available())
})
check("golems absorb the correct element from incoming attacks or spells including mixed packets",async()=>{
    for (const [name,type] of [[clay,"acid"],["Iron Golem","fire"],["Flesh Golem","lightning"]]) {
        const c=power(await monster(name),null,{x:5})
        const {sim,state,actor,target,roundStats}=c
        actor.currentHP=25
        const source={name:"pulse",damageType:type,tags:["spell"]}
        const roller=dice(.5)
        damage({...c,actor:target,action:source,roller},actor,8,type)
        assert.equal(actor.currentHP,33,name)
        const mixed=sim.finalizeRolledTypedDamage(state,actor,[{amount:7,type},{amount:5,type:"radiant"}])
        sim.applyDamage(state,target,actor,source,mixed.total,roundStats,{adjusted:true,roller,parts:mixed.adjustedParts})
        assert.equal(actor.currentHP,35)
        assert.equal(actor.healingDone,15)
        state.options.useResistances=false
        damage({...c,actor:target,action:source,roller},actor,6,type)
        assert.equal(actor.currentHP,29)
    }
})
check("fire impairs the flesh golem until its next end and only on actual damage",async()=>{
    const c=power(await monster("Flesh Golem"),null,{x:3})
    const {sim,state,actor,target,roundStats}=c
    const scorch=n=>sim.applyDamage(state,target,actor,{name:"fire",damageType:"fire"},n,roundStats,{roller:dice(.3)})
    scorch(0)
    assert.ok(!checkMode(c,actor,"str").disadvantage)
    scorch(1)
    assert.ok(checkMode(c,actor,"str").disadvantage)
    const mode={reasons:[]}
    const action=actor.actions.find(a=>a.name==="Slam")
    srdEvent({...c,action},"attackMode",{target,action,mode})
    assert.ok(mode.disadvantage)
    event(c,actor,"start")
    assert.ok(checkMode(c,actor,"str").disadvantage)
    event(c,actor,"end")
    assert.ok(!checkMode(c,actor,"str").disadvantage)
})

const shield="guardian-shield"
async function guardians(distance=1,linked=true) {
    const t=fighter("wearer","party",[],{position:at(6),AC:13})
    const other=fighter("wearer2","party",[],{position:at(7,4),AC:13})
    const g=await monster("Shield Guardian")
    g.team="party"
    g.position=at(6+distance)
    if (linked) g.srd.guardianWearer="wearer-0"
    const enemy=fighter("enemy","enemy",[],{position:at(5)})
    const sim=new EncounterSimulator({combatants:[t,g,other,enemy],options:{seed:"guardian",useTacticalVariance:false}})
    const combatants=sim.expandCombatants()
    const [target,guard,friend,actor]=combatants
    const state=new SimulationState({combatants,options:sim.options})
    const roundStats=sim.createRoundStats(state)
    const swing=(victim=target,n=.5,bonus=2)=>sim.resolveAttackDamage(state,actor,victim,
        new CombatActionModel({name:"Club",type:"attack",attackBonus:bonus,range:15,
            damageType:"radiant",damageFormula:"10",tags:["weaponAttack","melee"]}),dice(n),roundStats)
    return {target,guard,friend,actor,sim,state,swing,roundStats}
}
check("guardian reaction prevents one hit on its designated wearer within five feet, not a miss or guaranteed hit",async()=>{
    const {guard,target,friend,swing}=await guardians()
    const ac=getArmorClass(target)
    const reaction=guard.actions.find(a=>a.srd?.key===shield)
    assert.equal(reaction?.actionSlot,"reaction")
    assert.ok(!swing(target,.1))
    assert.ok(swing(friend))
    assert.ok(swing(target,.99))
    assert.ok(guard.reactionAvailable)
    const hp=target.currentHP
    assert.ok(!swing())
    assert.ok(!guard.reactionAvailable)
    assert.equal(guard.actionUses[reaction.name],1)
    assert.equal(getArmorClass(target),ac)
    assert.equal(target.currentHP,hp)
    assert.ok(swing())
    assert.equal(target.currentHP,hp-5)
})
check("only an explicit binding shares the wearer's damage up to 60 feet, including odd damage and without recursion",async()=>{
    for (const [range,linked] of [[1,false],[2,true],[12,true],[13,true]]) {
        const {guard,target,friend,actor,sim,state,roundStats}=await guardians(range,linked)
        const hp=guard.currentHP
        const bound=linked && range<=12
        sim.applyDamage(state,actor,target,{type:"damage",damageType:"radiant",name:"flash"},11,roundStats,{roller:dice(.55)})
        assert.equal(guard.currentHP,hp-(bound?6:0))
        assert.equal(target.currentHP,target.maxHP-(bound?5:11))
        assert.equal(friend.currentHP,friend.maxHP)
        assert.equal(actor.damageDealt,11)
        assert.ok(guard.reactionAvailable)
    }
})
check("a stunned guardian still shares damage but cannot spend a reaction, and a departed guardian does neither",async()=>{
    const c=await guardians()
    const {guard,target,swing}=c
    applyCondition({...c,action:{id:"stun",name:"stun"}},guard,"stunned")
    assert.ok(swing())
    assert.equal(target.currentHP,target.maxHP-5)
    guard.srdBanished=true
    assert.ok(swing())
    assert.equal(target.currentHP,target.maxHP-15)
})

check("a wounded clay or flesh golem can go berserk and use both attacks on its nearest visible creature",async()=>{
    for (const name of [clay,"Flesh Golem"]) {
        const friend=ally(1,3,2)
        const c=power(await monster(name),null,{x:10,extra:[friend]})
        const {sim,state,actor,target,roundStats}=c
        actor.currentHP=60
        sim.runTurn(state,actor,dice(.85),roundStats)
        assert.ok(actor.srdBerserk)
        assert.ok(friend.currentHP<friend.maxHP-24)
        assert.equal(target.currentHP,target.maxHP)
        assert.equal(actor.actionUses.Multiattack,1)
        damage({...c,actor:target,action:{name:"bolt",tags:["spell"]},roller:dice(.5)},actor,1000,actor.srd.monster.absorb)
        assert.equal(actor.currentHP,actor.maxHP)
        assert.ok(!actor.srdBerserk)
    }
})
check("the activated clay and stone golem traits do not inherit the costs of other moves",async()=>{
    const c=await arena(clay,quick,{x:3})
    const {actor,sim,state,target,roundStats}=c
    target.saveBonuses.con=40
    sim.runTurn(state,actor,dice(.61),roundStats)
    assert.equal(actor.actionUses.Haste,1)
    assert.equal(actor.actionUses.Slam,1)
    c.next()
    sim.runTurn(state,actor,dice(.52),roundStats)
    assert.equal(actor.actionUses.Slam,2)
    assert.equal(actor.actionUses.Multiattack,1)
    assert.ok(!actor.actions.some(a=>a.id.endsWith(":haste")))
    assert.equal(actor.actionUses.Haste,1)
    for (const [name,key,item] of [[stone,slow,"stone-golem-slow"],[clay,quick,"haste"],["Priest",divine,divine],["Knight",lead,lead]]) {
        for(const mode of ["other","disabled","2024"]) {
            const doc=await rawMonster(name)
            const entry=doc.items.find(t=>t.system.identifier===item)
            if (mode==="other") doc._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.other"
            if (mode==="disabled") Object.values(entry.system.activities)[0].disabled=true
            if (mode==="2024") entry.system.source.rules="2024"
            const adapted=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
            assert.ok(!adapted.actions.some(a=>a.srd?.key===key && a.executable && !a.disabled),name+" "+mode)
        }
    }
})
check("an immutable golem is never a candidate for changing its form",async()=>{
    for(const name of [stone,clay,"Flesh Golem","Iron Golem"]) {
        const c=power(await monster(name),null,{x:4})
        const {actor,target,state,sim}=c
        assert.ok(actor.srd.monster.immutableForm)
        const mage=fighter("mage","enemy",["polymorph","enlarge-reduce"])
        Object.assign(target,{srd:mage.srd,actions:mage.actions,spellSlots:mage.spellSlots})
        for(const a of target.actions.filter(a=>["polymorph","enlarge-reduce"].includes(a.srd?.key))) {
            assert.ok(!sim.canTarget(state,target,actor,a),name+" "+a.srd.key)
        }
    }
})

check("barkskin's minimum is applied after the guardian's +2, and an ineffective reaction is saved",async()=>{
    const c=await guardians()
    const {guard,target,swing}=c
    const action={id:"bark",name:"bark",srd:{key:"barkskin"}}
    attach({...c,action},target,{remaining:10})
    assert.equal(getArmorClass(target),16)
    assert.ok(swing(target,.5,5))
    assert.ok(guard.reactionAvailable)
    target.AC=15
    assert.ok(!swing(target,.5,5))
    assert.ok(!guard.reactionAvailable)
})
check("the guardian bond and Warding Bond can each transfer the last point only once in either order",async()=>{
    for (const first of ["wearer","guard"]) {
        const c=await guardians()
        const {target,guard,actor,state,sim,roundStats}=c
        const action={id:"ward",name:"ward",srd:{key:"warding-bond"}}
        attach({...c,actor:target,action},guard,{remaining:10})
        state.options.useResistances=false
        let hits=0
        const hit=sim.applyDamage.bind(sim)
        sim.applyDamage=(...args)=>{
            assert.ok(++hits<=3,"recursive damage")
            return hit(...args)
        }
        const hp=guard.currentHP
        sim.applyDamage(state,actor,first==="wearer"?target:guard,{name:"pulse",damageType:"force"},1,roundStats,{roller:dice(.5)})
        assert.equal(hits,3)
        assert.equal(hp-guard.currentHP,first==="wearer"?1:2)
        assert.equal(target.maxHP-target.currentHP,first==="wearer"?1:0)
    }
})

check("a stroke of luck is a guaranteed hit even if the original natural one plus modifiers met AC",async()=>{
    const {actor,target,guard,swing}=await guardians()
    actor.srd.features["stroke-of-luck"]=true
    actor.srd.poolKeys["stroke-of-luck"]="lucky"
    actor.pools.lucky=1
    assert.ok(swing(target,0,12))
    assert.ok(guard.reactionAvailable)
    assert.equal(actor.pools.lucky,0)
    assert.equal(target.currentHP,target.maxHP-5)
})
check("a vampire only drains necrotic damage that remains on the bitten wearer",async()=>{
    const {sim,state,actor,target,guard,roundStats}=await guardians()
    const bite={name:"bite",type:"attack",srd:{drain:"bite"}}
    actor.currentHP=12
    const hp=guard.currentHP
    const max=target.maxHP
    const parts=[{type:"piercing",amount:8,adjusted:8,magical:true},{type:"necrotic",amount:6,adjusted:6}]
    sim.applyDamage(state,actor,target,bite,14,roundStats,{adjusted:true,roller:dice(.6),parts})
    assert.equal(target.currentHP,max-7)
    assert.equal(guard.currentHP,hp-7)
    assert.equal(actor.currentHP,15)
    assert.equal(target.maxHP,max-3)
    assert.deepEqual(parts.map(p=>p.adjusted),[8,6])
})
