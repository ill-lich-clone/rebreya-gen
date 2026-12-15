import test from "node:test"
import assert from "node:assert/strict"
import {setup,fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {checkMode,escapeDC} from "../../scripts/srd/checks.mjs"
import {effect,attach} from "../../scripts/srd/core.mjs"
import {impact,settleFalls} from "../../scripts/srd/falling.mjs"
import {srdEvent,srdTargets,applySrdFeatures} from "../../scripts/srd/effects.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {offerTemporaryHP} from "../../scripts/combat/temporary-hp.mjs"

const key="enhance-ability", abilities=["str","dex","con","int","wis","cha"]
function trial(ability,{extra=[],spells=[],slot=2}={}) {
    const c=setup([key,...spells],[],extra)
    const {actor,state,sim,action,roller,roundStats}=c
    if (ability!==undefined) action.srd.ability=ability
    for(const [i,s] of Object.entries(actor.spellSlots)) if (Number(i)<slot && Number(i)>=2) s.value=0
    actor.actionSlotsRemaining=1
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    const end=()=>sim.endConcentration(state,actor)
    return {...c,event:srdEvent,cast,end}
}

for(const ability of abilities) test("Enhance Ability changes only "+ability+" checks, not saves or attacks",()=>{
    const c=trial(ability)
    const {actor,state,target,sim}=c
    const totals=structuredClone(actor.abilityMods)
    assert.ok(c.cast())
    const e=effect(actor,key)
    assert.equal(e?.ability,ability)
    assert.equal(e.remaining,600)
    assert.equal(actor.spellSlots[2].value,1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.tempHP,ability==="con" ? 4 : 0)
    for (const a of abilities) {
        assert.equal(checkMode(c,actor,a).advantage,a===ability)
        assert.ok(!sim.saveRollMode(actor,a,state).advantage)
    }
    const {roller}=c
    let mode
    const roll=roller.d20Result.bind(roller)
    roller.d20Result=m=>{mode=m;return roll(m)}
    sim.resolveAttackDamage(state,actor,target,attack(),roller,c.roundStats)
    assert.ok(!mode.advantage)
    assert.deepEqual(actor.abilityMods,totals)
    c.end()
    assert.ok(!effect(actor,key) && !checkMode(c,actor,ability).advantage)
    assert.equal(actor.tempHP,0)
})

test("the default Bear's Endurance preserves better temporary HP and grants no concentration bonus",()=>{
    const c=trial()
    assert.ok(c.cast() && c.actor.tempHP===4)
    let mode
    c.roller.d20=m=>{mode=m;return 20}
    c.sim.rollConcentration(c.state,c.actor,15,c.roller)
    assert.ok(!mode.advantage)
    offerTemporaryHP(c.actor,10,{id:"shield"})
    c.end()
    assert.equal(c.actor.tempHP,10)
    const b=trial("con")
    offerTemporaryHP(b.actor,11,{id:"shield"})
    assert.ok(b.cast())
    b.end()
    assert.equal(b.actor.tempHP,11)
})

test("the same choice is used on every target of a higher slot and temporary HP are rolled separately",()=>{
    const allies=[fighter("one","party"),fighter("two","party")]
    const c=trial("cha",{extra:allies,slot:4})
    assert.ok(c.cast())
    for(const t of [c.actor,...allies]) {
        assert.equal(effect(t,key)?.ability,"cha")
        assert.ok(checkMode(c,t,"cha").advantage && !t.tempHP)
    }
    assert.equal(c.actor.spellSlots[4].value,1)
    c.end()
    const f=fighter("other","party")
    const b=trial("con",{extra:[f],slot:3})
    const invokes=[]
    b.roller.roll=expr=>{invokes.push(expr);return invokes.length+3}
    assert.ok(b.cast())
    assert.deepEqual(invokes,["2d6","2d6"])
    assert.deepEqual([b.actor.tempHP,f.tempHP],[4,5])
})

test("the AI helps a grabbed ally with the stronger of Acrobatics and Athletics, and prefers Strength for a web",()=>{
    for (const escape of ["grapple","web"]) {
        const ally=fighter("ally","party")
        const c=trial(undefined,{extra:[ally]})
        const condition=escape==="web"?"restrained":"grappled"
        ally.conditions.push({id:condition})
        attach({...c,actor:c.target,action:{id:"snare",saveDC:14,tags:[]}},ally,escape==="web" ?
            {key:"monster-web",escape:"str",condition} : {key:"grapple",condition})
        assert.ok(srdTargets(c)[0]===ally)
        assert.ok(c.cast())
        assert.equal(effect(ally,key)?.ability,escape==="web"?"str":"dex")
        if (escape==="grapple") {
            let mode
            c.roller.d20=m=>{mode=m;return 17}
            assert.ok(escapeDC(c,ally,10,c.target) && mode.advantage)
        }
        assert.ok(!ally.tempHP && !effect(c.actor,key))
        assert.equal(c.action.srd.ability,undefined)
    }
})

test("Owl's Wisdom applies once to passive Perception and cancels a single disadvantage",()=>{
    const c=trial("wis")
    const {actor,target,sim,state}=c
    const read=()=>sim.perception(actor,target,state.options)
    const before=read()
    assert.ok(c.cast() && read()===before+5)
    actor.srd.monster={keen:{smell:true}}
    assert.equal(read(),before+5)
    actor.srdEffects.push({actorId:"else",key:"enthrall"})
    assert.equal(read(),before)
    state.options.useAdvantage=false
    assert.equal(read(),before)
})

test("Cat's Grace prevents up to 20 feet of falling damage, no Feather Fall reaction is spent for safe landings",()=>{
    const c=trial("dex",{spells:["feather-fall"]})
    assert.ok(c.cast())
    const {actor}=c
    actor.position.elevation=20
    settleFalls(c,[{victim:actor,floor:0}])
    assert.equal(actor.position.elevation,0)
    assert.equal(actor.currentHP,actor.maxHP)
    assert.equal(actor.spellSlots[1].value,2)
    assert.ok(actor.reactionAvailable)
    impact(c,actor,21)
    assert.ok(actor.currentHP<actor.maxHP)
    const b=trial("dex")
    assert.ok(b.cast())
    b.actor.conditions.push({id:"incapacitated"})
    impact(b,b.actor,20)
    assert.ok(b.actor.currentHP<b.actor.maxHP)
})

test("Bull's Strength uses the imported load without changing Strength or guessing missing weight",()=>{
    const carrier=(value,max,explicit=false)=>{
        const t=fighter("loaded","party")
        applySrdFeatures(t,{type:"character",statuses:new Set(explicit?["exceedingCarryingCapacity"]:[]),items:[],
            system:{attributes:{encumbrance:{value,max}}}},{CombatActionModel})
        return t
    }
    for(const [load,max,allowed] of [[200,100,true],[201,100,false],[undefined,100,false],[120,undefined,false]]) {
        const t=carrier(load,max,true)
        const c=trial("str",{spells:["dimension-door"]})
        const {actor,state,sim}=c
        const old=actor.srd.strength
        actor.srd={...actor.srd,overCapacity:t.srd.overCapacity,load:t.srd.load,carryingCapacity:t.srd.carryingCapacity}
        const action=actor.actions.find(a=>a.srd?.key==="dimension-door")
        action.srd.destination={x:9,y:1}
        const canTake=()=>srdTargets({...c,action}).length>0
        assert.ok(!canTake())
        assert.ok(c.cast())
        assert.equal(canTake(),allowed)
        assert.equal(actor.srd.strength,old)
        sim.endConcentration(state,actor)
        assert.ok(!canTake())
    }
})

test("an unknown ability cannot invalidate existing concentration or spend a slot",()=>{
    const c=trial("__proto__")
    c.actor.concentration={id:"old"}
    assert.equal(c.cast(),false)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.spellSlots[2].value,2)
    assert.equal(c.actor.concentration.id,"old")
})

