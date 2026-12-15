import assert from "node:assert/strict"
import {check,owner,devices} from "./device-fixture.mjs"
import {prepared,activate} from "./summoning-item-fixture.mjs"
import {srdActionScore,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
import {changeSpellChoice,spellOptions} from "../../scripts/combat/spell-options.mjs"

const gem=e=>"elemental-gem-of-"+e
const tools={water:"bowl-of-commanding-water-elementals",air:"censer-of-controlling-air-elementals",
    fire:"brazier-of-commanding-fire-elementals",earth:"stone-of-controlling-earth-elementals"}
function ready(key,patch) {
    const doc=prepared(key,patch)
    doc.flags={"rebreya-gen":{readyForSummoning:true}}
    return doc
}

check("all eight actual SRD 2014 items call their own elemental using one action and charge",()=>{
    for (const [element,tool] of Object.entries(tools)) for (const key of [gem(element),tool]) {
        const doc=ready(key),before=JSON.stringify(doc)
        const c=activate(key,{doc,scene:{x:15}})
        const {actor,state,action,sim}=c
        assert.ok(!action.tags.includes("spell") && !action.consumesSpellSlot && !action.srd.castTurns)
        assert.equal(action.range,90)
        const spells=structuredClone(actor.spellSlots)
        assert.ok(srdTargets(c).length && srdActionScore(c)>0)
        assert.ok(c.use(),key)
        assert.equal(c.party().length,1)
        const [t]=c.party(),profile=profileFor(element+"-elemental")
        assert.equal(t.summonProfile,profile.key)
        assert.equal(t.currentHP,profile.hp)
        assert.equal(t.srdCommand.remaining,600)
        assert.ok(t.srdCommand.ordered)
        assert.equal(t.srdCommand.concentrationId,actor.concentration.id)
        assert.equal(c.rolls(),0)
        assert.ok(sim.distance(state,actor,t)<=90)
        assert.equal(actor.pools["uses:"+key],0)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.bonusSpent,false)
        assert.deepEqual(actor.spellSlots,spells)
        c.next()
        assert.ok(!c.use())
        assert.equal(JSON.stringify(doc),before)
        sim.endConcentration(state,actor)
        assert.ok(!t.dead && t.srdUncontrolled && !t.srdCommand)
        assert.equal(t.team,"enemy")
        assert.equal(t.beforeLoss.team,"party")
        const e=t.srdEffects.find(e=>e.key===key)
        assert.ok(!e.concentrationId && e.expireOnTarget)
        e.remaining=1
        srdEvent({...c,actor:t},"start")
        assert.ok(!t.dead)
        srdEvent({...c,actor:t},"end")
        assert.ok(t.dead && t.excluded)
    }
})

check("command words, preparation and contact with earth are checked before payment or loss of concentration",()=>{
    for(const [element,key] of Object.entries(tools)) {
        const c=activate(key,{scene:{x:12}})
        const {actor,action}=c
        const before=actor.concentration={id:"prior"}
        if (element==="earth") {
            actor.flying=true
            actor.srdFlightFloor=0
            actor.position.elevation=15
            assert.ok(!c.use())
            actor.flying=false
            assert.ok(!c.use())
            actor.position.elevation=0
            delete actor.srdFlightFloor
        } else {
            assert.ok(!c.use())
            assert.equal(srdActionScore(c),0)
            assert.ok(changeSpellChoice(action,"readyForSummoning","yes",actor))
        }
        actor.srdSilenced=true
        assert.ok(!c.use())
        assert.ok(actor.concentration===before)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(c.party().length,0)
        delete actor.srdSilenced
        assert.ok(c.use(),key)
    }
    const stone=activate(gem("earth"))
    stone.actor.srdSilenced=true
    assert.ok(stone.use())
    assert.ok(!stone.party()[0].srdCommand.ordered)
})

