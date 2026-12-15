import assert from "node:assert/strict"
import {check,item,owner,devices,trial,monster} from "./device-fixture.mjs"
import {srdActionScore,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {recoverObject} from "../../scripts/srd/objects.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"

const staff="staff-of-the-python", ring="ring-of-djinni-summoning"
const creature={[ring]:"djinni",[staff]:"giant-constrictor-snake"}
function encounter(key,doc=item(key)) {
    const actor=owner([doc],"druid")
    const foe=monster("foe","humanoid")
    const c=trial(actor,foe)
    c.state.srdTurn=1
    actor.actionSlotsRemaining=1
    const action=devices(actor).find(a=>a.srd?.key===key)
    assert.ok(action,key)
    const use=(a=action)=>c.sim.resolveTurnAction(c.state,actor,a,c.roller,c.roundStats)
    const party=()=>c.state.combatants.filter(t=>t.summonedById===actor.id)
    const recall=()=>devices(actor).find(a=>a.srd?.recall)
    function next() {
        actor.actionSlotsRemaining=1
        actor.bonusSpent=actor.turnActionSpent=false
        ++c.state.round
        ++c.state.srdTurn
    }
    const hit=(t,n)=>c.sim.applyDamage(c.state,foe,t,{name:"test"},n,c.roundStats,{roller:c.roller})
    return {...c,doc,foe,action,use,party,next,hit,recall}
}

check("only attuned, enabled SRD 2014 devices with a matching profile and source import once",()=>{
    for(const key of [staff,ring]) {
        for (const mutate of [
            d=>d.system.attuned=false,d=>d.system.equipped=false,d=>d.system.identified=false,
            d=>d.system.magicAvailable=false,d=>d.system.quantity=0,
            d=>d.system.source.rules="2024",d=>delete d._stats.compendiumSource,
            d=>Object.values(d.system.activities).find(a=>a.type==="summon").disabled=true,
            d=>Object.values(d.system.activities).find(a=>a.type==="summon").profiles[0].uuid="Compendium.dnd5e.monsters.Actor.false"
        ]) {
            const doc=item(key)
            mutate(doc)
            assert.equal(devices(owner([doc],"cleric")).filter(a=>a.srd?.key===key).length,0,String(mutate))
        }
        const d=item(key)
        const sourceUuid=d._stats.compendiumSource
        d.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,rowId:"a",transactionId:"b",sourceUuid}}}
        delete d._stats
        d.system.identifier="translated"
        d.name="Перевод"
        const before=structuredClone(d)
        const c=encounter(key,d)
        const all=devices(c.actor).filter(a=>a.srd?.key===key)
        assert.equal(all.length,1)
        assert.equal(all[0].range,key===ring?120:10)
        assert.ok(!all[0].tags.includes("spell"))
        assert.ok(!all[0].consumesSpellSlot)
        assert.ok(c.use())
        assert.equal(c.party()[0].summonProfile,creature[key])
        assert.deepEqual(d,before)
    }
    for (const klass of ["fighter","wizard","warlock","cleric","druid"]) {
        assert.equal(devices(owner([item(staff)],klass)).some(a=>a.srd?.key===staff),!["fighter","wizard"].includes(klass))
    }
})

check("the word and a free footprint are checked before payment, without dropping an existing spell",()=>{
    for (const key of [staff,ring]) {
        const c=encounter(key)
        const {actor,state,action}=c
        actor.concentration={id:"original"}
        actor.srdSilenced=true
        assert.ok(!c.use())
        assert.equal(actor.concentration.id,"original")
        assert.equal(actor.actionSlotsRemaining,1)
        actor.srdSilenced=false
        actor.position={x:0,y:0}
        c.foe.position={x:1,y:0}
        c.foe.start=true
        startEncounter(c.sim,state,captureScene({id:"small",width:200,height:100,
            environment:{globalLight:{enabled:true,bright:true}},grid:{type:1,size:100,distance:5,units:"ft"}}))
        const before=structuredClone(actor.pools)
        assert.deepEqual(srdTargets(c),[])
        assert.ok(!c.use())
        assert.equal(actor.concentration.id,"original")
        assert.deepEqual(actor.pools,before)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.ok(!actor.srdDropped?.has(action.sourceId))
    }
})

