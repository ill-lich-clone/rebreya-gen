import assert from "node:assert/strict"
import {check,owner,devices,item} from "./device-fixture.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {prepared,activate} from "./summoning-item-fixture.mjs"
import {srdActionScore,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {orderFollowers} from "../../scripts/srd/summon-control.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const grey="bag-of-tricks-grey",rust="bag-of-tricks-rust",tan="bag-of-tricks-tan"
const available=t=>devices(t).filter(a=>a.srd?.key?.startsWith("bag-of-tricks-"))
const broken=(actor,a)=>!a || !new EncounterSimulator({combatants:[actor]}).isActionAvailable(a,{},actor)

check("all 24 d8 outcomes match actual SRD RollTable UUIDs, including weak animals and large elk",async()=>{
    const {tables}=await readPacks(["tables"])
    const seen=new Set()
    for(const key of [grey,rust,tan]) {
        const id=item(key).system.description.value.match(/dnd5e\.tables\.RollTable\.(\w+)/)[1]
        const table=tables.find(t=>t._id===id)
        assert.equal(table.formula,"1d8")
        assert.equal(table.results.length,8)
        for (const result of table.results) {
            const [lo,hi]=result.range
            assert.equal(lo,hi)
            const c=activate(key,{roll:(lo-.5)/8})
            const {actor,state,action}=c
            const old=actor.concentration={id:"old"}
            const before=JSON.stringify(c.doc)
            assert.equal(available(actor).length,1)
            assert.equal(action.range,20)
            assert.ok(srdActionScore(c)>0)
            for(let i=0;i<5;i++) assert.ok(srdTargets(c).length)
            assert.equal(c.rolls(),0)
            assert.ok(c.use())
            assert.equal(c.rolls(),1)
            assert.equal(c.party().length,1)
            const [npc]=c.party(),p=profileFor(result.documentUuid)
            assert.equal(npc.summonProfile,p.key,key+" "+lo)
            assert.equal(npc.currentHP,p.hp)
            assert.ok(c.sim.distance(state,actor,npc)<=20)
            assert.equal(npc.firstTurnRound,state.round)
            assert.equal(npc.initiative,actor.initiative)
            assert.equal(actor.pools["uses:"+key],2)
            assert.equal(actor.actionSlotsRemaining,0)
            assert.ok(actor.concentration===old)
            assert.equal(JSON.stringify(c.doc),before)
            seen.add(npc.summonProfile)
        }
    }
    assert.equal(seen.size,24)
})

check("only the SRD item or its matching Main receipt works, and custom charges and copies stay separate",()=>{
    const purchased=prepared(grey)
    purchased.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"x",rowId:"r",sourceUuid:purchased._stats.compendiumSource}}}
    delete purchased._stats
    purchased.system.identifier="localized"
    purchased.name="Сумка"
    assert.equal(available(owner([purchased])).length,1)
    for (const patch of [d=>delete d._stats,d=>d._stats.compendiumSource="Compendium.other.items.Item."+d._id,
        d=>d.system.source.rules="2024",d=>d.system.identified=false,d=>d.system.magicAvailable=false,
        d=>d.system.quantity=0,d=>d.system.activities={},d=>d.system.activities.dnd5eactivity000.disabled=true,
        d=>d.system.uses.spent=3,d=>d.system.uses.max=0,d=>d.system.activities.dnd5eactivity000.type="attack",
        d=>d.system.activities.dnd5eactivity000.consumption.targets[0].value="0"]) {
        const doc=prepared(grey)
        patch(doc)
        const actor=owner([doc])
        assert.ok(broken(actor,available(actor)[0]),String(patch))
    }
    const a=prepared(grey),b=prepared(grey)
    b.id="other"
    a.system.uses.spent=1
    a.system.activities.dnd5eactivity000.consumption.targets[0].value="2"
    const c=activate(grey,{doc:a,others:[b]})
    assert.equal(available(c.actor).length,2)
    assert.ok(c.use())
    assert.equal(c.actor.pools["uses:"+a.id],0)
    const copy=available(c.actor).find(x=>x.sourceId==="other")
    assert.equal(c.actor.pools["uses:"+b.id] ?? copy.costs[0].remaining,3)
    c.next()
    assert.ok(!c.use())
    assert.ok(c.use(copy))
    assert.equal(c.actor.pools["uses:other"],2)
})

