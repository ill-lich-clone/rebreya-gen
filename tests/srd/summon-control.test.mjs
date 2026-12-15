import test from "node:test"
import assert from "node:assert/strict"
import {prepare} from "./summon-fixture.mjs"
import {fighter} from "./duel.mjs"
import {attach,detach,srdCanTarget} from "../../scripts/srd/core.mjs"
import {linkFamiliars,familiarAttack} from "../../scripts/srd/possession.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"

const pack=()=>prepare("conjure-animals",{profile:"wolf",count:2})
const play=(c,t)=>c.sim.runTurn(c.state,t,c.roller,c.roundStats)

test("a single free order covers a group and persists without a second verbal command",()=>{
    const c=pack()
    assert.ok(c.cast())
    assert.equal(c.actor.bonusSpent===true,false)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.srdFollowers?.size,2)
    c.actor.srdSilenced=true
    for (const t of c.party()) {
        assert.equal(t.srdCommand?.ordered,true)
        assert.equal(t.srdCommand?.actor,c.actor)
    }
})

test("an unheard command leaves creatures defending in place until a valid owner turn",()=>{
    const c=prepare("conjure-animals",{profile:"wolf",count:2,scene:{x:8}})
    const {world}=c.state
    const hear=world.canHear
    world.canHear=()=>false
    assert.ok(c.cast())
    const [first,second]=c.party()
    first.firstTurnRound=1
    const position={...first.position}
    play(c,first)
    assert.deepEqual(first.actionUses,{Dodge:1})
    assert.deepEqual(first.position,position)
    assert.ok(!first.srdCommand?.ordered)
    world.canHear=hear
    c.actor.actions=[]
    c.actor.srdSilenced=true
    c.next()
    play(c,c.actor)
    assert.equal(first.srdCommand?.ordered,false)
    c.actor.srdSilenced=false
    second.conditions.push({id:"deafened"})
    c.next()
    play(c,c.actor)
    assert.equal(first.srdCommand?.ordered,true)
    assert.equal(second.srdCommand?.ordered,false)
    second.conditions=[]
    c.next()
    play(c,c.actor)
    assert.equal(second.srdCommand?.ordered,true)
})

test("loss of control is hostile to the original side, never a transfer to a new owner",()=>{
    for(const side of ["party","enemy"]) {
        const c=prepare("conjure-elemental",{profile:"air-elemental",element:"air"})
        c.actor.team=side
        c.target.team=side==="party"?"enemy":"party"
        assert.ok(c.finish())
        const [body]=c.party()
        assert.equal(body.srdCommand?.ordered,true)
        const entry=body.srdCommand
        entry.remaining=50
        c.sim.endConcentration(c.state,c.actor,{reason:"failed save"})
        assert.equal(c.actor.srdFollowers?.size ?? 0,0)
        assert.ok(!body.srdCommand)
        assert.equal(body.srdUncontrolled,true)
        assert.equal(body.team,c.target.team)
        assert.equal(srdCanTarget(c.target,body,{type:"heal"}),false)
        assert.equal(srdCanTarget(body,c.target,{type:"heal"}),false)
        assert.equal(srdCanTarget(body,body,{type:"heal"}),true)
        assert.equal(srdCanTarget(body,c.actor,{type:"attack"}),true)
        assert.equal(entry.remaining,50)
        c.actor.dead=true
        c.actor.currentHP=0
        assert.equal(c.sim.getWinner(c.state),side==="party"?"enemy":"party")
        c.actor.dead=false
        c.actor.currentHP=1
        c.target.dead=true
        c.target.currentHP=0
        assert.equal(c.sim.getWinner(c.state),side==="party"?null:"enemy")
    }
})

