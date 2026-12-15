import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { applySrdFeatures, resolveSrdAction, srdEvent } from "../../scripts/srd/effects.mjs"
import { attach, effect, save } from "../../scripts/srd/core.mjs"
import { check } from "../../scripts/srd/checks.mjs"
import { fighter, setup, item } from "./duel.mjs"

function withSkills(ctx,features,skills,abilities={},ability="int") {
    applySrdFeatures(ctx.actor,{type:"character",items:features.map(k=>item(k)),
        system:{skills,abilities,attributes:{spellcasting:ability}}},{CombatActionModel})
    ctx.action=ctx.actor.actions.find(a=>a.srd.key===features[0])
    return ctx
}
function pool(actor,feature,value=1) {
    actor.srd.poolKeys[feature]=feature
    actor.pools[feature]=value
}
test("duplicate smite grants cannot charge the same hit twice, authored dice remain unchanged",()=>{
    const {sim,state,actor,target}=setup([])
    actor.riders=["first","second"].map(id=>({id,kind:"divine-smite",trigger:"weapon-hit",spellLevel:1,damageFormula:"3d6+2"}))
    const attack={type:"attack",tags:["melee","weaponAttack"]}
    const result=sim.collectOnHitRiders(state,actor,target,attack,attack,{critical:true})
    assert.equal(actor.spellSlots[1].value,1)
    assert.deepEqual(result.map(r=>r.formula),["3d6+2"])
})

test("Stroke of Luck replaces the d20 on a recoverable check and shares its one use with attacks",()=>{
    const ctx=setup(["stroke-of-luck"])
    const {actor}=ctx
    pool(actor,"stroke-of-luck")
    assert.equal(check(ctx,actor,"int",26),10)
    assert.equal(check(ctx,actor,"int",10),10)
    assert.equal(actor.pools["stroke-of-luck"],1)
    assert.equal(check(ctx,actor,"int",25),25)
    assert.equal(actor.pools["stroke-of-luck"],0)
    const attack=new CombatActionModel({type:"attack",range:5,attackBonus:0,damageFormula:"3",tags:["melee","weaponAttack"]})
    assert.equal(ctx.sim.resolveAttackDamage(ctx.state,actor,ctx.target,attack,ctx.roller,ctx.roundStats),false)
    assert.equal(ctx.target.currentHP,120)
})
test("check rolls respect global advantage, exhaustion, rage, ability choice and prepared precision",()=>{
    const ctx=setup(["remarkable-athlete","jack-of-all-trades"])
    const {actor}=ctx
    actor.proficiencyBonus=5
    const roll=()=>{ const dice=[4,18];ctx.roller.die=()=>dice.shift();return check(ctx,actor,"str",35) }
    assert.equal(roll(),8)
    actor.activeEffects.push({kind:"rage"})
    assert.equal(roll(),22)
    actor.conditions.push({id:"exhaustion",level:1})
    assert.equal(roll(),8)
    actor.activeEffects=[]
    actor.conditions=[]
    attach({...ctx,action:{id:"enhance",tags:["spell"]}},actor,{key:"enhance-ability",ability:"str"})
    assert.equal(roll(),22)
    ctx.state.options.useAdvantage=false
    assert.equal(roll(),8)
})
test("initiative is a Dexterity check and keeps its prepared bonus, including half proficiency once",()=>{
    const ctx=setup(["jack-of-all-trades"])
    const {actor}=ctx
    actor.initiativeBonus=4
    actor.conditions.push({id:"poisoned"})
    ctx.state.options.useInitiative=true
    const rolls=[19,3,12]
    ctx.roller.die=()=>rolls.shift()
    ctx.sim.rollInitiative(ctx.state,ctx.roller)
    assert.equal(actor.initiative,7)
})
test("Bardic Inspiration cannot be granted twice to an ally who already has a die",()=>{
    const other=fighter("other","party")
    const ctx=setup(["bardic-inspiration"],[],[other])
    const resource=ctx.actor.srd.poolKeys["bardic-inspiration"]
    const initial=ctx.actor.pools[resource]
    assert.ok(resolveSrdAction(ctx))
    ctx.actor.bonusSpent=false
    const original=effect(other,"bardic-inspiration")
    assert.ok(original)
    assert.equal(resolveSrdAction(ctx),false)
    assert.equal(effect(other,"bardic-inspiration"),original)
    assert.equal(ctx.actor.pools[resource],initial-1)
})