check("a point for the smallest form is required, then an inconvenient roll cannot be rerolled or forced",()=>{
    const blocked=activate(grey,{scene:{width:200,height:100,x:1},roll:.999})
    const before=structuredClone(blocked.actor.pools)
    assert.ok(!blocked.use())
    assert.equal(blocked.rolls(),0)
    assert.equal(blocked.actor.actionSlotsRemaining,1)
    assert.deepEqual(blocked.actor.pools,before)
    assert.equal(blocked.action.costs[0].remaining,3)
    const c=activate(grey,{scene:{width:300,height:100,x:2},roll:.999})
    c.action.srd.summonProfile="wolf"
    assert.ok(!c.use())
    assert.equal(c.rolls(),0)
    delete c.action.srd.summonProfile
    assert.ok(c.use())
    assert.equal(c.rolls(),1)
    assert.equal(c.party().length,0)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.pools["uses:"+grey],2)
    assert.ok(c.state.warnings.some(w=>w.includes("Giant Elk") || w.includes("гигантск")))
    const small=activate(grey,{scene:{width:300,height:100,x:2},roll:0})
    assert.ok(small.use())
    assert.equal(small.party()[0].summonProfile,"weasel")
})

check("the animal acts with its owner every round and a spent bonus or silence prevents a fresh order",()=>{
    const c=activate(rust,{roll:.999,scene:{x:10}})
    c.actor.bonusSpent=true
    assert.ok(c.use())
    const [first]=c.party()
    assert.ok(!first.srdCommand.ordered)
    c.next()
    c.actor.srdSilenced=true
    orderFollowers(c)
    assert.ok(!first.srdCommand.ordered && !c.actor.bonusSpent)
    delete c.actor.srdSilenced
    orderFollowers(c)
    assert.ok(first.srdCommand.ordered && c.actor.bonusSpent)
    assert.ok(c.use())
    const second=c.party()[1]
    assert.ok(!second.srdCommand.ordered)
    c.next()
    orderFollowers(c)
    assert.ok(second.srdCommand.ordered && c.actor.bonusSpent)
    assert.ok(c.use())
    c.next()
    assert.ok(!c.use())
    assert.equal(c.party().length,3)
    const last=c.party()[2]
    c.turn()
    assert.ok(last.srdCommand.ordered)
    for (const t of c.party()) {
        assert.equal(t.turns,1)
        c.turn(t)
        assert.equal(t.turns,1)
    }
    assert.ok(c.party().some(t=>t.damageDealt>0 || t.movementSpent>0))
    c.next()
    c.turn()
    assert.ok(!c.actor.bonusSpent)
    assert.ok(c.party().every(t=>t.turns===2))
    c.hit(first,first.currentHP)
    assert.ok(first.dead && !first.srdCommand && first.excluded)
    assert.equal(c.actor.srdFollowers.size,2)
})

check("an animal defends itself with no order and takes its own turn when its owner leaves",()=>{
    const c=activate(rust,{roll:.999})
    c.actor.bonusSpent=true
    assert.ok(c.use())
    const [t]=c.party()
    t.position={...c.foe.position,y:c.foe.position.y+1}
    // A second party member keeps the encounter running after the owner falls.
    const second=owner([])
    second.id="survivor"
    second.position={x:4,y:5}
    c.state.combatants.push(second)
    c.actor.engaged=false
    c.actor.dead=true
    c.actor.currentHP=0
    const original=t.actions.length
    c.turn(t)
    assert.equal(t.turns,1)
    assert.ok(Object.keys(t.actionUses).length || t.damageDealt>0)
    assert.equal(t.actions.length,original)
    c.foe.position={...c.foe.position,x:30}
    c.next()
    const p=structuredClone(t.position)
    c.turn(t)
    assert.equal(t.turns,2)
    assert.deepEqual(t.position,p)
})

