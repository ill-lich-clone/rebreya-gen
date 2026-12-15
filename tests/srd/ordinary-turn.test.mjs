import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {setup,fighter} from "./duel.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"

const down=id=>fighter(id,"party",[],{currentHP:0,maxHP:20,lifeState:"unstable",position:{x:1,y:2}})
const shield=()=>new CombatActionModel({
    name:"Shield of Faith",type:"effect",actionSlot:"bonus",spellLevel:1,consumesSpellSlot:true,
    targetMode:"allies",range:60,effect:{kind:"shield-of-faith",concentration:true,
        durationRounds:10,targetTeam:"allies",acBonus:2},tags:["spell","concentration"]
})
test("a first-level cleric does not lock out an adjacent ally's rescue by casting a bonus spell first",()=>{
    for (const kind of ["srd","prepared","word","distant","forbidden"]) {
        const friend=down("ally")
        const c=setup(kind==="prepared" ? [] : kind==="word" ? ["cure-wounds","healing-word"] : ["cure-wounds"],[],[friend])
        const {sim,state,actor}=c
        actor.level=1
        actor.AC=18
        actor.spellSlots={1:{value:2,max:2}}
        actor.actions.push(shield())
        if (kind==="distant") friend.position.x=6
        if (kind==="forbidden") friend.srdEffects=[{key:"chill-touch"}]
        if (kind==="prepared") actor.actions.push(new CombatActionModel({type:"heal",name:"Touch",actionSlot:"action",
            tags:["spell"],spellLevel:1,consumesSpellSlot:true,healingFormula:"1d8+4",range:5}))
        const pre=sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})
        if (kind==="word") assert.equal(pre?.srd?.key,"healing-word")
        else if (["distant","forbidden"].includes(kind)) assert.equal(pre?.name,"Shield of Faith",kind)
        else assert.equal(pre?.name,undefined,kind)
        assert.ok(sim.runTurn(state,actor,c.roller,c.roundStats))
        if (kind==="distant" || kind==="forbidden") assert.equal(actor.actionUses["Shield of Faith"],1)
        else {
            assert.ok(friend.currentHP>0,kind)
            assert.equal(actor.actionUses["Shield of Faith"],undefined)
            assert.equal(actor.spellSlots[1].value,1)
        }
    }
})
test("Preserve Life excludes a recipient blocked by Chill Touch and spends nothing if nobody can heal",()=>{
    for (const both of [false,true]) {
        const first=down("one"), second=down("two")
        first.srdEffects=[{key:"chill-touch"}]
        if (both) second.srdEffects=[{key:"chill-touch"}]
        const c=setup(["channel-divinity-preserve-life","channel-divinity"],[],[first,second])
        c.actor.srd.classes.cleric=2
        const {actor,sim,state,action}=c
        assert.deepEqual(srdTargets(c).map(t=>t.id),both?[]:["two"])
        assert.equal(srdActionScore(c,{rescueOnly:true})>0,!both)
        assert.equal(sim.resolveTurnAction(state,actor,action,c.roller,c.roundStats),!both)
        assert.equal(first.currentHP,0)
        assert.equal(second.currentHP,both?0:10)
        assert.equal(actor.pools[actor.srd.poolKeys["channel-divinity"]],both?1:0)
    }
})

import {verticalScene,attack} from "./vertical-scene.mjs"
test("Dodge and Patient Defense protect only mobile conscious actors against attackers they see, keeping independent Dex benefits",()=>{
    for (const monk of [false,true]) for (const kind of ["active","blind","dark","sense","held","incapacitated","zero","haste"]) {
        const c=verticalScene(monk?["patient-defense","monks-focus"]:[],{x:2,globalLight:!["dark","sense"].includes(kind)})
        const {sim,state,actor,target,roller,roundStats}=c
        if (monk) assert.ok(sim.resolveTurnAction(state,actor,c.action,roller,roundStats))
        else assert.ok(sim.tryDodge(state,actor))
        target.senses.darkvision=60
        if (kind==="sense") actor.senses.blindsight=10
        if (kind==="blind") actor.conditions.push({id:"blinded"})
        if (kind==="held" || kind==="haste") actor.conditions.push({id:"grappled"})
        if (kind==="haste") actor.activeEffects.push({kind:"haste",dexSaveAdvantage:true})
        if (kind==="incapacitated") actor.conditions.push({id:kind})
        if (kind==="zero") actor.speed=0
        let mode
        roller.d20Result=m=>{mode=m;return {value:1,rolls:[1],mode:"normal"}}
        const strike=attack(5)
        sim.resolveAttackDamage(state,target,actor,strike,roller,roundStats,strike.attacks[0])
        assert.equal(mode?.disadvantage,["active","sense"].includes(kind),monk+"/"+kind)
        assert.equal(sim.saveRollMode(actor,"dex",state).advantage,!["held","incapacitated","zero"].includes(kind),monk+"/"+kind)
        assert.equal(sim.saveRollMode(actor,"str",state).advantage,false)
    }
})
test("a rogue does not automatically disengage from the unseen guard who can see them in darkness",()=>{
    for (const kind of ["dark","light","senses","blind-guard"]) {
        const {actor,target,sim,state,roller,roundStats}=verticalScene(["cunning-action"],{x:2,globalLight:kind==="light"})
        if (kind==="senses") actor.senses.blindsight=10
        if (kind!=="blind-guard") target.senses.darkvision=60
        target.actions=[attack(5)]
        sim.resolveOpportunityAttacks(state,actor,actor.position,{...actor.position,x:0},roller,roundStats)
        assert.equal(!!actor.bonusSpent,kind==="light" || kind==="senses",kind)
        assert.equal(target.reactionAvailable,kind!=="dark",kind)
        assert.equal(!!actor.disengaged,kind==="light" || kind==="senses",kind)
    }
})
