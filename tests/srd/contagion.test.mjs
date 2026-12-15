import test from "node:test"
import assert from "node:assert/strict"
import {setup} from "./duel.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {effect,detach,has} from "../../scripts/srd/core.mjs"
import {resolveSrdAction,srdTargets,srdEvent} from "../../scripts/srd/effects.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {treatmentsFor,treat} from "../../scripts/srd/restoration.mjs"

function prepare(choice,foe=[]) {
    const c=setup(["contagion"],foe)
    c.state.options.showDebugRun=true
    c.state.srdTurn=1
    c.roller=new DiceRoller(()=>.7)
    if (choice!==undefined) c.action.srd.disease=choice
    c.cast=()=>resolveSrdAction(c)
    c.end=(success=false)=>{
        c.state.srdTurn++
        srdEvent({...c,actor:c.target,roller:new DiceRoller(()=>success ? .9 : .1)},"end")
    }
    c.finish=()=>{for(let i=0;i<3;i++)c.end()}
    c.entry=()=>effect(c.target,"contagion")
    c.testDamage=(type="fire")=>c.sim.finalizeRolledTypedDamage(c.state,c.target,[{amount:7,type}]).total
    return c
}

test("a hit poisons on contact and waits for exactly three failed saves with no early vulnerability or extra price",()=>{
    const c=prepare()
    const {target,actor}=c
    assert.ok(c.cast())
    assert.equal(actor.spellSlots[5].value,1)
    assert.equal(target.currentHP,120)
    assert.ok(has(target,"poisoned"))
    assert.equal(c.entry().remaining,100800)
    assert.equal(c.testDamage(),7)
    assert.equal(srdTargets(c).length,0)
    assert.equal(c.cast(),false)
    for (const pass of [false,true,true,false]) c.end(pass)
    assert.equal(c.entry().successes,2)
    assert.equal(c.entry().failures,2)
    assert.ok(has(target,"poisoned"))
    assert.equal(c.testDamage(),7)
    c.end(false)
    assert.ok(!has(target,"poisoned"))
    assert.equal(c.entry().disease,"flesh-rot")
    assert.equal(c.testDamage(),14)
    assert.equal(c.testDamage("slashing"),14)
    assert.equal(c.entry().remaining,100800)
    c.end(true)
    assert.equal(c.entry().successes,2)
    assert.equal(c.entry().failures,3)
    assert.equal(actor.spellSlots[5].value,1)
    assert.ok(!actor.concentration)
    assert.ok(c.state.events.some(e=>e.name?.includes("Гниение плоти") && e.targetId===target.id))
    c.entry().remaining=1
    c.state.srdTurn++
    srdEvent({...c,actor:target},"start")
    assert.equal(c.entry(),undefined)
    assert.equal(c.testDamage(),7)
})

test("a third success removes only this casting's poison and the replay reports the recovery",()=>{
    const c=prepare("slimy-doom")
    const old={id:"poisoned",sourceCombatantId:"independent",sourceActionId:"a"}
    c.target.conditions.push(old)
    assert.ok(c.cast())
    assert.equal(c.target.conditions.length,2)
    for(const pass of [true,false,true,false,true])c.end(pass)
    assert.deepEqual(c.target.conditions,[old])
    assert.ok(!c.entry() && !c.target.srdDisease)
    assert.equal(c.testDamage(),7)
    assert.ok(c.state.events.some(e=>/выздоровление/i.test(e.name) && e.targetId===c.target.id))
})

test("a miss, disadvantage, shield or a blocked target pay only the actual legal spell attempts",()=>{
    const c=prepare()
    c.actor.conditions.push({id:"poisoned"})
    let mode
    c.roller.d20Result=m=>{mode=m;return {value:1,rolls:[1,15]}}
    assert.ok(c.cast())
    assert.ok(mode.disadvantage)
    assert.ok(!c.entry())
    assert.equal(c.actor.spellSlots[5].value,1)
    const w=prepare(undefined,["shield"])
    w.roller=new DiceRoller(()=>.25)
    assert.ok(w.cast())
    assert.equal(w.actor.spellSlots[5].value,1)
    assert.equal(w.target.spellSlots[1].value,1)
    assert.equal(w.target.reactionAvailable,false)
    assert.ok(!w.entry())
    for(const off of [c=>c.target.position.x=8,c=>c.target.conditionImmunities.push("poisoned"),
        c=>c.action.srd.disease="unknown",c=>c.action.srd.disease="toString"]) {
        const d=prepare()
        off(d)
        assert.equal(d.cast(),false,String(off))
        assert.equal(d.actor.spellSlots[5].value,2)
    }
})

