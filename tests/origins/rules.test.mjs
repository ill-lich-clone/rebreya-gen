import test from "node:test"
import assert from "node:assert/strict"

import {context,add,rule,strike} from "./fixture.mjs"
import {fighter} from "../srd/duel.mjs"
import {check,checkMode} from "../../scripts/srd/checks.mjs"

function save(c,ability,action,repeatCondition){
    const mode={}
    c.event(c,"saveMode",{mode,ability,action,repeatCondition,caster:c.target})
    return !!mode.advantage
}
test("targeted save advantages require the right condition, ability, spell and toggles",()=>{
    const c=context(rule("mental-discipline",{conditions:["charmed","frightened"]}),
        rule("gnome-cunning",{spellsOnly:true}),rule("death-advantage"))
    assert.equal(save(c,"wis",{conditionPayload:{id:"charmed"}}),true)
    assert.equal(save(c,"wis",{},"frightened"),true)
    assert.equal(save(c,"dex",{tags:["spell"]}),false)
    assert.equal(save(c,"int",{srd:{magical:true}}),false)
    assert.equal(save(c,"int",{tags:["spell"]}),true)
    assert.equal(save(c,"death"),true)
    add(c.actor,rule("magic-resistance",{spellsOnly:false}),rule("save-advantage",{abilities:["str"]}))
    assert.equal(save(c,"dex",{srd:{magical:true}}),true)
    assert.equal(save(c,"str",{}),true)
    c.state.options.useAdvantage=false
    assert.equal(save(c,"death"),false)
    assert.equal(save(c,"int",{tags:["spell"]}),false)
})
test("lucky footwork requires a failed Dex save, reaction, movement and a salvageable margin",()=>{
    const c=context(rule("lucky-footwork",{die:4}))
    const result={}
    const fail=(ability,dc)=>c.event(c,"saveFailed",{ability,mode:{},roll:10,bonus:2,dc,result})
    assert.ok(!fail("wis",13) && !fail("dex",17))
    assert.equal(c.actor.reactionAvailable,true)
    c.roll(.55)
    assert.equal(fail("dex",15),true)
    assert.equal(c.actor.reactionAvailable,false)
    assert.equal(result.total,15)
    assert.ok(!fail("dex",13))
})
test("appearance and allies decide Saving Face, with a shared charge for attack, save and skill check",()=>{
    const c=context(rule("saving-face",{uses:1,cap:5}))
    const fail=()=>c.event(c,"saveFailed",{ability:"cha",mode:{},roll:8,bonus:1,dc:10})
    assert.ok(!fail())
    assert.equal(c.actor.pools["origin:saving-face"],1)
    c.state.combatants.push(fighter("friend","party"))
    assert.ok(fail())
    assert.equal(c.actor.pools["origin:saving-face"],0)
    assert.ok(!fail())
})
test("skill bonus dice and advantage only apply to the matching checks",()=>{
    const c=context(rule("expertise-die",{skills:["inv"],die:4}),rule("skill-advantage",{skills:["ath"]}),
        rule("ability-check",{ability:"wis",bonus:1}))
    assert.equal(checkMode(c,c.actor,"str",{skill:"ath"}).advantage,true)
    assert.equal(checkMode(c,c.actor,"dex",{skill:"acr"}).advantage,false)
    c.roll(.5)
    assert.equal(check(c,c.actor,"int",10,{total:0,skill:"inv"}),14)
    assert.equal(check(c,c.actor,"int",10,{total:0,skill:"arc"}),11)
    assert.equal(check(c,c.actor,"wis",10,{total:0}),12)
})
test("Goliath absorbs proficiency once per hit. Conditional and typed armor does not reduce unrelated damage",()=>{
    const c=context(rule("absorb",{amount:"pb"}))
    c.hurt(10)
    assert.equal(c.actor.currentHP,113)
    c.hurt(2)
    // В БЕТА поглощение само по себе оставляет минимум 1 урона.
    assert.equal(c.actor.currentHP,112)
    const d=context(rule("absorb",{amount:"pb",damage:["bludgeoning","slashing"],armor:"heavy"}))
    d.hurt(10)
    d.actor.srd.origins.armor="heavy"
    d.hurt(10)
    d.hurt(10,strike({damageType:"fire"}))
    assert.equal(d.actor.currentHP,93)
})
test("Stone's Endurance spends on real damage once per reaction and keeps the correct per-origin die",()=>{
    const c=context(rule("stone-endurance",{uses:1,die:12,ability:"con"}))
    c.roll(.5)
    c.hurt(0)
    assert.equal(c.actor.pools["origin:stone-endurance"],1)
    c.hurt(15)
    assert.equal(c.actor.currentHP,114)
    assert.equal(c.actor.reactionAvailable,false)
    c.hurt(15)
    assert.equal(c.actor.currentHP,99)
    assert.equal(c.actor.pools["origin:stone-endurance"],0)
})
test("Rebreya orc survives once with twice level, sees an ally die to refresh it, never survives massive damage",()=>{
    const c=context(rule("reb-endurance",{amount:"2level",onAllyDeath:true,uses:1}))
    c.hurt(120)
    assert.equal(c.actor.currentHP,10)
    assert.equal(c.actor.pools["origin:reb-endurance"],0)
    const ally=fighter("other","party")
    c.state.combatants.push(ally)
    c.event({...c,actor:ally},"drop")
    assert.equal(c.actor.pools["origin:reb-endurance"],0)
    ally.currentHP=0
    ally.dead=true
    c.event({...c,actor:ally},"drop")
    assert.equal(c.actor.pools["origin:reb-endurance"],1)
    c.hurt(10)
    assert.equal(c.actor.currentHP,10)
    const m=context(rule("reb-endurance",{amount:"2level",uses:1}))
    m.hurt(240)
    assert.equal(m.actor.currentHP,0)
})
test("surprise attack uses distinct book conditions, one minute immunity belongs to the target",()=>{
    const parts=c=>c.event(c,"attack",{target:c.target,action:c.action,attackPart:c.action}).map(p=>p.formula)
    const c=context(rule("surprise-attack",{mode:"once-per-target",dice:"2d6"}))
    assert.deepEqual(parts(c),["2d6"])
    assert.deepEqual(parts(c),[])
    c.target.turns=1
    c.state.round=11
    assert.deepEqual(parts(c),[])
    const v=context(rule("surprise-attack",{mode:"surprised",dice:"2d6"}))
    assert.deepEqual(parts(v),[])
    v.target.conditions.push({id:"surprised"})
    assert.deepEqual(parts(v),["2d6"])
    assert.deepEqual(parts(v),[])
    const a=context(rule("surprise-attack",{mode:"before-turn",dice:"2d6"}))
    assert.deepEqual(parts(a),["2d6"])
    assert.deepEqual(parts(a),["2d6"])
    a.target.turns++
    assert.deepEqual(parts(a),[])
})
test("critical dice are rolled once and apply only to weapon attacks",()=>{
    const c=context(rule("critical-dice",{count:1}))
    c.roll(.5)
    const parts=(critical,action=c.action)=>c.event({...c,action},"attack",{critical,action,attackPart:action,target:c.target})
    assert.deepEqual(parts(false),[])
    assert.equal(parts(true)[0].formula,"4")
    assert.deepEqual(parts(true,strike({tags:["spell"]})),[])
})

