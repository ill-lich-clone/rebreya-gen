import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "./heroes/srd-fixture.mjs"
import {DiceRoller} from "../scripts/combat-simulator.mjs"
import {buildProgression} from "../tools/party-progression-scenes.mjs"
import {encounter,decide,position} from "./party-fixture.mjs"

let sheets
const installed=existsSync(packDirectory)
const check=installed ? test : test.skip
if(installed)test.before(async()=>{sheets=await buildProgression([5,12,20])})

function wounded({iq=10,level=12,keys=["healing-word","heal","sacred-flame"],opts={},edit=()=>{}}={}){
    // Actual profession, grant, pools and action models. Keep a single opponent
    // who cannot counter the cast. The full study also has two Archmages.
    const raw=structuredClone(sheets["level-"+level])
    const positions={fighter:[6,7],rogue:[5,4],cleric:[5,8],ranger:[4,9],wizard:[4,4],npc0:[15,7]}
    edit(raw,positions)
    const sim=encounter(raw,positions,{partyTacticalIntelligence:iq,...opts})
    const q=decide(sim,"cleric")
    q.npc0.actions=[]
    q.actor.actions=q.actor.actions.filter(a=>keys.includes(a.srd?.key))
    for(const k of keys)assert.ok(q.actor.actions.some(a=>a.srd?.key===k),"missing "+k)
    q.fighter.currentHP=5
    return q
}
function play(q){
    const {sim,state,actor}=q
    const paid=[],consume=sim.consumeAction
    sim.consumeAction=function(who,action,...rest){
        const tier=consume.call(this,who,action,...rest)
        if(who===actor)paid.push([action.srd?.key,action.actionSlot,tier||0])
        return tier
    }
    try{
        sim.playTurn(state,actor,new DiceRoller(()=>0.4),sim.createRoundStats(state))
    }finally{sim.consumeAction=consume}
    return paid
}
const main=q=>q.sim.chooseAction(q.state,q.actor,{slot:"action",planning:{}})?.srd?.key

check("an urgent legal Heal competes with Bless even when there is no damaging spell",()=>{
    const q=wounded({keys:["bless","heal"],opts:{effectActionScoreThreshold:0}})
    const before=JSON.stringify([q.actor.spellSlots,q.actor.resourceUses,q.actor.actionUses,q.fighter.currentHP])
    assert.equal(main(q),"heal")
    assert.equal(main(q),"heal")
    assert.equal(JSON.stringify([q.actor.spellSlots,q.actor.resourceUses,q.actor.actionUses,q.fighter.currentHP]),before)
    q.fighter.currentHP=q.fighter.maxHP-5
    assert.equal(main(q),"bless")
})

check("a cleric with a critically injured ally can retain a main spell before the bonus",()=>{
    for(const iq of [6,10]){
        const q=wounded({iq})
        assert.deepEqual(play(q),[["heal","action",6]],"IQ "+iq)
        assert.equal(q.fighter.currentHP,83)
        assert.equal(q.actor.spellSlots[1].value,4)
        assert.equal(q.actor.spellSlots[6].value,0)
        assert.equal(q.actor.healingDone,78)
    }
})

check("large recovery takes priority over conjuring a new Spiritual Weapon",()=>{
    const q=wounded({keys:["spiritual-weapon","heal","sacred-flame"]})
    assert.deepEqual(play(q),[["heal","action",6]])
    assert.equal(q.actor.spellSlots[2].value,3)
    assert.equal(q.fighter.currentHP,83)
})

check("a critical group can get Mass Heal, with no extra Healing Word slot spent",()=>{
    const q=wounded({level:20,keys:["healing-word","mass-heal","sacred-flame"]})
    q.rogue.currentHP=4
    assert.deepEqual(play(q),[["mass-heal","action",9]])
    assert.equal(q.fighter.currentHP,q.fighter.maxHP)
    assert.equal(q.rogue.currentHP,q.rogue.maxHP)
    assert.equal(q.actor.spellSlots[1].value,4)
})

check("the simple AI still opens with the bonus and can pair it with a cantrip",()=>{
    for(const iq of [0,1,5]){
        const q=wounded({iq})
        assert.deepEqual(play(q),[["healing-word","bonus",1],["sacred-flame","action",0]])
        assert.equal(q.actor.spellSlots[6].value,1)
    }
})

check("respect rescue of a visible fallen ally before a living one",()=>{
    const q=wounded()
    q.rogue.currentHP=0
    q.rogue.lifeState="unstable"
    q.state.options.useDeathSaves=true
    assert.deepEqual(play(q)[0],["healing-word","bonus",1])
    assert.ok(q.rogue.currentHP>0)
    assert.equal(q.actor.spellSlots[6].value,1)
})