check("series are reproducible and cannot import a fixed result or accept an animal from another bag",()=>{
    const c=activate(tan,{scene:{x:8}})
    c.foe.actions=[] // stationary target cannot kill the first animal during the turn-order check
    const sim=new EncounterSimulator({combatants:c.state.combatants,scene:c.state.scene,
        options:{seed:"bags",useInitiative:false,maxRounds:3,showDebugRun:true}})
    const before=JSON.stringify(sim.combatants)
    const results=Array.from({length:5},(_,i)=>sim.runOnce(i))
    const profiles=new Set()
    for(const [i,r] of results.entries()) {
        assert.ok(validResult(r,3,expectedParticipants(sim)))
        assert.equal(r.summons.length,3)
        assert.equal(r.summons.map(t=>t.turns).join(","),"3,2,1")
        for(const t of r.summons) profiles.add(t.summonProfile)
        assert.deepEqual(sim.runOnce(i),r)
    }
    assert.ok(profiles.size>1)
    assert.equal(JSON.stringify(sim.combatants),before)
    for (const mutate of [r=>Object.assign(r.summons[0],{summonProfile:"giant-elk",initialHP:profileFor("giant-elk").hp}),
        r=>r.summons[0].firstTurnRound++,r=>r.summons[0].initiative+=4,
        r=>r.party[0].resourceUses[c.doc.name]=0]) {
        const copy=structuredClone(results[0])
        mutate(copy)
        assert.ok(!validResult(copy,3,expectedParticipants(sim)),String(mutate))
    }
    c.action.srd.summonCount=8
    assert.throws(()=>readPreset(JSON.stringify({combatants:[c.actor,c.foe]}),true),/пресета/)
})

check("one bag order never preempts an urgent Healing Word when the attack action is still free",async()=>{
    const {fighter}=await import("./duel.mjs")
    const c=activate(grey,{others:[item("healing-word","spells")],klass:"druid",roll:0,scene:{x:8}})
    c.actor.spellSlots[1]={max:1,value:1}
    const fallen=fighter("fallen","party",[],{position:{x:1,y:2,elevation:0},currentHP:0})
    fallen.lifeState="unstable"
    fallen.engaged=true
    c.actor.bonusSpent=true
    assert.ok(c.use())
    const [prior]=c.party()
    c.state.combatants.push(fallen)
    c.state.world.setTokens(c.state.combatants)
    c.next()
    c.turn()
    assert.ok(fallen.currentHP>0)
    assert.equal(c.actor.spellSlots[1].value,0)
    assert.ok(!prior.srdCommand.ordered)
    assert.equal(c.party().length,2)
    assert.ok(!c.party()[1].srdCommand.ordered)
    c.next()
    c.turn()
    assert.ok(prior.srdCommand.ordered)
    assert.equal(c.party().filter(t=>t.srdCommand.ordered).length,1)
})

check("a bag and a giant insect share the same owner turn without sharing a concentration requirement",async()=>{
    const {fighter}=await import("./duel.mjs")
    const c=activate(grey,{others:[item("giant-insect","spells")],klass:"druid",scene:{x:12}})
    c.actor.spellSlots[4]={value:1,max:1}
    const wasp=fighter("wasp","party",[],{position:{x:2,y:3,elevation:0}})
    Object.assign(wasp.srd,{kind:"beast",species:"wasp"})
    wasp.engaged=true
    c.state.combatants.push(wasp)
    c.state.world.setTokens(c.state.combatants)
    const insect=c.actor.actions.find(a=>a.srd?.key==="giant-insect")
    assert.ok(insect && c.use(insect))
    assert.ok(wasp.srdCommand.ordered && !c.actor.bonusSpent)
    c.next()
    c.turn()
    const [animal]=c.party()
    assert.ok(c.actor.concentration && wasp.srdGiant)
    assert.equal(wasp.turns,1)
    assert.equal(animal.turns,1)
    assert.ok(animal.srdCommand.ordered)
    c.sim.endConcentration(c.state,c.actor)
    assert.ok(!wasp.srdGiant && !animal.dead && animal.srdCommand)
    c.next()
    c.turn()
    assert.equal(wasp.turns,1)
    assert.equal(animal.turns,2)
})