test("a five-foot stand respects remaining speed and the shell trait alone gives no cheaper rise",()=>{
    for(const [entry,spent,ok,left] of [[{cost:5},25,true,30],[{cost:5},26,false,26],[{},0,true,15]]){
        const {actor,state,sim}=context(rule("rise-safe",entry))
        actor.conditions=[{id:"prone"}]
        actor.movementSpent=spent
        assert.equal(sim.standUp(state,actor),ok)
        assert.equal(actor.movementSpent,left)
    }
})
test("long limbs only add reach on the owner's turn",()=>{
    const c=context()
    c.actor.actions=[strike({reach:10,srd:{turnReach:5}})]
    c.target.position.x=3
    assert.ok(!c.sim.reactionAttack(c.state,c.actor,c.target))
    c.target.position.x=2
    assert.ok(c.sim.reactionAttack(c.state,c.actor,c.target))
})
test("mobile protects against the attacked creature even on a miss, ends with this turn",()=>{
    const c=context(rule("mobile",{bonus:10}))
    c.roll(0)
    assert.ok(c.sim.reactionAttack(c.state,c.target,c.actor))
    c.attempt()
    assert.equal(c.target.currentHP,c.target.maxHP)
    assert.ok(!c.sim.reactionAttack(c.state,c.target,c.actor))
    assert.ok(c.sim.reactionAttack(c.state,c.target,{...c.actor,id:"another"}))
    c.state.srdTurn++
    assert.ok(c.sim.reactionAttack(c.state,c.target,c.actor))
})
test("forecasts include innate saves without paying. Chromatic reaction halves only an eligible type",()=>{
    const c=context(rule("save-advantage",{abilities:["dex"]}),rule("chromatic-reaction",{types:["fire"],uses:1}))
    assert.equal(c.sim.saveRollMode(c.actor,"dex",c.state).advantage,true)
    const details={action:strike({damageType:"slashing"}),target:c.actor,parts:[
        {type:"slashing",adjusted:9},{type:"fire",adjusted:7}],damage:16}
    const received=c.event({...c,actor:c.target},"beforeDamage",details)
    assert.equal(received,12)
    assert.equal(c.actor.pools["origin:chromatic-reaction"],0)
    assert.equal(c.actor.reactionAvailable,false)
})
test("before-roll advantage never pays twice or while disabled and works on offense and defense",()=>{
    const c=context(rule("human-determination",{uses:2}),rule("luck-points",{uses:1}))
    const seen=[]
    const d20=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=mode=>{seen.push([!!mode?.advantage,!!mode?.disadvantage]);return d20(mode)}
    c.attempt()
    assert.deepEqual(seen[0],[true,false])
    const pools=c.actor.pools
    assert.equal(pools["origin:human-determination"],1)
    assert.equal(pools["origin:luck-points"],1)
    c.actor.advantage=true
    c.attempt()
    assert.equal(pools["origin:human-determination"],1)
    c.state.options.useAdvantage=false
    check(c,c.actor,"wis",20)
    assert.equal(pools["origin:human-determination"],1)
    c.state.options.useAdvantage=true
    c.sim.resolveAttackDamage(c.state,c.target,c.actor,c.target.actions[0],c.roller,c.roundStats)
    assert.deepEqual(seen.at(-1),[false,true])
    assert.equal(pools["origin:luck-points"],0)
    check(c,c.actor,"wis",20)
    assert.equal(pools["origin:human-determination"],0)
})
test("elven accuracy rolls three actual dice with an eligible advantage and never on strength",()=>{
    const c=context(rule("elven-accuracy",{abilities:["dex","int","wis","cha"]}))
    c.actor.advantage=true
    const seen=[]
    const d20=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=mode=>{const result=d20(mode);seen.push(result.rolls.length);return result}
    c.attempt()
    c.attempt(c.target,strike({tags:["melee","mwak","dex","weaponAttack"]}))
    c.actor.disadvantage=true
    c.attempt(c.target,strike({tags:["melee","mwak","dex","weaponAttack"]}))
    assert.deepEqual(seen,[2,3,1])
})
