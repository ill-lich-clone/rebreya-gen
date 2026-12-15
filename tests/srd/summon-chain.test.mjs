import assert from "node:assert/strict"
import {check,item,owner,monster} from "./device-fixture.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {project} from "../../tools/compile-summons.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
import {changeSummon,summonOptions} from "../../scripts/combat/summon-options.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {planCall} from "../../scripts/srd/summoning.mjs"

const ring="ring-of-djinni-summoning",call="conjure-elemental"
const action=(npc,key)=>npc.actions.find(a=>a.srd?.key===key)

check("the two genie variants bind only their own element, and never by a translated name or identifier alone",async()=>{
    const {monsters}=await readPacks(["monsters"])
    for (const [kind,element] of [["djinni","air"],["efreeti","fire"]]) {
        const doc=structuredClone(monsters.find(m=>m.system.identifier===kind))
        const source=doc.items.find(i=>i.name.startsWith("Conjure"))
        source.name="Призыв элементаля"
        source.system.identifier="translated"
        const actor=project(doc)
        const cast=action(actor,call)
        assert.ok(cast?.executable && !cast.disabled)
        assert.equal(cast.srd.summonElement,element)
        assert.equal(cast.srd.summonProfile,element+"-elemental")
        assert.equal(cast.srd.castTurns,10)
        assert.equal(cast.spellLevel,5)
        assert.equal(cast.consumesSpellSlot,false)
        assert.deepEqual(cast.costs.map(c=>[c.remaining,c.cost]),[[1,1]])
        assert.ok(!changeSummon(actor,cast,"summonElement","water"))
        assert.ok(!changeSummon(actor,cast,"summonProfile",""))
        const html=summonOptions(actor,cast,0,0,null,String)
        assert.ok(html && !html.includes("<select"))
        const sim=new EncounterSimulator({combatants:[actor]})
        const ctx={sim,actor,action:cast,state:{combatants:[actor]}}
        assert.equal(!!planCall(ctx,actor),element==="air","an empty field supplies no fire")
        const {readPreset}=await import("../../scripts/combat/preset.mjs")
        const raw=()=>JSON.stringify({version:2,combatants:[actor]})
        assert.ok(readPreset(raw(),true))
        cast.srd.summonElement=element==="air"?"fire":"air"
        cast.srd.summonProfile=cast.srd.summonElement+"-elemental"
        assert.throws(()=>readPreset(raw(),true),/пресета/)
        assert.equal(planCall(ctx,actor),undefined)
        if (kind!=="djinni") continue
        const wrong=()=>assert.ok(!action(project(doc),call))
        doc._stats={compendiumSource:"Compendium.other.monsters.Actor."+doc._id}
        wrong()
        delete doc._stats.compendiumSource
        source._stats.compendiumSource="Compendium.other.spells.Item."+source._id
        wrong()
        source._stats.compendiumSource=null
        source.system.source.rules="2024"
        wrong()
        source.system.source.rules="2014"
        source._id="wrong00000000000"
        wrong()
    }
})