check("keep a legal bonus when the big heal is absent, unavailable, or not urgent",()=>{
    for(const cause of ["missing","disabled","empty","light","above-quarter","short","hidden","far","undead"]){
        const q=wounded()
        const {actor,fighter,rogue}=q
        rogue.currentHP=rogue.maxHP-20
        if(cause==="missing")actor.actions=actor.actions.filter(a=>a.srd?.key!=="heal")
        if(cause==="disabled")actor.actions.find(a=>a.srd?.key==="heal").disabled=true
        if(cause==="empty")actor.spellSlots[6].value=0
        if(cause==="light")fighter.currentHP=fighter.maxHP-18
        if(cause==="above-quarter")fighter.currentHP=Math.floor(fighter.maxHP/4)+1
        if(cause==="short"){fighter.currentHP=5;fighter.maxHP=39}
        if(cause==="hidden")fighter.hidden=true
        if(cause==="far")fighter.position=position(24,12)
        if(cause==="undead")fighter.srd.kind="undead"
        assert.deepEqual(play(q)[0],["healing-word","bonus",1],cause)
        assert.equal(actor.spellSlots[6].value,cause==="empty"?0:1)
    }
})

check("a wall or unhealable loss must not prevent aid to a second, reachable ally",()=>{
    const blocked=(raw,where)=>{
        raw.scene.walls.push({id:"partition",c:[6,0,6,15],levels:[],sight:0,
            move:20,light:0,sound:0,door:0,ds:0,dir:0})
        where.fighter=[7,7]
        where.npc0=[1,7]
    }
    for(const reason of ["glass","rot","chill","incurable"]){
        const q=wounded({edit:reason==="glass"?blocked:undefined})
        q.rogue.currentHP-=20
        if(reason==="glass"){
            assert.equal(q.state.world.previewSight(q.actor,q.fighter),true)
            assert.equal(q.state.world.lineOfEffect(q.actor,q.fighter),false)
        }else if(reason==="rot")q.fighter.srdMummyRot=true
        else if(reason==="chill")q.fighter.srdEffects=[{key:"chill-touch",actor:q.npc0}]
        else q.fighter.srdIncurable=110
        assert.deepEqual(play(q)[0],["healing-word","bonus",1],reason)
        assert.equal(q.actor.spellSlots[6].value,1)
    }
})

check("a repeat Spiritual Weapon attack remains free and compatible with a leveled action",()=>{
    const q=wounded({keys:["spiritual-weapon","heal","sacred-flame"]})
    q.fighter.currentHP=q.fighter.maxHP
    assert.deepEqual(play(q)[0],["spiritual-weapon","bonus",2])
    q.state.round++
    q.fighter.currentHP=5
    const second=play(q)
    assert.deepEqual(second,[["spiritual-weapon","bonus",0],["heal","action",6]])
    assert.equal(q.actor.spellSlots[2].value,2)
    assert.equal(q.fighter.currentHP,83)
})

check("previews of a hypothetical main spell must not break an observer's stealth",()=>{
    const q=wounded({keys:["spiritual-weapon","heal"]})
    const {actor,sim,state,fighter}=q
    fighter.sneaking=true
    fighter.sneakingFrom=new Set([actor.id])
    const planning={}
    assert.equal(sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction",planning}),null)
    assert.equal(fighter.sneaking,true)
    assert.deepEqual([...fighter.sneakingFrom],[actor.id])
    assert.equal(actor.spellSlots[6].value,1)
    assert.deepEqual(actor.resourceUses,{})
})

check("combat IQ belongs to the acting side and the injury cutoffs are inclusive",()=>{
    for(const enemy of [5,10]){
        const q=wounded({iq:10,opts:{enemyTacticalIntelligence:enemy}})
        for(const c of q.state.combatants)c.team=c.team==="party"?"enemy":"party"
        q.fighter.maxHP=40
        q.fighter.currentHP=5
        assert.deepEqual(play(q)[0],enemy===10?["heal","action",6]:["healing-word","bonus",1])
    }
    const q=wounded()
    q.fighter.currentHP=q.fighter.maxHP/4
    assert.deepEqual(play(q)[0],["heal","action",6])
})

check("the treatment comparison works for Mass Healing Word and respects the next main choice",()=>{
    const q=wounded({keys:["mass-healing-word","heal","sacred-flame"],edit:raw=>{
        const cleric=raw.combatants.find(c=>c.id==="cleric")
        const other=sheets["level-5"].combatants.find(c=>c.id==="cleric")
        const bonus=other.actions.find(a=>a.srd?.key==="mass-healing-word")
        cleric.actions.push(structuredClone(bonus))
        cleric.srd.features["mass-healing-word"]=true
    }})
    const choose=()=>q.sim.chooseAction(q.state,q.actor,{slot:"bonus",phase:"preAction",planning:{}})
    assert.equal(choose(),null)
    q.fighter.currentHP=q.fighter.maxHP-16
    assert.equal(choose()?.srd?.key,"mass-healing-word")
    assert.equal(q.actor.spellSlots[6].value,1)
})
