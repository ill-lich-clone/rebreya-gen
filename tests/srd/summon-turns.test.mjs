import test from "node:test"
import assert from "node:assert/strict"
import {prepare} from "./summon-fixture.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
import {frameLabel} from "../../scripts/combat/replay-labels.mjs"

const animals="conjure-animals"
function order(die,{thief=false,second=false,fixed=false,enemy=false,key=animals,profile="wolf",count=2}={}) {
    const c=prepare(key,{profile,count})
    if (thief) c.actor.srd.features["thiefs-reflexes"]=true
    if (enemy) {c.actor.team="enemy";c.target.team="party"}
    const sim=new EncounterSimulator({combatants:[c.actor,c.target],
        options:{seed:"turns",showDebugRun:true,maxRounds:2,useInitiative:!fixed}})
    sim.rollInitiative=state=>{
        state.combatants[0].initiative=18
        state.combatants[1].initiative=12
    }
    const turns=[[],[]]
    let rolls=0
    sim.runTurn=(state,t,roller,stats)=>{
        const log=turns[state.round-1]
        const cast=state.round===1 && t.name==="caster" && (log.includes("caster")===second)
        log.push(t.summonProfile ?? t.name)
        if (cast) {
            const action=t.actions.find(a=>a.srd?.key===key)
            const old=roller.d20
            roller.d20=()=>{++rolls;return die}
            assert.ok(sim.resolveTurnAction(state,t,action,roller,stats))
            roller.d20=old
        }
        return false
    }
    const run=sim.runOnce(1)
    return {turns,run,rolls,sim}
}

test("one group roll inserts members into the remaining turn sequence exactly once, existing ties go first",()=>{
    for(const [die,first,later] of [
        [8,["caster","enemy","wolf","wolf"],["caster","enemy","wolf","wolf"]],
        [13,["caster","wolf","wolf","enemy"],["caster","wolf","wolf","enemy"]],
        [16,["caster","wolf","wolf","enemy"],["caster","wolf","wolf","enemy"]],
        [18,["caster","enemy"],["wolf","wolf","caster","enemy"]]
    ]) {
        const {turns,rolls}=order(die)
        assert.equal(rolls,1)
        assert.deepEqual(turns,[first,later])
    }
    const fixed=order(19,{fixed:true})
    assert.equal(fixed.rolls,0)
    assert.deepEqual(fixed.turns[0],["caster","enemy","wolf","wolf"])
})

test("thief's second turn uses its own initiative position even if a new group joins between turns",()=>{
    assert.deepEqual(order(8,{thief:true}).turns[0],["caster","enemy","wolf","wolf","caster"])
    assert.deepEqual(order(8,{thief:true,second:true}).turns[0],["caster","enemy","caster"])
    assert.deepEqual(order(3,{thief:true,second:true}).turns[0],["caster","enemy","caster","wolf","wolf"])
})

test("a pack enters one scene update and one replay frame, with source, actual size and rolled initiative",()=>{
    const c=prepare(animals,{slot:9,count:8,profile:"wolf",scene:{}})
    c.state.options.showDebugRun=true
    let fills=0,indices=0
    for(const method of ["setTokens","placement"]) {
        const fn=c.state.world[method]
        c.state.world[method]=(...args)=>{
            if (method==="setTokens") ++fills
            else ++indices
            return fn(...args)
        }
    }
    assert.ok(c.cast())
    assert.equal(c.party().length,32)
    assert.equal(fills,1)
    assert.equal(indices,1)
    const frames=c.state.events.filter(e=>e.type==="summon")
    assert.equal(frames.length,1)
    const f=frames[0]
    assert.equal(f.count,32)
    assert.equal(f.sourceId,c.actor.id)
    assert.equal(f.profile,"wolf")
    assert.ok(f.tokens.some(t=>t.summonedById===c.actor.id && t.initiative===f.initiative))
    const text=frameLabel(f)
    for(const part of ["caster","32","инициатива",c.action.name]) assert.ok(text.includes(part),text)
    assert.equal(new Set(c.party().map(t=>t.initiative)).size,1)
    assert.ok(c.party().every(t=>c.state.world.canPlace(t,t.position,c.state.combatants)))
})

test("summoned archers roll independent stocks and results cannot invent a profile, charge or supply",()=>{
    for(const enemy of [true,false]) {
        const args={enemy,key:"conjure-woodland-beings",profile:"satyr",count:4}
        const {run,sim}=order(6,args)
        const expected=expectedParticipants(sim)
        const check=r=>validResult(r,2,expected)
        assert.ok(check(run))
        const archers=r=>(enemy?r.enemies:r.summons).filter(t=>t.summonProfile==="satyr")
        const units=archers(run)
        assert.equal(units.length,4)
        assert.ok(units.every(a=>a.ammunition.arrows.initial>=6 && a.ammunition.arrows.initial<=20))
        assert.ok(new Set(units.map(t=>t.ammunition.arrows.initial)).size>1)
        assert.deepEqual(archers(order(6,args).run),units)
        for (const edit of [a=>a.summonProfile="wolf",a=>a.summonSource="conjure-fey",
            a=>delete a.ammunition,a=>a.ammunition.arrows.initial=25,a=>a.createdById="alien",a=>a.initialHP=100]) {
            const bad=structuredClone(run)
            edit(archers(bad)[0])
            assert.ok(!check(bad),String(edit))
        }
    }
})

