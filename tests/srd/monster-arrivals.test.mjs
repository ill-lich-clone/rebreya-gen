import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {CombatActionModel,EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {attach,damage,effect} from "../../scripts/srd/core.mjs"

const check=(name,fn)=>test(name,{skip:!existsSync(packDirectory)},fn)
const split="ooze-split",pudding="Black Pudding",jelly="Ochre Jelly"
const at=(x,y=2)=>({x,y,levelId:"base",elevation:0})

async function ooze(name=jelly,options={}) {
    const c=power(await monster(name),split,{x:7,...options})
    const {sim,state,actor,target,action,roundStats}=c
    assert.ok(action && action.actionSlot==="reaction",name+" missing Split")
    c.hit=(type="slashing",n=5,t=actor)=>sim.applyDamage(state,target,t,{type:"attack",name:"hit",damageType:type},
        n,roundStats,{roller:dice(.55)})
    return c
}

check("both oozes split through damage immunity, only once per reaction, through Medium to Small",async()=>{
    for(const name of [pudding,jelly]) {
        const {actor,action,state,hit}=await ooze(name)
        actor.currentHP=43
        actor.initiative=11
        const ids=new Set(state.combatants.map(c=>c.id))
        hit()
        const child=state.combatants.at(-1)
        assert.equal(state.combatants.length,3)
        assert.ok(!ids.has(child.id))
        assert.equal(actor.actionUses[action.name],1)
        assert.equal(actor.currentHP,21)
        assert.equal(actor.maxHP,21)
        assert.equal(actor.srd.sizeRank,2)
        assert.equal(child.srd.sizeRank,2)
        assert.equal(child.currentHP,21)
        assert.equal(child.initialHP,21)
        assert.equal(child.maxHP,21)
        assert.equal(child.team,actor.team)
        assert.equal(child.summonedById,actor.id)
        assert.equal(child.summonSource,split)
        assert.equal(child.initiative,actor.initiative)
        assert.equal(child.firstTurnRound,state.round+1)
        assert.ok(!actor.reactionAvailable && !child.reactionAvailable)
        assert.ok(child.actions.some(a=>a.type==="attack"))
        assert.ok(child.actions[0]!==actor.actions[0])
        assert.ok(state.world.canPlace(child,child.position,state.combatants))
        hit("lightning")
        hit("lightning",5,child)
        assert.equal(state.combatants.length,3)
        state.round++
        actor.reactionAvailable=child.reactionAvailable=true
        hit("lightning")
        hit("lightning",5,child)
        assert.equal(state.combatants.length,5)
        for(const part of state.combatants.filter(t=>t.team===actor.team)) {
            assert.equal(part.srd.sizeRank,1)
            assert.equal(part.currentHP,10)
            part.reactionAvailable=true
            hit("lightning",5,part)
            assert.ok(part.reactionAvailable && state.world.canPlace(part,part.position,state.combatants))
        }
        assert.equal(new Set(state.combatants.map(c=>c.id)).size,5)
        assert.equal(state.combatants.length,5)
    }
})
check("an actual slash and lightning spell trigger Split, including on a zero after mitigation",async()=>{
    for(const spell of [false,true]) {
        const c=await ooze()
        const {actor,target,state,sim,roundStats}=c
        target.position.x=3
        if (spell) damage({...c,actor:target,action:{name:"bolt",type:"save",tags:["spell"]},roller:dice(.6)},actor,24,"lightning")
        else {
            const slash=new CombatActionModel({name:"slash",type:"attack",attackBonus:30,tags:["melee"],
                damageFormula:"7",damageType:"slashing"})
            sim.resolveAttackDamage(state,target,actor,slash,dice(.6),roundStats)
        }
        assert.equal(actor.damageTaken,0)
        assert.equal(state.combatants.length,3)
    }
})
check("a failed placement, low hit points, incapacitation, zero or the wrong damage never spend the reaction",async()=>{
    for(const key of ["blocked","low","stunned","none","fire","noImmunity"]) {
        const {state,actor,hit}=await ooze()
        if (key==="blocked") {
            actor.size={width:1,height:1}
            actor.srd.sizeRank=2
            for(let x=0;x<3;x++) for(let y=1;y<=3;y++) if(x!==1 || y!==2)
                state.combatants.push(fighter("cell-"+x+"-"+y,"party",[],{position:at(x,y)}))
        }
        if(key==="stunned") actor.conditions.push({id:"stunned"})
        if(key==="low") actor.currentHP=9
        if(key==="noImmunity") {actor.currentHP=13;state.options.useResistances=false}
        const size=state.combatants.length
        hit(key==="fire"?"fire":"lightning",key==="none"?0:4)
        assert.equal(state.combatants.length,size,key)
        assert.ok(actor.reactionAvailable,key)
        if(key==="noImmunity") assert.equal(actor.currentHP,9)
    }
})
check("a changed activity, a disabled reaction and an unrelated actor cannot acquire Split",async()=>{
    for(const mode of ["activity","disabled","origin"]) {
        const doc=structuredClone(await rawMonster(jelly))
        const card=doc.items.find(a=>a.system.identifier==="split")
        if(mode==="origin") {
            doc._id=doc.id="other"
            doc._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.other"
        } else for (const activity of Object.values(card.system.activities)) {
            if(mode==="activity") activity.activation.type="action"
            else activity.disabled=true
        }
        const actor=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
        assert.ok(!actor.actions.some(a=>a.srd?.key===split && a.executable && !a.disabled))
    }
})

check("splitting uses Aid once and both halves keep the same maximum after refresh",async()=>{
    const c=await ooze()
    const {actor,sim,state,hit}=c
    const priest=fighter("priest",actor.team,["aid"])
    const action=priest.actions.find(a=>a.srd?.key==="aid")
    const max=actor.maxHP
    const boost=attach({actor:priest,state,action,slot:2},actor,{hp:5,remaining:4800})
    sim.refreshMaximumHP(actor)
    actor.currentHP=actor.maxHP
    hit()
    for(const part of [actor,state.combatants.at(-1)]) {
        sim.refreshMaximumHP(part)
        assert.equal(part.maxHP,Math.floor((max+5)/2))
        assert.equal(part.currentHP,part.maxHP)
        assert.ok(!effect(part,"aid"))
    }
    assert.ok(!state.srdEffects.has(boost))
})

check("maximum hit point reduction is not reapplied to an already smaller half",async()=>{
    const c=await ooze()
    const {actor,sim,state,hit,target}=c
    const before=actor.maxHP
    const drain=attach({...c,actor:target},actor,{key:"life-drain",hpLoss:5,remaining:10})
    sim.refreshMaximumHP(actor)
    hit()
    for (const part of [actor,state.combatants.at(-1)]) {
        sim.refreshMaximumHP(part)
        assert.equal(part.maxHP,Math.floor((before-5)/2))
        assert.equal(part.currentHP,part.maxHP)
    }
    assert.ok(!state.srdEffects.has(drain))
})

async function splitRun(team="enemy",aid=false) {
    const ooze=await monster(jelly)
    Object.assign(ooze,{id:"parent",baseId:"parent",team,position:at(3)})
    const sword=new CombatActionModel({id:"blade",name:"slash",type:"attack",attackBonus:50,
        damageFormula:"5",damageType:"slashing",tags:["melee","weaponAttack"]})
    const hero=fighter("attacker",team==="enemy"?"party":"enemy",[],{position:at(2),AC:35,maxHP:500,actions:[sword]})
    if(aid) { hero.speed=0; hero.movement.walk=0 }
    const priest=fighter("priest",team,["aid"],{position:at(9),initiativeBonus:100,AC:70,maxHP:900})
    const sim=new EncounterSimulator({combatants:aid?[priest,ooze,hero]:[ooze,hero],options:{maxRounds:5,useInitiative:false,seed:"split"}})
    const result=sim.runOnce(0)
    return {sim,result,expected:expectedParticipants(sim)}
}
check("repeated splits survive a worker roundtrip on either side without changing the initial roster",async()=>{
    for (const team of ["party","enemy"]) {
        const {sim,result,expected}=await splitRun(team)
        const children=team==="party"?result.summons:result.enemies.filter(t=>t.summonSource)
        assert.ok(children?.length>=2 && children.length<=3)
        assert.deepEqual(result,sim.runOnce(0))
        assert.ok(validResult(result,5,expected))
        assert.equal(sim.combatants.length,2)
        for(const field of ["summonProfile","summonedById","initialHP","summonSlot","summonSize","summonAction"]) {
            const copy=structuredClone(result)
            const child=team==="party"?copy.summons[0]:copy.enemies.find(t=>t.summonSource)
            child[field]=typeof child[field]==="number"?child[field]+1:"forged"
            assert.ok(!validResult(copy,5,expected),field)
        }
        const bad=structuredClone(result)
        ;(team==="party"?bad.summons:bad.enemies).pop()
        assert.ok(!validResult(bad,5,expected))
    }
})

const night="children-of-the-night",raise="create-specter"
async function caller(options={},scene={}) {
    const c=power(await monster("Vampire"),night,{x:11,flags:{"rebreya-gen":options},...scene})
    assert.ok(c.action)
    c.state.summonRng=()=>0
    c.start=()=>{c.next();srdEvent({...c,roller:dice(.1)},"start")}
    return c
}

check("vampires require a known night, charge a daily call once and wait for actual reinforcements",async()=>{
    for (const f of [{},{outdoors:true},{night:false},{night:true,sunlight:true}]) {
        const c=await caller(f)
        assert.ok(!c.use())
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
    for (const [outdoors,random,profile,count,delay] of [
        [false,0,"swarm-of-bats",2,1],[false,.999,"swarm-of-rats",8,4],[true,.999,"wolf",18,4]
    ]) {
        const c=await caller({night:true,outdoors})
        const {actor,state,action}=c
        assert.ok(state.scene.night)
        state.summonRng=()=>random
        assert.ok(c.score()>0)
        assert.ok(c.use())
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.actionUses[action.name],1)
        assert.equal(actor.resourcesUsed,1)
        assert.equal(state.combatants.length,2)
        for(let i=1;i<delay;i++) {
            c.start()
            assert.equal(state.combatants.length,2)
        }
        c.start()
        assert.equal(state.combatants.length,2+count,profile)
        assert.ok(!c.available())
        const pack=state.combatants.slice(2)
        assert.ok(pack.every(t=>t.summonProfile===profile && t.team===actor.team && t.srdCommand.ordered))
        assert.ok(pack.every(t=>state.world.canPlace(t,t.position,state.combatants)))
        assert.ok(pack.every(t=>t.actions.some(a=>a.type==="attack" && a.executable)))
        assert.equal(new Set(pack.map(t=>t.initiative)).size,1)
        assert.equal(new Set(pack.map(t=>t.id)).size,count)
        assert.equal(actor.srdSummonLedger.length,1)
        assert.ok(!c.use())
        c.start()
        assert.equal(state.combatants.length,2+count)
    }
})
check("a vampire can dismiss the beasts with a bonus and never calls after death",async()=>{
    for(const when of ["pending","alive","dismiss","expire","blocked"]) {
        const c=await caller({night:true})
        const {actor,state,sim,target,roundStats}=c
        assert.ok(c.use())
        if (when==="blocked") state.world.placement=()=>()=>false
        state.options.useDeathSaves=true
        if(when!=="pending") c.start()
        const pack=state.combatants.slice(2)
        if (when==="dismiss") {
            const end=actor.actions.find(a=>a.srd?.key==="dismiss-night")
            assert.ok(end && end.actionSlot==="bonus")
            assert.ok(sim.resolveTurnAction(state,actor,end,dice(.5),roundStats))
            assert.ok(actor.bonusSpent && actor.actionSlotsRemaining===1)
        } else if(when==="expire") {
            for (let i=0;i<600;i++) c.start()
        } else {
            sim.applyDamage(state,target,actor,{name:"sun",damageType:"radiant"},500,roundStats,{roller:dice(.5)})
            assert.ok(actor.dead)
            c.start()
        }
        if (when==="pending" || when==="blocked") assert.equal(state.combatants.length,2,when)
        else assert.ok(pack.length===2 && pack.every(t=>t.dead && !t.engaged),when)
        assert.ok(!actor.actions.some(a=>a.srd?.key==="dismiss-night"))
    }
})
check("a wraith may raise only a recent violent humanoid death once, from ten feet, below its cap",async()=>{
    const extra=fighter("witness","enemy",[],{start:true,position:at(8)})
    const c=power(await monster("Wraith"),raise,{x:4,extra:[extra]})
    const {state,actor,action,target,sim,roundStats}=c
    assert.ok(action && action.range===10)
    target.srd.kind="humanoid"
    assert.ok(!c.use())
    sim.applyDamage(state,actor,target,{name:"blow",damageType:"force"},500,roundStats,{roller:dice(.5)})
    assert.ok(target.dead)
    assert.ok(!c.use())
    target.position.x=3
    target.srd.kind="beast"
    assert.ok(!c.use())
    target.srd.kind="humanoid"
    state.round+=11
    assert.ok(!c.use())
    state.round--
    target.disintegrated=true
    assert.ok(!c.use())
    target.disintegrated=false
    assert.ok(c.use())
    const specter=state.combatants.at(-1)
    assert.equal(specter.summonProfile,"specter")
    assert.equal(specter.currentHP,22)
    assert.equal(specter.team,actor.team)
    assert.deepEqual(specter.position,target.position)
    assert.ok(specter.srdCommand.ordered)
    c.next()
    assert.ok(!c.use())
    for(let i=1;i<=7;i++) {
        const another=fighter("body"+i,"enemy",[],{position:at(3),start:true})
        another.srd.kind="humanoid"
        another.engaged=true
        state.combatants.push(another)
        sim.applyDamage(state,actor,another,{name:"blow",damageType:"force"},500,roundStats,{roller:dice(.5)})
        assert.equal(!!c.use(),i<7)
        c.next()
    }
    assert.equal(actor.actionUses[action.name],7)
    assert.equal(state.combatants.filter(t=>t.summonSource===raise).length,7)
    sim.applyDamage(state,extra,actor,{name:"hit",damageType:"force"},500,roundStats,{roller:dice(.5)})
    assert.ok(!specter.dead && specter.engaged)
})
check("an old body manually marked dead or behind a wall cannot yield a specter",async()=>{
    for (const obstruction of [true,false]) {
        const wall={id:"wall",c:[250,0,250,1500],move:20,sight:20,light:20,sound:20}
        const c=power(await monster("Wraith"),raise,{x:3,walls:obstruction?[wall]:[]})
        const {target,state}=c
        target.srd.kind="humanoid"
        if (obstruction) c.sim.applyDamage(state,c.actor,target,attack(),500,c.roundStats,{roller:dice(.5)})
        else Object.assign(target,{dead:true,currentHP:0,deathRound:state.round})
        assert.ok(!c.use())
        assert.equal(state.combatants.length,2)
    }
})

async function arrivalRun(key,seed="visitors") {
    const witness=fighter("witness","enemy",[],{start:true,position:at(14),AC:35,maxHP:500,actions:[attack(5)]})
    const c=key===night ? await caller({night:true,outdoors:true}) :
        power(await monster("Wraith"),raise,{x:2,extra:[witness]})
    const {actor,action,target,state}=c
    actor.initiativeBonus=20
    actor.start=true
    if (key===night) {
        actor.actions=[action]
        target.maxHP=target.currentHP=target.baseMaxHP=500
        target.AC=40
    } else {
        target.currentHP=target.maxHP=target.baseMaxHP=1
        target.AC=2
        target.srd.kind="humanoid"
    }
    const sim=new EncounterSimulator({combatants:state.combatants,scene:state.scene,
        options:{maxRounds:7,seed,useInitiative:false,useTacticalVariance:false}})
    const play=sim.runOnce(0)
    return {sim,play,expected:expectedParticipants(sim)}
}
for (const key of [night,raise]) check("a reproducible real group validates arrival, profile and price for "+key,async()=>{
    const {sim,play,expected}=await arrivalRun(key)
    assert.ok(play.summons?.length,key+" didn't arrive")
    assert.ok(play.summons.every(s=>s.summonSource===key))
    assert.ok(play.summons.some(s=>s.turns>0))
    assert.ok(validResult(play,7,expected))
    assert.deepEqual(sim.runOnce(0),play)
    for(const mutate of [
        r=>r.summons[0].initialHP++,
        r=>r.summons[0].summonProfile="wolf-wrong",
        r=>r.summons[0].summonSlot++,
        r=>r.party[0].summonLedger[0].count++,
        r=>r.party[0].actionUses={},
        r=>key===night?r.party[0].resourceUses={}:r.enemies.find(t=>t.spiritTakenBy).spiritTakenBy="other",
        r=>key===night?r.party[0].summonLedger[0].called=0:r.party[0].summonLedger[0].corpse="missing"
    ]){
        const bad=structuredClone(play)
        mutate(bad)
        assert.ok(!validResult(bad,7,expected),String(mutate))
    }
})

check("the separate reinforcements match installed SRD data without entering normal summoning options",async()=>{
    const {readPacks}=await import("../heroes/srd-fixture.mjs")
    const {compileArrivals}=await import("../../tools/compile-summons.mjs")
    const {readFileSync}=await import("node:fs")
    const {summonIndex,arrivalProfile,profileFor}=await import("../../scripts/srd/summon-catalog.mjs")
    assert.equal(summonIndex.length,117)
    for (const key of ["swarm-of-bats","swarm-of-rats","specter"]) {
        assert.ok(arrivalProfile(key))
        assert.ok(!profileFor(key))
    }
    assert.equal(compileArrivals((await readPacks(["monsters"])).monsters),
        readFileSync(new URL("../../scripts/srd/arrival-data.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n"))
})

check("the worker accepts a paid Aid before Split and rejects an invented increase",async()=>{
    const {result,expected}=await splitRun("enemy",true)
    const parent=result.enemies.find(t=>t.summonLedger)
    assert.ok(parent,JSON.stringify(result.enemies.map(t=>[t.id,t.actionUses,t.resourceUses])))
    const record=parent.summonLedger[0]
    assert.ok(record.splitHP>45,JSON.stringify(result.enemies.map(t=>[t.actionUses,t.resourceUses,t.summonLedger])))
    assert.ok(validResult(structuredClone(result),5,expected))
    record.splitAid.caster="attacker"
    assert.ok(!validResult(result,5,expected))
})