test("dismissal drops dependent magic, targeting and ownership once without a kill",()=>{
    const c=pack()
    assert.ok(c.cast())
    const [body,other]=c.party()
    const entry=body.srdEffects[0]
    body.concentration={id:"spirit-spell"}
    const debuff=attach({...c,actor:body,concentrationId:"spirit-spell"},c.target,{key:"hold-person",condition:"paralyzed"})
    const buff=attach({...c,actor:c.target},body,{key:"bless"})
    let dismissals=0
    c.sim.emit=(_,type)=>{if(type==="dismiss") ++dismissals}
    detach(c,entry)
    detach(c,entry)
    assert.equal(body.concentration,null)
    assert.equal(debuff.removed,true)
    assert.equal(buff.removed,true)
    assert.equal(body.excluded,true)
    assert.equal(c.actor.srdFollowers.size,1)
    assert.ok(c.actor.concentration)
    assert.equal(dismissals,1)
    assert.equal(c.actor.kills,0)
    c.sim.endConcentration(c.state,c.actor)
    assert.equal(c.actor.srdFollowers?.size ?? 0,0)
    assert.ok(other.dead)
    assert.equal(dismissals,2)
})

test("duplicate source UUIDs pair once, and only that owner's familiar may spend its reaction",()=>{
    const c=pack()
    const origin="Actor.master.Item.pet"
    const master=id=>{const t=fighter(id,"party");t.srd.familiarOrigins=[origin];return t}
    const pet=(id,team="party")=>{
        const t=fighter(id,team,[],{actions:[{type:"attack",attackBonus:5,damageFormula:"1"}]})
        t.srd.summonOrigin=origin
        return t
    }
    const a=master("first"), b=master("second"), one=pet("one"), two=pet("two"), outsider=pet("outsider","enemy")
    c.state.combatants=[a,b,outsider,one,two,c.target]
    linkFamiliars(c.state.combatants)
    assert.equal(one.srdFamiliarOf,a.id)
    assert.equal(two.srdFamiliarOf,b.id)
    assert.equal(outsider.srdFamiliarOf,undefined)
    one.reactionAvailable=false
    assert.equal(familiarAttack({...c,actor:a},c.target),null)
    assert.equal(familiarAttack({...c,actor:b},c.target)?.familiar,two)
    a.dead=b.dead=true
    assert.equal(c.sim.getWinner(c.state),"enemy")
})

test("a bound pet does not count as a surviving hero, a replacement hero or a TPK casualty",()=>{
    const c=pack()
    c.actor.srd.familiarOrigins=["o"]
    const pet=fighter("owl","party")
    pet.srd.summonOrigin="o"
    c.actor.currentHP=0
    c.actor.dead=true
    c.actor.lifeState="dead"
    const sim=new EncounterSimulator({combatants:[c.actor,pet,c.target],options:{maxRounds:1,seed:"pet",useDeathSaves:false}})
    const run=sim.runOnce()
    assert.deepEqual(run.party.map(t=>t.baseId),[c.actor.baseId])
    assert.equal(run.winner,"enemy")
    assert.equal(run.tpk,true)
    assert.equal(run.familiars?.[0].srdFamiliarOf,run.party[0].id)
    const expected=expectedParticipants(sim)
    assert.ok(validResult(run,1,expected))
    run.familiars[0].srdFamiliarOf="other"
    assert.equal(validResult(run,1,expected),false)
})

test("holding a grapple leaves a free verbal command available and a former hostile grants no Pack Tactics",async()=>{
    const {packAdvantage}=await import("../../scripts/srd/monster-traits.mjs")
    const c=pack()
    c.actor.srdHold={target:c.target}
    assert.ok(c.cast())
    assert.ok(c.party().every(t=>t.srdCommand.ordered))
    const [t]=c.party()
    t.team=c.target.team
    t.position=c.target.position
    assert.equal(packAdvantage({...c,actor:c.target},c.actor),true)
    t.srdUncontrolled=true
    assert.equal(packAdvantage({...c,actor:c.target},c.actor),false)
})

test("a familiar reduced to zero vanishes and leaves no body for Revivify",async()=>{
    const {srdTargets}=await import("../../scripts/srd/effects.mjs")
    const pet=fighter("owl","party")
    const c=prepare("revivify",{extra:[pet]})
    c.actor.srd.familiarOrigins=["o"]
    pet.srd.summonOrigin="o"
    linkFamiliars(c.state.combatants)
    c.sim.applyDamage(c.state,c.target,pet,{name:"hit"},pet.maxHP,c.roundStats,{roller:c.roller})
    assert.equal(pet.excluded,true)
    assert.equal(pet.engaged,false)
    assert.ok(!srdTargets(c).includes(pet))
})