check("a staff transforms for one action, can be recalled for one bonus word and picked up at the snake's position",()=>{
    const c=encounter(staff)
    const {actor,state,action}=c
    actor.concentration={id:"unrelated"}
    assert.ok(c.use())
    const [snake]=c.party()
    assert.equal(snake.currentHP,60)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent)
    assert.equal(actor.concentration.id,"unrelated")
    assert.equal(snake.srdCommand.remaining,Infinity)
    assert.ok(snake.srdCommand.ordered)
    assert.ok(actor.srdDropped.has(action.sourceId))
    assert.ok(!actor.actions.includes(action))
    assert.ok(!state.srdObjects?.length)
    assert.equal(srdActionScore({...c,action:c.recall()}),0)
    c.next()
    assert.ok(!c.use(action))
    c.hit(snake,47)
    const recall=c.recall()
    assert.equal(recall.actionSlot,"bonus")
    assert.ok(srdActionScore({...c,action:recall})>0)
    actor.srdSilenced=true
    assert.ok(!c.use(recall))
    actor.srdSilenced=false
    snake.position={x:1,y:0}
    assert.ok(c.use(recall))
    assert.ok(snake.excluded)
    assert.ok(actor.bonusSpent)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(state.srdObjects.length,1)
    assert.deepEqual(state.srdObjects[0].position,snake.position)
    assert.equal(c.recall(),undefined)
    recoverObject(c)
    assert.equal(state.srdObjects.length,0)
    assert.ok(actor.actions.includes(action))
    assert.ok(c.use())
    assert.equal(c.party().at(-1).currentHP,60)
    assert.equal(actor.concentration.id,"unrelated")
})

check("the transformed staff is permanently lost at zero HP only in that run",()=>{
    const doc=item(staff),before=structuredClone(doc)
    const c=encounter(staff,doc)
    assert.ok(c.use())
    c.hit(c.party()[0],70)
    c.next()
    recoverObject(c)
    assert.ok(!c.state.srdObjects?.length)
    assert.equal(c.recall(),undefined)
    assert.equal(c.use(),false)
    assert.ok(c.actor.srdDestroyed?.has(c.action.sourceId))
    assert.deepEqual(doc,before)
    assert.ok(encounter(staff,doc).use())
})

check("a ring uses a single private charge, holds for 600 rounds and only loses its magic on death",()=>{
    for(const end of ["killed","expired","lost"]) {
        const c=encounter(ring)
        const {actor,action,state}=c
        const fresh=actor.cloneForRun()
        assert.equal(action.costs.length,1)
        assert.equal(action.costs[0].remaining,1)
        const slots=structuredClone(actor.spellSlots)
        assert.ok(c.use())
        assert.deepEqual(actor.spellSlots,slots)
        assert.equal(actor.pools[action.costs[0].key],0)
        const [d]=c.party()
        const link=d.srdCommand
        assert.equal(link.remaining,600)
        assert.equal(link.concentrationId,actor.concentration.id)
        assert.equal(d.maxHP,161)
        assert.ok(link.ordered)
        c.next()
        assert.ok(!c.use())
        if (end==="killed") c.hit(d,200)
        else if (end==="expired") {
            link.remaining=1
            srdEvent(c,"start")
        } else c.sim.endConcentration(state,actor)
        assert.equal(!!actor.srdMundane?.has(action.sourceId),end==="killed")
        assert.equal(actor.concentration,null)
        assert.ok(d.excluded)
        assert.ok(!c.use())
        assert.equal(fresh.pools[action.costs[0].key]??1,1)
    }
    const d=item(ring)
    d.system.uses.spent=1
    const a=owner([d])
    assert.ok(!devices(a).some(action=>trial(a).sim.isActionAvailable(action,{},a)))
})

check("both device groups are legal in the series ledger and the AI actually uses them",()=>{
    for (const key of [ring,staff]) {
        const c=encounter(key)
        const sim=new EncounterSimulator({combatants:[c.actor,c.foe],options:{maxRounds:3,seed:"device",useInitiative:false}})
        if (key===ring) {
            const interrupted=sim.runOnce()
            assert.equal(interrupted.summons[0].turns,0)
            assert.equal(interrupted.summons[0].dead,true)
            assert.ok(validResult(interrupted,3,expectedParticipants(sim)))
            c.actor.saveBonuses.con=15
        }
        const result=sim.runOnce()
        assert.equal(result.summons?.[0].summonProfile,creature[key])
        assert.equal(result.summons.length,1)
        assert.ok(validResult(result,3,expectedParticipants(sim)))
        assert.ok(result.summons[0].turns>0)
        if (key===ring) {
            result.party[0].resourceUses={}
            assert.equal(validResult(result,3,expectedParticipants(sim)),false)
        }
    }
})