test("a fake hero or a defection by a loyal summon cannot change a result",()=>{
    const {sim,run}=order(6,{key:"conjure-woodland-beings",count:4,profile:"satyr"})
    const check=r=>validResult(r,2,expectedParticipants(sim))
    const fake=structuredClone(run)
    fake.party.push({...fake.party[0],id:"imaginary",baseId:"imaginary",createdById:fake.party[0].id})
    assert.equal(check(fake),false)
    const flipped=structuredClone(run)
    const gone=flipped.summons.pop()
    flipped.enemies.push({...gone,team:"enemy"})
    assert.equal(check(flipped),false)
    flipped.enemies.at(-1).beforeLoss={team:"party",turns:0,damageDealt:0,damageTaken:0,healingDone:0}
    assert.equal(check(flipped),false)
})

test("a single elemental credits only the work done on each side of a loss of control",()=>{
    const c=prepare("conjure-elemental",{profile:"air-elemental",element:"air"})
    const sim=new EncounterSimulator({combatants:[c.actor,c.target],options:{maxRounds:12,useInitiative:false,seed:"release"}})
    sim.runTurn=(state,t,roller,stats)=>{
        if (t.name==="caster" && state.round<=10) {
            t.turns++
            t.actionSlotsRemaining=1
            t.turnActionSpent=false
            t.turnSpellCast={}
            assert.ok(sim.resolveTurnAction(state,t,t.actions[0],roller,stats))
        }
        if (state.round===11 && t.summonProfile) {
            const [owner,foe]=state.combatants
            sim.applyDamage(state,t,foe,{name:"slam"},40,stats,{roller})
            t.turns++
            sim.endConcentration(state,owner)
            sim.applyDamage(state,t,owner,{name:"slam"},5,stats,{roller})
            t.turns++
        }
        return false
    }
    const run=sim.runOnce(), expected=expectedParticipants(sim)
    assert.ok(validResult(run,12,expected))
    const [entry]=sim.aggregateResults([run],1).summonStats
    assert.equal(entry.team,"party")
    assert.equal(entry.damageDealt,40)
    assert.equal(entry.turns,1)
    assert.equal(entry.hostile.damageDealt,5)
    assert.equal(entry.hostile.turns,1)
    const body=run.enemies.find(t=>t.summonProfile)
    assert.equal(body.team,"enemy")
    body.beforeLoss.damageDealt=100
    assert.equal(validResult(run,12,expected),false)
})

test("one AI decision builds the chosen footprint just once and does not reuse it after movement or in a later round",()=>{
    const c=prepare(animals,{scene:{x:8},slot:5,profile:"wolf",count:8})
    const w=c.state.world, original=w.placement
    let checks=0
    w.placement=(...args)=>{++checks;return original(...args)}
    c.actor.initiative=18
    c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(checks,1)
    assert.equal(c.party().length,16)
    c.sim.endConcentration(c.state,c.actor)
    c.next()
    c.actor.spellSlots[5].value=1
    w.placement=()=>()=>false
    c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(c.actor.spellSlots[5].value,1)
    assert.ok(!c.party().some(t=>!t.dead))
})

test("an urgent bonus spell to save an ally wins over a useful call",async()=>{
    const {fighter,setup}=await import("./duel.mjs")
    for (const key of ["healing-word","mass-healing-word"]) {
        const patient=fighter("fallen","party")
        patient.currentHP=0
        patient.lifeState="unstable"
        const c=setup([key,animals],[],[patient])
        c.state.options.useDeathSaves=true
        c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
        assert.ok(patient.currentHP>0,key)
        assert.equal(patient.lifeState,"active")
        assert.ok(!c.state.combatants.some(t=>t.summonedById))
    }
})

test("a distant fog with no change of state leaves the pre-action placement usable",async()=>{
    const {fighter}=await import("./duel.mjs")
    const c=prepare(animals,{scene:{x:8},slot:5,profile:"wolf",count:8})
    c.actor.actions.push(fighter("m","party",["spiritual-weapon"]).actions[0])
    c.actor.spellSlots[2].value=1
    c.state.srdZones=[{key:"fog-cloud",zone:{kind:"fog",position:{x:20,y:11,elevation:0},radius:1}}]
    const w=c.state.world, original=w.placement
    let checks=0
    w.placement=(...args)=>{++checks;return original(...args)}
    c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(c.party().length,16)
    assert.equal(checks,1)
    assert.ok(!c.state.turn?.summons)
})