check("stacked gems use remaining separate pieces, never share control with a spent or duplicate copy",()=>{
    const key=gem("fire"),doc=prepared(key,{quantity:2})
    const c=activate(key,{doc})
    const {actor}=c
    assert.equal(c.action.costs[0].remaining,2)
    assert.ok(c.use())
    const [a]=c.party()
    assert.equal(actor.pools["uses:"+key],1)
    c.next()
    assert.equal(srdActionScore(c),0)
    assert.ok(c.use())
    const b=c.party()[1]
    assert.ok(a.srdUncontrolled && !b.srdUncontrolled)
    assert.equal(a.team,"enemy")
    assert.equal(b.team,"party")
    assert.equal(actor.pools["uses:"+key],0)
    c.next()
    assert.ok(!c.use())
    assert.equal(doc.system.quantity,2)
    assert.equal(doc.system.uses.spent,0)
    const gone=prepared(key)
    gone.system.uses.spent=1
    const t=owner([gone]),act=devices(t).find(a=>a.srd?.key===key)
    assert.ok(!act || !c.sim.isActionAvailable(act,c.state.options,t))
})

check("a blocked room, an altered device and an arbitrary profile never spend a charge",()=>{
    const key=gem("earth"),c=activate(key,{scene:{x:5,height:100}})
    assert.ok(!c.use())
    assert.equal(c.actor.actionSlotsRemaining,1)
    const f=activate(key)
    for(const field of ["summonProfile","summonCount","summonElement","summonItem","readyForSummoning"]) {
        const original=f.action.srd[field]
        f.action.srd[field]=field==="summonCount"?8:"air-elemental"
        assert.ok(!f.use(),field)
        if (original==null) delete f.action.srd[field]
        else f.action.srd[field]=original
    }
    assert.ok(f.use())
})

check("three preparation switches survive presets and forged preparation or missing command words are rejected",()=>{
    const field="readyForSummoning"
    for (const key of Object.values(tools)) {
        const c=activate(key),{actor,action}=c
        const html=()=>spellOptions(action,1,2,v=>v,actor)
        const edit=v=>changeSpellChoice(action,field,v,actor)
        if (key===tools.earth) {
            assert.ok(!edit("yes"))
            assert.doesNotMatch(html(),/data-spell-choice="readyForSummoning"/)
            continue
        }
        assert.match(html(),/data-spell-choice="readyForSummoning"/)
        assert.ok(!edit("hack") && edit("yes") && !edit("yes"))
        assert.match(html(),/value="yes" selected/)
        const preset=JSON.parse(JSON.stringify({combatants:[actor,c.foe]}))
        const i=actor.actions.indexOf(action)
        const copy=()=>readPreset(JSON.stringify(preset),true).combatants[0].actions[i]
        assert.equal(copy().srd[field],true)
        const data=preset.combatants[0].actions[i].srd
        data[field]="yes"
        assert.throws(copy,/пресета/)
        data[field]=true
        data.commandWord=false
        assert.throws(copy,/пресета/)
        assert.ok(edit("") && !srdTargets(c).length)
    }
})

check("the same charged item and elemental pairing is verified even after the ally turns hostile",()=>{
    const c=activate(gem("air"),{scene:{x:8}})
    c.foe.actions=[]
    const sim=new EncounterSimulator({combatants:c.state.combatants,scene:c.state.scene,options:{seed:"stone",maxRounds:2,useInitiative:false}})
    const inputs=expectedParticipants(sim)
    const result=sim.runOnce(0)
    assert.ok(validResult(result,2,inputs))
    assert.equal(result.summons[0].summonProfile,"air-elemental")
    assert.deepEqual(sim.runOnce(0),result)
    const wrong=structuredClone(result)
    wrong.summons[0].summonProfile="earth-elemental"
    wrong.summons[0].initialHP=profileFor("earth-elemental").hp
    assert.ok(!validResult(wrong,2,inputs))
    const altered=structuredClone(result)
    const [t]=altered.summons.splice(0)
    t.beforeLoss={team:t.team,turns:0,damageDealt:0,damageTaken:0,healingDone:0}
    t.team="enemy"
    altered.enemies.push(t)
    assert.ok(validResult(altered,2,inputs))
    delete t.beforeLoss
    assert.ok(!validResult(altered,2,inputs))
})