test("Bull's Strength affects the passenger check only while the effect is present",async()=>{
    const {verticalScene}=await import("./vertical-scene.mjs")
    const ally=fighter("ally","party")
    ally.position={x:2,y:2,levelId:"base",elevation:0}
    ally.engaged=true
    Object.assign(ally.srd,{overCapacity:true,load:155,carryingCapacity:120})
    const c=verticalScene([key,"dimension-door"],{extra:[ally]})
    const {actor,action,state,sim}=c
    actor.actionSlotsRemaining=1
    const transfer=actor.actions.find(a=>a.srd?.key==="dimension-door")
    transfer.srd.destination={...actor.position,x:18}
    transfer.srd.passengerId=ally.id
    const permitted=()=>srdTargets({...c,action:transfer}).length>0
    assert.ok(!permitted())
    assert.ok(sim.resolveTurnAction(state,actor,action,c.roller,c.roundStats))
    assert.equal(effect(ally,key)?.ability,"str")
    assert.ok(permitted())
    sim.endConcentration(state,actor)
    assert.ok(!permitted())
})

test("the AI chooses the useful ability at resolution without rewriting the action or rolling while planning",()=>{
    const ally=fighter("grappled","party")
    ally.conditions.push({id:"grappled"})
    const c=trial(undefined,{extra:[ally]})
    let dice=0
    c.roller.roll=()=>{++dice;return 9}
    const decision=c.sim.chooseAction(c.state,c.actor)
    assert.equal(decision?.srd?.key,key)
    assert.equal(dice,0)
    assert.ok(c.cast())
    assert.equal(effect(ally,key)?.ability,"dex")
    assert.equal(dice,0)
    assert.ok(!c.action.srd.ability && !c.actor.tempHP)
})