test("raw class builds include expertise, while prepared totals and zero remain authoritative",()=>{
    const {actor}=withSkills(setup([]),["reliable-talent"],{ath:{value:2},acr:{value:1,total:0},inv:{value:1}})
    assert.equal(actor.srd.grappleBonus,9)
    assert.equal(actor.srd.escapeBonus,9)
    assert.equal(actor.srd.investigation,9)
    assert.equal(actor.srd.skills.acr.total,0)
})
test("Reliable Talent raises a proficient contested grapple, never an untrained check or a saving throw",()=>{
    for(const value of [1,0]){
        const ctx=withSkills(setup([]),["grappler","reliable-talent"],{ath:{value,total:3}})
        const rolls=[2,9]
        ctx.roller.d20=()=>rolls.shift() ?? 1
        assert.ok(resolveSrdAction(ctx))
        assert.equal(!!effect(ctx.target,"grapple"),!!value)
        assert.equal(save({...ctx,actor:ctx.target,event:srdEvent},ctx.actor,"str",8),false)
    }
})
test("Counterspell uses the actual spellcasting ability and half proficiency exactly once",()=>{
    for(const [keys,ability,succeeds] of [[["jack-of-all-trades"],"int",true],[[],"int",false],[[],"cha",true]]) {
        const ctx=setup(["cone-of-cold"],["counterspell",...keys])
        const defender=ctx.target
        if(ability==="cha") {
            withSkills({...ctx,actor:defender},["counterspell"],{},{},ability)
            attach({...ctx,actor:defender},defender,{key:"glibness"})
        }
        ctx.roller=new DiceRoller(()=>.36)
        assert.ok(resolveSrdAction(ctx))
        assert.equal(defender.spellSlots[3].value,1)
        assert.equal(defender.currentHP===120,succeeds)
    }
})
test("a failed Dispel Magic check is never rerolled against concentration on the same spell",()=>{
    const ctx=setup(["dispel-magic"],["stoneskin"])
    assert.ok(resolveSrdAction({...ctx,actor:ctx.target,action:ctx.target.actions[0]}))
    let rolls=0
    ctx.roller.d20=()=>++rolls===1?1:20
    assert.ok(resolveSrdAction(ctx))
    assert.equal(rolls,1)
    assert.ok(ctx.target.concentration)
})
test("Maze consumes a check bonus only when the roll can change and never uses save-only Resistance",()=>{
    for(const key of ["guidance","peerless-skill","dark-ones-own-luck","bardic-inspiration"]){
        for(const [roll,spent,escaped] of [[17,false,true],[1,false,false],[14,true,true]]){
            const ctx=setup(["maze"],["peerless-skill","dark-ones-own-luck"])
            const {target}=ctx
            pool(target,"bardic-inspiration",Number(key==="peerless-skill"))
            pool(target,"dark-ones-own-luck",Number(key==="dark-ones-own-luck"))
            if(key==="guidance" || key==="bardic-inspiration") attach(ctx,target,{key})
            attach(ctx,target,{key:"resistance"})
            assert.ok(resolveSrdAction(ctx))
            ctx.roller.d20=()=>roll
            srdEvent({...ctx,actor:target},"escape")
            assert.equal(!effect(target,"maze"),escaped,key)
            assert.ok(effect(target,"resistance"))
            const used=key==="guidance" || key==="bardic-inspiration" ? !effect(target,key) : target.resourcesUsed>0
            assert.equal(used,spent,key+" "+roll)
        }
    }
})
test("Indomitable Might uses the actual odd Strength score, not twice the modifier plus ten",()=>{
    const ctx=setup(["web"],["indomitable-might"])
    ctx.target.abilityMods.str=4
    withSkills({...ctx,actor:ctx.target},["indomitable-might"],{},{str:{value:19}})
    ctx.action.saveDC=19
    const entry=attach(ctx,ctx.target,{key:"web",escape:"str",condition:null})
    srdEvent({...ctx,actor:ctx.target},"escape")
    assert.ok(entry.removed)
})
test("an inspiration die from an ally can save a contest, and Cutting Words respects hearing and reaction",()=>{
    for (const option of ["bardic-inspiration","cutting-words","deafened","spent"]) {
        const bard=fighter("bard","party",["cutting-words"],{position:{x:1,y:2}})
        const ctx=setup(["grappler"],[],[bard])
        pool(bard,"bardic-inspiration")
        bard.reactionAvailable=option!=="spent"
        if(option==="bardic-inspiration") attach({...ctx,actor:bard},ctx.actor,{key:option})
        if(option==="deafened") ctx.target.conditions=[{id:"deafened"}]
        const rolls=[10,9]
        ctx.roller.d20=()=>rolls.shift()
        assert.ok(resolveSrdAction(ctx))
        assert.equal(!!effect(ctx.target,"grapple"),["cutting-words","bardic-inspiration"].includes(option),option)
        assert.equal(bard.pools["bardic-inspiration"],option==="cutting-words"?0:1)
    }
})