check("an active shape never swallows the returned staff or gains the druid's equipment",async()=>{
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const {detach}=await import("../../scripts/srd/core.mjs")
    const {setup}=await import("./duel.mjs")
    const c=encounter(staff)
    assert.ok(c.use())
    c.party()[0].position={x:1,y:0}
    assert.ok(c.use(c.recall()))
    const key="wild-shape",action=setup([key]).action
    transform({...c,action,key},c.actor)
    const form=c.actor.srdEffects.find(e=>e.form)
    assert.ok(form)
    c.next()
    recoverObject(c)
    assert.equal(c.state.srdObjects.length,1)
    assert.ok(!c.actor.actions.includes(c.action))
    detach(c,form)
    c.next()
    recoverObject(c)
    assert.equal(c.state.srdObjects.length,0)
    assert.ok(c.actor.actions.includes(c.action))
})

check("a command word does not bypass concentration while raging and configured staff charges remain binding",()=>{
    const c=encounter(ring)
    c.actor.srdRaging=true
    assert.ok(!c.use())
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.party().length,0)
    const d=item(staff)
    const a=Object.values(d.system.activities).find(x=>x.type==="summon")
    a.consumption.targets=[{type:"activityUses",target:"",value:"1"}]
    a.uses={max:"1",spent:1}
    const exhausted=encounter(staff,d)
    assert.ok(!exhausted.use())
    a.uses.spent=0
    const first=encounter(staff,d)
    assert.ok(first.use())
    assert.equal(first.actor.pools[first.action.costs[0].key],0)
    first.party()[0].position={x:1,y:0}
    assert.ok(first.use(first.recall()))
    first.next()
    recoverObject(first)
    assert.ok(!first.use())
})

check("Light on the staff moves with its transformed body, returns to the floor and ends when shattered",async()=>{
    const {setup}=await import("./duel.mjs")
    const {resolveSrdAction}=await import("../../scripts/srd/effects.mjs")
    for(const killed of [false,true]) {
        const c=encounter(staff)
        c.actor.position={x:1,y:3}
        c.foe.position={x:6,y:3}
        c.foe.start=true
        startEncounter(c.sim,c.state,captureScene({id:"lit",width:1400,height:900,grid:{type:1,size:100,distance:5,units:"ft"},
            environment:{globalLight:{enabled:true,bright:true}}}))
        const light=setup(["light"]).action
        light.srd.heldId=c.action.sourceId
        c.actor.actions.push(light)
        assert.ok(resolveSrdAction({...c,action:light}))
        const source=c.state.srdZones.find(e=>e.key==="light")
        assert.ok(source.anchor===c.actor)
        c.next()
        assert.ok(c.use())
        const [z]=c.party()
        assert.ok(source.anchor===z)
        if (killed) {
            c.hit(z,z.maxHP)
            assert.ok(source.removed)
        } else {
            assert.ok(c.use(c.recall()))
            assert.ok(source.anchor===c.state.srdObjects[0])
            assert.deepEqual(source.zone.position,z.position)
        }
    }
})

check("Constrict applies a real grapple on a hit, only to one target, until escape or staff recall",async()=>{
    const {DiceRoller}=await import("../../scripts/combat-simulator.mjs")
    const {has}=await import("../../scripts/srd/core.mjs")
    const c=encounter(staff)
    assert.ok(c.use())
    const [snake]=c.party()
    const crush=snake.actions.find(a=>a.name==="Constrict")
    const bite=snake.actions.find(a=>a.name==="Bite")
    assert.equal(crush.srd?.constrictDC,16)
    const target=c.foe
    target.currentHP=target.maxHP=200
    snake.position={x:3,y:0}
    const strike=(rng,who=target)=>c.sim.resolveAttackDamage(c.state,snake,who,crush,new DiceRoller(()=>rng),c.roundStats)
    strike(0)
    assert.ok(!has(target,"grappled"))
    strike(.6)
    assert.ok(has(target,"grappled") && has(target,"restrained"))
    assert.ok(snake.srdHold?.target===target)
    const other=monster("near","humanoid")
    other.position={x:3,y:3}
    assert.equal(c.sim.canTarget(c.state,snake,other,crush),false)
    assert.ok(c.sim.canTarget(c.state,snake,other,bite))
    target.srd.skills.acr={ability:"dex",total:5}
    target.srd.escapeBonus=5
    for(const roll of [10,11]) {
        const escape=srdEvent({...c,actor:target,roller:new DiceRoller(()=>(roll-.5)/20)},"escape")
        assert.ok(escape)
        assert.equal(has(target,"restrained"),roll===10)
        assert.equal(has(target,"grappled"),roll===10)
    }
    assert.ok(!snake.srdHold)
    strike(.7)
    assert.ok(has(target,"grappled"))
    assert.ok(c.use(c.recall()))
    assert.ok(!has(target,"grappled") && !has(target,"restrained"))
    assert.ok(!snake.srdHold)
})