check("a previous general order lapses when its owner can no longer direct the animal",()=>{
    for(const condition of ["dead","gone"]) {
        const c=activate(rust,{roll:.999})
        const second=owner([])
        second.id="survivor"
        second.position={x:4,y:5}
        c.state.combatants.push(second)
        assert.ok(c.use())
        const [t]=c.party(),p=structuredClone(t.position)
        assert.ok(t.srdCommand.ordered)
        if (condition==="dead") {c.actor.dead=true;c.actor.currentHP=0}
        else c.actor.engaged=false
        c.foe.position={x:18,y:0}
        c.next()
        c.turn(c.actor)
        c.turn(t)
        assert.equal(t.turns,1)
        assert.ok(!t.srdCommand.ordered)
        assert.deepEqual(t.position,p)
    }
})

check("two items with identical names cannot claim one another's paid summons in a worker response",()=>{
    const a=prepared(grey),b=prepared(grey)
    b.id="other"
    const c=activate(grey,{doc:a,others:[b],scene:{x:8}})
    const sim=new EncounterSimulator({combatants:c.state.combatants,scene:c.state.scene,options:{seed:"copies",maxRounds:1}})
    const inputs=expectedParticipants(sim)
    const result=sim.runOnce(0)
    assert.ok(validResult(result,1,inputs))
    assert.equal(result.summons.length,1)
    const [animal]=result.summons
    const different=available(c.actor).find(x=>x.id!==animal.summonAction)
    assert.ok(different)
    animal.summonAction=different.id
    assert.ok(!validResult(result,1,inputs))
})

check("missing paid groups cannot be accepted even if the remaining animals are internally consistent",()=>{
    const c=activate(grey,{scene:{x:7}})
    c.foe.actions=[]
    const sim=new EncounterSimulator({combatants:c.state.combatants,scene:c.state.scene,options:{seed:"two",maxRounds:2,useInitiative:false}})
    const inputs=expectedParticipants(sim),result=sim.runOnce(0)
    assert.equal(result.summons.length,2)
    assert.ok(validResult(result,2,inputs))
    for(const mutate of [r=>r.summons.pop(),r=>r.summons.shift(),r=>delete r.summons,
        r=>delete r.party[0].summonCosts,r=>r.party[0].summonCosts["uses:"+grey]++]) {
        const copy=structuredClone(result)
        mutate(copy)
        assert.ok(!validResult(copy,2,inputs),String(mutate))
    }
})

check("paid throws without space remain verifiable, including a later successful throw",()=>{
    const c=activate(grey,{scene:{width:300,height:100,x:2}})
    c.foe.actions=[]
    const sim=new EncounterSimulator({combatants:c.state.combatants,scene:c.state.scene,options:{seed:"narrow",maxRounds:2,useInitiative:false}})
    const inputs=expectedParticipants(sim)
    let both=false,miss=false
    for(let i=0;i<40;i++) {
        const result=sim.runOnce(i)
        assert.ok(validResult(result,2,inputs),"seed "+i)
        if (!result.summons?.length && result.party[0].summonCosts?.["uses:"+grey]===2) miss=true
        if (result.summons?.length && result.summons[0].summonedRound===2) both=true
        if (both && miss) break
    }
    assert.ok(miss && both)
})