test("cleansing poison ends incubation, a disease cure works in either phase and a single source costs five points",()=>{
    for (const advanced of [true,false]) {
        const c=prepare()
        assert.ok(c.cast())
        if (advanced)c.finish()
        assert.equal(treatmentsFor(c.target,"lay-on-hands").length,1)
        assert.equal(treatmentsFor(c.target,"protection-from-poison").length,advanced?0:1)
        const medicine=advanced ? "heal" : "protection-from-poison"
        treat(c,c.target,treatmentsFor(c.target,medicine))
        assert.equal(c.entry(),undefined)
        assert.ok(!has(c.target,"poisoned"))
        assert.equal(c.testDamage(),7)
        c.finish()
        assert.equal(c.testDamage(),7)
    }
    const c=setup(["lay-on-hands"],["contagion"])
    const action=c.target.actions.find(a=>a.srd?.key==="contagion")
    assert.ok(resolveSrdAction({...c,actor:c.target,action,roller:new DiceRoller(()=>.7)}))
    const pool=c.actor.pools["uses:lay-on-hands"]
    assert.ok(resolveSrdAction(c))
    assert.equal(pool-c.actor.pools["uses:lay-on-hands"],5)
})

test("all six manual choices only penalize the intended rolls and respect the disabled advantage option",()=>{
    for(const [disease,ability] of [["filth-fever","str"],["seizure","dex"],["slimy-doom","con"],
        ["mindfire","int"],["blinding-sickness","wis"],["flesh-rot","cha"]]) {
        const c=prepare(disease)
        assert.ok(c.cast())
        c.finish()
        const t=c.target
        assert.equal(c.entry().disease,disease)
        assert.equal(has(t,"blinded"),ability==="wis")
        assert.equal(c.testDamage(),ability==="cha"?14:7)
        const weapon=k=>({tags:["weaponAttack","melee",k],attackBonus:2})
        const odds=k=>c.sim.estimatedAttackChance(c.state,t,c.actor,weapon(k),false)
        for (const k of ["str","dex","con","int","wis","cha"]) {
            assert.equal(!!checkMode(c,t,k).disadvantage,k===ability,disease+" check "+k)
            assert.equal(!!c.sim.saveRollMode(t,k,c.state).disadvantage,k===ability && ability!=="cha",disease+" save "+k)
        }
        if (ability==="str" || ability==="dex") {
            assert.equal(odds(ability),.25)
            assert.equal(odds(ability==="dex"?"str":"dex"),.5)
            t.advantage=true
            assert.equal(odds(ability),.5)
        }
        c.state.options.useAdvantage=false
        assert.ok(!checkMode(c,t,ability).disadvantage)
        assert.ok(!c.sim.saveRollMode(t,ability,c.state).disadvantage)
        assert.equal(odds(ability),.5)
        detach(c,c.entry())
        assert.ok(!t.srdDisease && !has(t,"poisoned") && !has(t,"blinded"))
    }
})

test("Mindfire blocks reactions and runs Confusion once per turn until treatment",()=>{
    const c=prepare("mindfire")
    assert.ok(c.cast())
    c.finish()
    const t=c.target
    assert.equal(t.reactionAvailable,false)
    let count=0
    c.state.turn={...c,actor:t}
    c.roller.die=n=>{if(n===10)count++;return 4}
    t.actionSlotsRemaining=1
    t.reactionAvailable=true
    srdEvent({...c,actor:t},"start")
    assert.equal(count,1)
    assert.equal(t.actionSlotsRemaining,0)
    assert.equal(t.reactionAvailable,false)
    treat(c,t,treatmentsFor(t,"lesser-restoration"))
    assert.equal(t.reactionAvailable,true)
    assert.equal(c.entry(),undefined)
})

test("Slimy Doom only stuns after actual damage, refreshes to the end of the next turn and never outlasts the source",()=>{
    const c=prepare("slimy-doom")
    assert.ok(c.cast())
    c.finish()
    const t=c.target
    const damage=value=>c.sim.applyDamage(c.state,c.actor,t,{type:"damage",tags:[],damageType:"fire"},value,c.roundStats,{roller:c.roller})
    damage(0)
    assert.equal(has(t,"stunned"),false)
    damage(3)
    assert.ok(has(t,"stunned"))
    srdEvent({...c,actor:t},"end")
    assert.ok(has(t,"stunned"))
    c.state.srdTurn++
    damage(2)
    assert.equal(t.conditions.filter(x=>x.id==="stunned").length,1)
    srdEvent({...c,actor:t},"end")
    assert.ok(has(t,"stunned"))
    c.end()
    assert.equal(has(t,"stunned"),false)
    damage(4)
    assert.ok(has(t,"stunned"))
    treat(c,t,treatmentsFor(t,"heal"))
    assert.equal(has(t,"stunned"),false)
    assert.ok(!c.entry())
})