check("the ordinary snake uses DC 14 and the 2014 reach of Constrict independently of its bite",async()=>{
    const {prepare}=await import("./summon-fixture.mjs")
    const {DiceRoller}=await import("../../scripts/combat-simulator.mjs")
    const {has,applyCondition}=await import("../../scripts/srd/core.mjs")
    for (const profile of ["constrictor-snake","giant-constrictor-snake"]) {
        const c=prepare("conjure-animals",{profile,count:1})
        assert.ok(c.cast())
        const [snake]=c.party()
        const crush=snake.actions.find(a=>a.name==="Constrict")
        assert.equal(crush.srd?.constrictDC,profile.startsWith("giant")?16:14)
        const strike=()=>c.sim.resolveAttackDamage(c.state,snake,c.target,crush,new DiceRoller(()=>.62),c.roundStats)
        snake.position={x:3,y:1}
        strike()
        assert.ok(has(c.target,"grappled"))
        c.target.position.x=1
        srdEvent({...c,actor:c.target},"move")
        assert.ok(!has(c.target,"grappled") && !has(c.target,"restrained"))
        c.target.position.x=2
        c.target.conditionImmunities.push("grappled")
        strike()
        assert.ok(!has(c.target,"restrained"))
        c.target.conditionImmunities=[]
        strike()
        assert.ok(has(c.target,"restrained"))
        applyCondition(c,snake,"incapacitated")
        assert.ok(!has(c.target,"grappled") && !has(c.target,"restrained"))
    }
})

check("constriction holds a living hero at zero HP and after recovery but never a corpse",async()=>{
    const {prepare}=await import("./summon-fixture.mjs")
    const {DiceRoller}=await import("../../scripts/combat-simulator.mjs")
    const {has,heal}=await import("../../scripts/srd/core.mjs")
    for (const survives of [true,false]) {
        const c=prepare("conjure-animals",{profile:"constrictor-snake",count:1})
        c.actor.team="enemy"
        c.target.team="party"
        c.target.currentHP=1
        c.state.options.useDeathSaves=true
        if (!survives) c.target.maxHP=1
        assert.ok(c.cast())
        const [snake]=c.party()
        const crush=snake.actions.find(a=>a.srd?.constrictDC)
        snake.position={x:3,y:1}
        c.sim.resolveAttackDamage(c.state,snake,c.target,crush,new DiceRoller(()=>.62),c.roundStats)
        assert.equal(c.target.currentHP,0)
        assert.equal(c.target.lifeState,survives?"unstable":"dead")
        assert.equal(has(c.target,"grappled"),survives)
        assert.equal(has(c.target,"restrained"),survives)
        assert.equal(Boolean(snake.srdHold),survives)
        if (!survives) continue
        heal(c,c.target,8)
        assert.equal(c.target.currentHP,8)
        assert.ok(has(c.target,"grappled") && has(c.target,"restrained"))
        assert.ok(snake.srdHold.target===c.target)
    }
})

check("a ring and a djinni's whirlwind keep separate concentration until their own source is lost",()=>{
    for(const who of ["wearer","djinni"]) {
        const c=encounter(ring)
        assert.ok(c.use())
        const {sim,state,actor,foe,roller,roundStats}=c
        const djinni=c.party()[0]
        const channel=actor.concentration.id
        const wind=djinni.actions.find(a=>a.srd?.key==="djinni-whirlwind")
        assert.ok(wind)
        djinni.actionSlotsRemaining=1
        wind.srd.whirlwindPoint={x:6,y:0}
        assert.ok(sim.resolveTurnAction(state,djinni,wind,roller,roundStats))
        assert.ok(djinni.concentration && djinni.concentration.id!==channel)
        foe.position={x:5,y:0}
        sim.moved(state,foe,roller,roundStats,5)
        assert.ok(foe.conditions.some(e=>e.id==="restrained"))
        const move=djinni.actions.find(a=>a.srd?.key==="djinni-whirlwind" && a.srd.follow)
        move.srd.whirlwindPoint={x:6,y:0,elevation:30}
        djinni.actionSlotsRemaining=1
        djinni.turnActionSpent=false
        ++state.srdTurn
        assert.ok(sim.resolveTurnAction(state,djinni,move,roller,roundStats))
        assert.equal(foe.position.elevation,30)
        const before=foe.currentHP
        sim.endConcentration(state,who==="wearer"?actor:djinni)
        assert.equal(foe.position.elevation,0)
        assert.ok(foe.currentHP<before)
        assert.equal(djinni.dead,who==="wearer")
        assert.ok(!djinni.concentration && !foe.conditions.some(e=>e.id==="restrained"))
        assert.equal(!!actor.concentration,who==="djinni")
        assert.equal(state.srdWhirlwinds.size,0)
    }
})
