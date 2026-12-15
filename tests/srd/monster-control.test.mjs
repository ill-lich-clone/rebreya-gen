import {withMediumPacks} from "../../tools/combat-medium.mjs"
import {buildHero} from "../../scripts/heroes/hero-factory.mjs"
import {saveMultiplier} from "../../scripts/srd/save-choice.mjs"
import {srdTargets,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {rawMonster,monster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {has,effect,detach,originalTeam,canReact} from "../../scripts/srd/core.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"

const opt={skip:!existsSync(packDirectory)}
const vamp="vampire-charm",fiend="fiend-charm",slave="aboleth-enslave"
const names={[vamp]:"Vampire",[fiend]:"Succubus/Incubus",[slave]:"Aboleth","ghost-possession":"Ghost"}
async function setup(key,extra=[]) {
    const c=power(await monster(names[key]),key,{x:3,extra})
    const {target,actor,action}=c
    assert.ok(action,key+" missing")
    target.srd.kind="humanoid"
    target.saveBonuses.wis=target.saveBonuses.cha=-30
    target.reactionAvailable=true
    target.actions=[attack(5)]
    c.hurt=(by=actor,value=1)=>c.sim.applyDamage(c.state,by,target,attack(),value,c.roundStats,{roller:dice(.6)})
    c.phase=(kind,t=actor)=>srdEvent({...c,actor:t,roller:dice(.4)},kind)
    return c
}

test("SRD parent and embedded activity, not name, determine the save and price",opt,async()=>{
    for(const [key,dc] of [[vamp,17],[fiend,15],[slave,14]]){
        const c=await setup(key)
        assert.equal(c.action.range,30)
        assert.equal(c.action.saveDC,dc)
        assert.equal(c.action.saveAbility,"wis")
        const doc=await rawMonster(names[key])
        const item=doc.items.find(i=>i.id===c.action.sourceId)
        const a=Object.values(item.system.activities)[0]
        const mapped=()=>FoundryActorAdapter.fromActor(doc,{team:"enemy"}).actions.find(a=>a.srd?.key===key)
        item.name="переименовано"
        a.range.value="15"
        assert.equal(mapped().range,15)
        a.disabled=true
        assert.ok(!mapped())
        delete a.disabled
        doc.system.source.rules="2024"
        assert.ok(!mapped())
        doc.system.source.rules="2014"
        const saved=item._stats
        item._stats={compendiumSource:"Compendium.dnd5e.monsters.Actor.0000000000000000.Item."+item.id}
        assert.ok(!mapped())
        item._stats=saved
        doc._stats={compendiumSource:"Compendium.dnd5e.monsters.Actor.0000000000000000"}
        assert.ok(!mapped())
    }
})

test("vampire requires mutual sight, has no command, and offers a fresh save after hostile actions",opt,async()=>{
    const c=await setup(vamp)
    const {actor,action,target,state,sim}=c
    target.srd.kind="beast"
    assert.equal(c.score(),0)
    target.srd.kind="humanoid"
    target.conditions.push({id:"blinded"})
    assert.ok(!c.use())
    target.conditions=[]
    target.conditionImmunities.push("charmed")
    assert.ok(!c.use())
    target.conditionImmunities=[]
    assert.ok(c.score()>0 && c.use())
    assert.ok(has(target,"charmed"))
    assert.equal(effect(target,vamp).remaining,14400)
    assert.equal(target.team,"enemy")
    assert.ok(!target.srdOrder && !sim.canTarget(state,target,actor,attack(30)))
    c.hurt(target)
    assert.ok(has(target,"charmed"))
    target.saveBonuses.wis=30
    c.hurt()
    assert.ok(!has(target,"charmed"))
    c.next()
    target.saveBonuses.wis=-30
    assert.ok(c.use())
    const release=actor.actions.find(a=>a.srd?.key==="fey-charm-release")
    assert.ok(release)
    assert.ok(sim.resolveTurnAction(state,actor,release,dice(.5),c.roundStats))
    assert.ok(!has(target,"charmed") && actor.bonusSpent)
    assert.equal(actor.actionUses[action.name],2)
})

test("succubus needs only the caster's sight, commands a single humanoid and cannot reapply after release",opt,async()=>{
    const c=await setup(fiend)
    const {actor,target}=c
    target.srd.kind="beast"
    assert.ok(!c.use())
    target.srd.kind="humanoid"
    target.conditions.push({id:"blinded"})
    assert.ok(c.use())
    assert.equal(target.team,actor.team)
    assert.equal(originalTeam(target),"enemy")
    assert.ok(target.srdOrder && !target.srdOrder.precise && canReact(target))
    assert.ok(!actor.actions.some(a=>a.srd?.key==="precise-control"))
    target.saveBonuses.wis=30
    c.hurt(target)
    assert.equal(target.team,"enemy")
    assert.ok(!has(target,"charmed") && !target.srdOrder)
    c.next()
    assert.ok(!c.use())
    const saved=await setup(fiend)
    saved.target.saveBonuses.wis=30
    assert.ok(saved.use())
    saved.next()
    assert.ok(!saved.use())
})

test("aboleth pays once, suppresses reactions, frees after damage or loss of the controller",opt,async()=>{
    const c=await setup(slave)
    const {actor,action,target,state,sim}=c
    target.srd.kind="beast"
    assert.ok(c.use())
    assert.ok(has(target,"charmed") && !canReact(target))
    assert.equal(actor.resourcesUsed,1)
    assert.equal(originalTeam(target),"enemy")
    assert.equal(target.team,actor.team)
    assert.equal(sim.getWinner(state),null)
    target.saveBonuses.wis=30
    srdEvent(c,"hostile",{target,action})
    assert.ok(has(target,"charmed"))
    c.hurt()
    assert.ok(!has(target,"charmed") && canReact(target))
    assert.equal(target.team,"enemy")
    c.next()
    target.saveBonuses.wis=-30
    assert.ok(c.use())
    actor.dead=true
    c.phase("drop")
    assert.equal(target.team,"enemy")
    assert.ok(!target.srdOrder && !has(target,"charmed"))
    assert.equal(actor.resourcesUsed,2)
})

test("neither linked Bite nor Draining Kiss nor Psychic Drain attacks an ordinary enemy",opt,async()=>{
    for (const [key,id] of [[vamp,"uqHuj7Pjf2sjny21"],[vamp,"pW4iNTQphTJ3litv"],[fiend,"eb0O9cQ8N6lovLyI"],[slave,"SCTJPlV2KrhVflgI"]]){
        const c=await setup(key)
        const {actor,target,sim,state}=c
        actor.position.x=2
        const action=actor.actions.find(a=>a.sourceId===id && a.executable)
        assert.ok(action)
        assert.ok(!sim.canActionAffectAnyTarget(state,actor,action),key)
        if(key===vamp){
            target.conditions.push({id:"grappled",sourceCombatantId:"other"})
            assert.ok(!sim.canActionAffectAnyTarget(state,actor,action))
            target.conditions[0].sourceCombatantId=actor.id
            assert.ok(sim.canActionAffectAnyTarget(state,actor,action))
            target.conditions=[]
        }
        assert.ok(c.use())
        assert.ok(sim.canActionAffectAnyTarget(state,actor,action),key)
        assert.deepEqual(sim.chooseTargets(state,actor,action).map(t=>t.id),[target.id])
    }
})

test("vampire heals and drains only necrotic damage after resistance, never piercing",opt,async()=>{
    const c=await setup(vamp)
    const {actor,target,sim,state,roundStats}=c
    actor.position.x=2
    actor.currentHP-=50
    const bite=actor.actions.find(a=>a.sourceId==="uqHuj7Pjf2sjny21" && a.executable)
    const hp=actor.currentHP,cap=target.maxHP
    assert.ok(c.use())
    target.resistances=["necrotic"]
    c.next()
    assert.ok(sim.resolveTurnAction(state,actor,bite,dice(.7),roundStats))
    assert.equal(actor.currentHP-hp,7)
    assert.equal(cap-target.maxHP,7)
    assert.ok(cap-target.currentHP>7)
})

test("aboleth can spend a legendary action on its last subject, release on save and repeat next round",opt,async()=>{
    const c=await setup(slave)
    const {actor,target,sim,state,roundStats}=c
    actor.currentHP-=40
    assert.ok(c.use())
    target.saveBonuses.wis=30
    const before=target.currentHP,hp=actor.currentHP
    actor.legendaryActionsRemaining=3
    sim.resolveLegendaryActions(state,target,dice(.5),roundStats)
    assert.ok(target.currentHP<before)
    assert.equal(actor.currentHP-hp,before-target.currentHP)
    assert.equal(actor.legendaryActionsRemaining,1)
    assert.equal(target.team,"enemy")
    const drain=actor.actions.find(a=>a.sourceId==="SCTJPlV2KrhVflgI" && a.executable)
    actor.legendaryActionsRemaining=3
    assert.ok(sim.isActionAvailable(drain,state.options,actor))
})

test("the succubus can approach and kiss its last victim and reduce its maximum",opt,async()=>{
    const c=await setup(fiend)
    const {actor,target,sim,state,roundStats}=c
    actor.position.x=2
    target.saveBonuses.con=-30
    const cap=target.maxHP
    assert.ok(c.use())
    c.next()
    const chosen=sim.chooseAction(state,actor)
    assert.equal(chosen?.sourceId,"eb0O9cQ8N6lovLyI")
    assert.ok(sim.resolveTurnAction(state,actor,chosen,dice(.4),roundStats))
    assert.ok(target.maxHP<cap)
    assert.equal(target.currentHP,target.maxHP)
})

test("a missed attack does not free or immunize an unharmed subject of a succubus",opt,async()=>{
    const c=await setup(fiend)
    assert.ok(c.use())
    c.target.saveBonuses.wis=30
    srdEvent({...c,roller:dice(.75)},"miss",{target:c.target,action:attack()})
    assert.ok(has(c.target,"charmed"))
    assert.equal(c.target.team,c.actor.team)
    c.hurt()
    assert.ok(!has(c.target,"charmed"))
})

test("a short planar absence breaks vampire charm and enslavement immediately, unlike ordinary isolation",opt,async()=>{
    const {isolate}=await import("../../scripts/srd/core.mjs")
    for (const key of [vamp,slave])for(const who of ["actor","target"]) {
        const c=await setup(key)
        assert.ok(c.use())
        c.target.srdIsolated=true
        c.phase("start")
        assert.ok(has(c.target,"charmed"))
        delete c.target.srdIsolated
        isolate({target:c[who],key:"banishment"},c)
        assert.ok(!has(c.target,"charmed"))
        assert.equal(c.target.team,"enemy")
    }
})

test("a vampire cannot bite a suppressed charm and exhausting the maximum kills only once",opt,async()=>{
    const c=await setup(vamp)
    const {actor,target,sim,state,roundStats}=c
    actor.position.x=2
    assert.ok(c.use())
    const bite=actor.actions.find(a=>a.srd?.drain==="bite" && a.actionSlot==="action")
    target.conditions.find(t=>t.id==="charmed").calmId="calm"
    assert.ok(!sim.canActionAffectAnyTarget(state,actor,bite))
    delete target.conditions.find(t=>t.id==="charmed").calmId
    target.maxHP=target.baseMaxHP=target.currentHP=5
    c.next()
    assert.ok(sim.resolveTurnAction(state,actor,bite,dice(.7),roundStats))
    assert.ok(target.dead && !has(target,"charmed"))
    assert.equal(actor.kills,1)
})

test("the last enthralled enemy does not leave a succubus dodging on the spot",opt,async()=>{
    const c=await setup(fiend)
    const {actor,target,sim,state,roundStats}=c
    target.position.x=6
    assert.ok(c.use())
    c.next()
    sim.runTurn(state,actor,dice(.5),roundStats)
    assert.ok(target.currentHP<target.maxHP || target.maxHP<target.baseMaxHP)
})

test("a harmful condition on a fiend's subject repeats the save through normal event handling",opt,async()=>{
    const c=await setup(fiend)
    assert.ok(c.use())
    c.target.saveBonuses.wis=30
    c.sim.applyCondition(c.state,c.actor,c.target,{id:"net",conditionPayload:{supported:true,id:"restrained"}})
    assert.ok(has(c.target,"restrained") && !has(c.target,"charmed"))
})

test("a fight without a scene cannot pay either Bite for a free target",opt,async()=>{
    const c=await setup(vamp)
    const {actor,target,sim,state}=c
    state.world=null
    actor.position.x=2
    for(const a of actor.actions.filter(a=>a.srd?.drain==="bite")) {
        assert.ok(!sim.canActionAffectAnyTarget(state,actor,a))
        assert.ok(!sim.resolveTurnAction(state,actor,a,dice(.6),c.roundStats))
    }
    assert.equal(actor.actionSlotsRemaining,1)
})

test("disabled drains stay unavailable, additional activities on their card retain their own behavior",opt,async()=>{
    for (const [name,id] of [["Succubus/Incubus","eb0O9cQ8N6lovLyI"],["Aboleth","SCTJPlV2KrhVflgI"]]) {
        const raw=await rawMonster(name)
        const source=raw.items.find(i=>i.id===id)
        const a=Object.values(source.system.activities)[0]
        const actual=()=>FoundryActorAdapter.fromActor(raw,{team:"enemy"}).actions.filter(t=>t.sourceId===id&&t.executable)
        a.disabled=true
        assert.equal(actual().length,0)
        a.disabled=false
        source.system.activities.other={...a,id:"other",_id:"other",name:"Independent"}
        const items=actual()
        assert.equal(items.length,2)
        assert.equal(items.filter(t=>t.srd?.drain).length,1)
    }
})

const ghost="ghost-possession"
async function haunt(extra=[]) {
    const c=await setup(ghost,extra)
    c.target.position.x=2
    return c
}
test("the Ghost card enforces one visible humanoid, recharge 6, wards and immunity just to this ghost",opt,async()=>{
    const c=await haunt()
    const {action,actor,target}=c
    assert.equal(action.saveAbility,"cha")
    assert.equal(action.saveDC,13)
    assert.equal(action.range,5)
    assert.equal(action.recharge,6)
    target.position.x=3
    assert.ok(!c.use())
    target.position.x=2
    target.srd.kind="fiend"
    assert.ok(!c.use())
    target.srd.kind="humanoid"
    target.hidden=true
    assert.ok(!c.use())
    target.hidden=false
    target.srdEffects=[{key:"protection-from-evil-and-good"}]
    assert.ok(!c.use())
    target.srdEffects=[]
    target.saveBonuses.cha=20
    assert.ok(c.use())
    assert.ok(!actor.srdIsolated && !effect(target,"possessed"))
    c.next()
    assert.ok(!c.available())
    action.rechargeCharged=true
    assert.ok(c.available())
    assert.ok(!c.use())
    actor.id="different"
    assert.ok(c.candidates().includes(target))
})
test("the body retains health and physical attributes, loses spells, class attacks and proficiency, then recovers",opt,async()=>{
    const c=await haunt()
    const {target,actor,state,sim}=c
    target.actions[0].attacks.push({...target.actions[0].attacks[0]})
    target.actions.push(attack(60))
    target.actions[1].tags.push("spell")
    target.srd.features["cunning-action"]=true
    target.concentration={id:"old"}
    const original={...target}
    assert.ok(c.use())
    const entry=effect(target,"possessed")
    assert.ok(entry && actor.srdIsolated)
    assert.equal(target.team,actor.team)
    assert.equal(originalTeam(target),"enemy")
    assert.equal(sim.getWinner(state),null)
    assert.equal(target.currentHP,original.currentHP)
    assert.equal(target.abilityMods.str,original.abilityMods.str)
    assert.equal(target.abilityMods.cha,actor.abilityMods.cha)
    assert.equal(target.saveBonuses.wis,actor.abilityMods.wis)
    assert.equal(target.proficiencyBonus,0)
    assert.ok(!target.srd.features["cunning-action"])
    assert.equal(target.actions.length,1)
    assert.equal(target.actions[0].attacks.length,1)
    assert.equal(target.actions[0].attacks[0].attackBonus,12-original.proficiencyBonus)
    assert.ok(!target.concentration && !canReact(target))
    assert.ok(target.conditionImmunities.includes("charmed") && target.conditionImmunities.includes("frightened"))
    assert.equal(sim.canTarget(state,target,actor,attack(5)),false)
    target.position={...target.position,x:7}
    c.hurt(actor,16)
    detach(c,entry)
    for(const key of ["team","srd","actions","abilityMods","saveBonuses","conditionImmunities","proficiencyBonus"])
        assert.equal(target[key],original[key],key)
    assert.equal(target.currentHP,original.currentHP-16)
    assert.ok(!actor.srdIsolated && sim.distance(state,actor,target)<=5)
    assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
    assert.ok(!c.candidates().includes(target))
})
test("only the ghost's initiative drives the body and the last host is released for a bonus action",opt,async()=>{
    const rival=fighter("rival","enemy",[],{position:{x:4,y:2,levelId:"base",elevation:0},start:true})
    const c=await haunt([rival])
    const {actor,target,state,sim,roundStats}=c
    rival.engaged=true
    rival.srd.kind="fiend"
    assert.ok(c.use())
    const full=rival.currentHP
    assert.equal(sim.runTurn(state,target,dice(.6),roundStats),false)
    assert.equal(rival.currentHP,full)
    c.next()
    sim.runTurn(state,actor,dice(.6),roundStats)
    assert.equal(rival.currentHP,full-5)
    assert.equal(target.actionUses.strike,1)
    assert.ok(actor.srdIsolated)
    rival.dead=true
    c.next()
    sim.runTurn(state,actor,dice(.6),roundStats)
    assert.ok(actor.bonusSpent && !actor.srdIsolated)
    assert.equal(target.team,"enemy")
    assert.ok(!effect(target,"possessed"))
    assert.ok(!c.candidates().includes(target))
})
test("possession ends on zero hit points even before party death rolls resolve",opt,async()=>{
    const c=await haunt()
    const {actor,target,sim,state}=c
    actor.team="enemy"
    target.team="party"
    state.options.useDeathSaves=true
    assert.ok(c.use())
    c.hurt(actor,target.currentHP)
    assert.ok(!target.dead && target.lifeState==="unstable")
    assert.equal(target.team,"party")
    assert.ok(!actor.srdIsolated)
    assert.equal(sim.distance(state,actor,target),5)
})
test("Turn Undead reaches the hidden ghost at its body's position and forces it to reappear",opt,async()=>{
    const key="channel-divinity-turn-undead"
    const priest=fighter("cleric","enemy",[key,"channel-divinity"],{position:{x:11,y:2,levelId:"base",elevation:0},start:true})
    const c=await haunt([priest])
    const {actor,target}=c
    priest.engaged=true
    priest.srd.kind="humanoid"
    assert.ok(c.use())
    actor.saveBonuses.wis=-30
    const turn={...c,actor:priest,action:priest.actions.find(a=>a.srd?.key===key),roller:dice(.1)}
    assert.ok(turn.action)
    assert.ok(!srdTargets(turn).includes(actor))
    target.position={...target.position,x:10}
    assert.ok(srdTargets(turn).includes(actor))
    assert.ok(resolveSrdAction(turn))
    assert.ok(!effect(target,"possessed") && !actor.srdIsolated)
    assert.ok(effect(actor,key))
})

for(const classId of ["paladin","rogue"]) test("an actual possessed "+classId+" loses class passives and retains its real resources",opt,async()=>{
    await withMediumPacks(async catalog=>{
        const profile=FoundryActorAdapter.fromActor(await buildHero(catalog,{level:8,classId}),{team:"enemy"})
        const rival=fighter("rival","enemy",[],{position:{x:4,y:2,levelId:"base",elevation:0},start:true})
        const c=await haunt([rival])
        const {actor,target,sim,state,roundStats}=c
        Object.assign(target,profile,{id:target.id,position:target.position,engaged:true})
        rival.engaged=true
        rival.srd.kind="construct"
        target.saveBonuses.cha=-30
        const before=structuredClone(target.spellSlots)
        const original={...target}
        const aura=()=>sim.rollPassiveSaveAuraBonus(state,target,"dex",dice(.5)).total
        if (classId==="paladin") assert.ok(aura()>0 && target.riders.some(r=>r.kind==="divine-smite"))
        else assert.equal(saveMultiplier(c,target,true,"dex"),0)
        assert.ok(c.use())
        assert.equal(target.team,actor.team)
        assert.equal(target.srd.grappleBonus??target.abilityMods.str,target.abilityMods.str)
        assert.equal(target.srd.escapeBonus??Math.max(target.abilityMods.str,target.abilityMods.dex),
            Math.max(target.abilityMods.str,target.abilityMods.dex))
        assert.equal(aura(),0)
        assert.equal(target.riders.length,0)
        assert.equal(saveMultiplier(c,target,true,"dex"),.5)
        assert.equal(saveMultiplier(c,target,false,"dex"),1)
        const weapon=target.actions.find(a=>a.tags.includes("melee"))
        assert.ok(weapon && !weapon.tags.includes("extraAttack"))
        assert.equal(weapon.damageFormula,weapon.attacks[0].damageFormula)
        sim.runTurn(state,actor,dice(.87),roundStats)
        assert.ok(rival.currentHP<rival.maxHP)
        assert.deepEqual(target.spellSlots,before)
        detach(c,effect(target,"possessed"))
        for (const k of ["srd","riders","passiveEffects","actions"]) assert.equal(target[k],original[k],k)
        if (classId==="paladin") assert.ok(aura()>0)
        else assert.equal(saveMultiplier(c,target,true,"dex"),0)
    })
})