test("the automatic choice avoids wasting vulnerability and the visible replay names the alternative",()=>{
    const c=prepare()
    c.target.vulnerabilities="acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ")
    assert.ok(c.cast())
    c.finish()
    assert.equal(c.entry().disease,"slimy-doom")
    assert.ok(c.state.events.some(e=>e.name?.includes("Склизкая смерть")))
})

test("only an identified 2014 periapt of health protects against disease without attunement and temporarily merges",async t=>{
    const {readPacks,packDirectory}=await import("../heroes/srd-fixture.mjs")
    const {existsSync}=await import("node:fs")
    if (!existsSync(packDirectory))return t.skip("Нет установленного пака")
    const {items}=await readPacks(["items"])
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const source=items.find(i=>i.system.identifier==="periapt-of-health")
    const necklace=()=>({...structuredClone(source),id:"periapt",_stats:{compendiumSource:"Compendium.dnd5e.items.Item."+source._id},
        system:{...source.system,identified:true,quantity:1,attuned:false,equipped:true}})
    for(const purchase of [false,true]) {
        const gear=necklace()
        if(purchase){
            gear.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"x",rowId:"r",sourceUuid:gear._stats.compendiumSource}}}
            delete gear._stats
        }
        const c=prepare(undefined,[gear])
        assert.equal(c.cast(),false)
        assert.equal(c.actor.spellSlots[5].value,2)
        assert.equal(c.target.abilityMods.con,2)
        const form={...c,key:"polymorph",action:{id:"shape",name:"Shape",spellLevel:4,tags:["spell"],srd:{key:"polymorph"}},rule:{rounds:10}}
        assert.ok(transform(form,c.target))
        assert.ok(srdTargets(c).includes(c.target))
        detach(c,effect(c.target,"polymorph"))
        assert.equal(c.cast(),false)
    }
    for(const off of [d=>delete d._stats,d=>d.system.equipped=false,d=>d.system.magicAvailable=false,d=>d.system.quantity=0,
        d=>d.system.identified=false,d=>d.system.source={rules:"2024"}]){
        const gear=necklace()
        off(gear)
        const c=prepare(undefined,[gear])
        assert.ok(c.cast(),String(off))
        assert.ok(has(c.target,"poisoned"))
    }
})

test("the real spell probe rejects early vulnerability and cannot pass on an inert effect marker",async()=>{
    const {testEncounter,snapshot,outcomes,expectedOutcome,trigger}=await import("../../tools/combat-spell-checks.mjs")
    const {actor,action}=prepare()
    const c=testEncounter(actor,action,"contagion"),before=snapshot(c),row={}
    assert.equal(expectedOutcome("contagion"),"effect")
    assert.ok(trigger(c,[],row))
    assert.equal(row.turns,4)
    assert.equal(effect(c.target,"contagion").failures,3)
    assert.ok(outcomes(c,before).includes("effect"))
    c.target.activeEffects.find(e=>e.kind==="contagion").vulnerabilities=[]
    assert.ok(!outcomes(c,before).includes("effect"))
    const d=prepare(),ctx=testEncounter(d.actor,d.action,"contagion")
    const run=ctx.sim.resolveTurnAction.bind(ctx.sim)
    ctx.sim.resolveTurnAction=(...args)=>{
        const ok=run(...args)
        ctx.target.activeEffects.find(e=>e.kind==="contagion").vulnerabilities=["fire"]
        return ok
    }
    assert.equal(trigger(ctx,[],{}),false)
})

test("a failed Dispel Magic cannot retry against the stun inflicted by Slimy Doom",async()=>{
    const {fighter}=await import("./duel.mjs")
    const c=prepare("slimy-doom")
    assert.ok(c.cast())
    c.finish()
    c.sim.applyDamage(c.state,c.actor,c.target,{type:"damage",tags:[],damageType:"fire"},4,c.roundStats,{roller:c.roller})
    const actor=fighter("ally","enemy",["dispel-magic"])
    actor.position={x:3,y:1}
    c.state.combatants.push(actor)
    const action=actor.actions.find(a=>a.srd?.key==="dispel-magic")
    const attempt=()=>resolveSrdAction({...c,actor,action})
    let rolls=0
    c.roller.d20=()=>++rolls===1 ? 1 : 20
    assert.ok(attempt())
    assert.equal(rolls,1)
    assert.ok(c.entry() && has(c.target,"stunned"))
    assert.ok(attempt())
    assert.equal(rolls,2)
    assert.ok(!c.entry() && !has(c.target,"stunned"))
})