function chain(mode="keep") {
    const hero=owner([item(ring)],"druid"),foe=monster("foe","humanoid")
    const sim=new EncounterSimulator({combatants:[hero,foe],options:{maxRounds:14,seed:"chain",useInitiative:false}})
    let wizard,genie,cast,elemental
    sim.runTurn=(state,t,roller,stats)=>{
        const castNow=a=>{
            t.actionSlotsRemaining=1
            t.bonusSpent=t.turnActionSpent=false
            t.turnSpellCast={}
            t.turns++
            assert.ok(sim.resolveTurnAction(state,t,a,roller,stats))
        }
        if (t.team==="party" && !t.summonProfile && !wizard) {
            wizard=t
            castNow(action(wizard,ring))
            genie=state.combatants.find(t=>t.summonProfile==="djinni")
            assert.ok(genie?.srdCommand.ordered)
            cast=action(genie,call)
            assert.ok(cast)
        } else if (t===genie && !elemental && !t.dead) {
            castNow(cast)
            const paid=genie.pools[cast.costs[0].key]
            if (t.srdCasting) {
                assert.equal(paid,1)
                assert.ok(!state.combatants.some(c=>c.summonedById===genie.id))
                if (mode==="interrupt" && t.srdCasting.progress===9) {
                    sim.endConcentration(state,wizard)
                    assert.ok(t.dead && !t.srdCasting)
                }
            } else {
                assert.equal(paid,0)
                assert.ok(!sim.isActionAvailable(cast,state.options,genie))
                elemental=state.combatants.find(c=>c.summonProfile==="air-elemental")
                assert.ok(elemental?.srdCommand?.actor===genie)
                assert.equal(elemental.summonedById,genie.id)
                assert.equal(elemental.createdById,wizard.id)
                assert.ok(elemental.srdCommand.ordered)
                assert.ok(wizard.concentration && genie.concentration)
                if (mode==="release" || mode==="expire") {
                    const entry=elemental.srdCommand
                    sim.endConcentration(state,wizard)
                    assert.ok(genie.dead && !genie.concentration)
                    assert.ok(!elemental.dead && elemental.engaged && elemental.srdUncontrolled)
                    assert.equal(elemental.team,"enemy")
                    assert.ok(!elemental.srdCommand)
                    if (mode==="expire") {
                        entry.remaining=1
                        ++state.srdTurn
                        srdEvent({state,sim,actor:elemental,roller,roundStats:stats},"end")
                        assert.ok(elemental.dead)
                    }
                }
            }
        }
        return false
    }
    const result=sim.runOnce()
    assert.equal(!!elemental,mode!=="interrupt")
    assert.ok(validResult(result,14,expectedParticipants(sim)))
    return {sim,result}
}

check("ring → djinni → elemental is deterministic and independent at every point of interruption",()=>{
    const first=chain()
    assert.deepEqual(chain().result,first.result)
    assert.equal(first.result.summons.length,2)
    assert.equal(chain("interrupt").result.summons.length,1)
    const {result}=chain("release")
    assert.ok(result.enemies.some(t=>t.summonProfile==="air-elemental" && !t.dead))
    assert.ok(chain("expire").result.enemies.some(t=>t.summonProfile==="air-elemental" && t.dead))
    const reverted=structuredClone(result)
    const [body]=reverted.enemies.splice(reverted.enemies.findIndex(t=>t.summonProfile==="air-elemental"),1)
    body.team="party"
    delete body.beforeLoss
    reverted.summons.push(body)
    assert.ok(!validResult(reverted,14,expectedParticipants(first.sim)))
})

check("the result accepts reordered participants but rejects forged chains, deadlines, charge and immediate source",()=>{
    const {sim,result}=chain()
    const expected=expectedParticipants(sim)
    result.summons.reverse()
    assert.ok(validResult(result,14,expected))
    for (const mutate of [
        (body,genie)=>{body.summonedById="missing"},
        (body,genie)=>{body.summonedById=body.id},
        (body,genie)=>{genie.summonedById=body.id},
        (body,genie)=>{body.createdById=genie.id},
        (body,genie)=>{body.summonedById=body.createdById},
        (body,genie)=>{body.summonSlot=6},
        (body,genie)=>{body.summonProfile="fire-elemental";body.initialHP=102},
        (body,genie)=>{genie.resourceUses={}},
        (body,genie)=>{genie.actionUses={}},
        (body,genie)=>{genie.turns=1},
        (body,genie,copy)=>{copy.roundStats.length=copy.rounds=1},
        (body,genie,copy)=>{copy.summons.splice(1,1)},
        (body,genie,copy)=>{
            copy.summons.push({...body,id:"copy",baseId:"copy",summonGroup:2})
            for (const record of [genie.resourceUses,genie.actionUses]) for(const key of Object.keys(record)) record[key]*=2
        }
    ]) {
        const copy=structuredClone(result)
        mutate(...copy.summons,copy)
        assert.equal(validResult(copy,14,expected),false,mutate.toString())
    }
})