test("Cat's Grace and an unprotected companion can fall together without protecting a third person for free",()=>{
    const other=fighter("other","party")
    const c=trial("dex",{extra:[other],spells:["feather-fall"]})
    assert.ok(c.cast() && effect(c.actor,key)?.ability==="dex")
    c.actor.position.elevation=other.position.elevation=20
    settleFalls(c,[c.actor,other].map(victim=>({victim,floor:0})))
    assert.equal(c.actor.spellSlots[1].value,1)
    assert.equal(other.currentHP,other.maxHP)
    assert.equal(c.actor.currentHP,c.actor.maxHP)
    c.end()
    impact(c,c.actor,20)
    assert.ok(c.actor.currentHP<c.actor.maxHP)
})

test("missing a turn alone does not incapacitate a creature protected by Cat's Grace",()=>{
    const c=trial("dex")
    assert.ok(c.cast())
    c.actor.activeEffects.push({kind:"skip-turn"})
    impact(c,c.actor,20)
    assert.equal(c.actor.currentHP,c.actor.maxHP)
    c.actor.conditions.push({id:"paralyzed"})
    impact(c,c.actor,20)
    assert.ok(c.actor.currentHP<c.actor.maxHP)
})

test("a harmless drop, including from a raised floor, saves Feather Fall for the next ten feet",()=>{
    const c=trial(undefined,{spells:["feather-fall"]})
    const {actor}=c
    actor.position.elevation=15
    const drop=floor=>settleFalls(c,[{victim:actor,floor}])
    drop(10)
    assert.equal(actor.position.elevation,10)
    assert.equal(actor.spellSlots[1].value,2)
    assert.ok(actor.reactionAvailable)
    drop(0)
    assert.equal(actor.currentHP,actor.maxHP)
    assert.equal(actor.spellSlots[1].value,1)
    assert.ok(!actor.reactionAvailable)
})
