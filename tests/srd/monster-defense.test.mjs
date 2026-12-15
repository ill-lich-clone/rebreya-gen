import assert from "node:assert/strict"
import {encounter,check} from "./monster-duel.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {save} from "../../scripts/srd/core.mjs"
import {dropObject} from "../../scripts/srd/objects.mjs"

const area=new CombatActionModel({name:"Вспышка",type:"save",saveDC:16,saveAbility:"dex",tags:["spell","saveHalf"],damageFormula:"20",damageType:"cold"})
check("a dragon carries only its remaining resistance into independent encounters",async()=>{
    const doc=await rawMonster("Adult Red Dragon")
    doc.system.resources.legres.value=1
    const a=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    const c=await encounter("Adult Red Dragon","Bite")
    const ctx={...c,actor:c.target,action:area}
    const x=a.cloneForRun()
    c.roller.d20=()=>19
    assert.equal(save(ctx,x,"dex",16),true)
    assert.equal(x.resourcesUsed,0)
    c.roller.d20=()=>1
    assert.equal(save(ctx,x,"dex",30),true)
    assert.equal(x.resourceUses["legendary-resistance"],1)
    assert.equal(x.legendaryActionsRemaining,3)
    assert.equal(save(ctx,x,"dex",30),false)
    assert.equal(x.resourcesUsed,1)
    assert.equal(save(ctx,a.cloneForRun(),"dex",30),true)
    assert.equal(a.pools["legendary-resistance"],1)
    assert.equal(doc.system.resources.legres.value,1)
})
check("automatic saves can be replaced, with no fake roll and no extra resource",async()=>{
    const c=await encounter("Adult Red Dragon","Bite")
    const {actor,sim,state,target,roller,roundStats}=c
    actor.conditions.push({id:"paralyzed"})
    roller.d20=()=>assert.fail("automatic failure must skip the d20")
    const hp=actor.currentHP
    const ctx={...c,actor:target,action:area}
    assert.equal(save(ctx,actor,"dex"),true)
    sim.resolveSaveDamage(state,target,actor,area,roller,roundStats)
    assert.equal(hp-actor.currentHP,10)
    assert.equal(actor.resourcesUsed,2)
    const e={id:"restrained",endSave:{ability:"str",dc:20}}
    assert.equal(sim.endConditionSave(state,actor,e,roller),true)
    assert.equal(actor.resourcesUsed,3)
    sim.resolveSaveDamage(state,target,actor,area,roller,roundStats)
    assert.equal(hp-actor.currentHP,30)
    assert.equal(actor.resourcesUsed,3)
})
async function parry(name="Bandit Captain") {
    const c=await encounter(name,"Scimitar")
    const {actor:defender,sim,state,roller,roundStats,target:attacker}=c
    c.strike=(roll,range=false)=>{
        const action=new CombatActionModel({type:"attack",name:"Проверка",tags:range?["ranged","rwak"]:["melee","mwak"],
            attackBonus:5,damageFormula:"7",damageType:"slashing",range:range?60:5})
        roller.d20Result=()=>({mode:"normal",rolls:[roll],value:roll})
        return sim.resolveAttackDamage(state,attacker,defender,action,roller,roundStats,action.attacks[0])
    }
    return c
}
check("parry protects against just one visible, preventable melee hit",async()=>{
    const c=await parry()
    assert.ok(c.strike(20))
    assert.ok(c.strike(12))
    assert.ok(c.strike(11,true))
    assert.ok(c.actor.reactionAvailable)
    assert.equal(c.strike(11),false)
    assert.equal(c.actor.reactionAvailable,false)
    assert.equal(c.actor.tempACBonus,0)
    assert.ok(c.strike(10))
    assert.equal(c.actor.actionUses["Парирование"],1)
})
check("blind, incapacitated or disarmed opponents cannot parry",async()=>{
    for (const kind of ["blinded","stunned","disarmed"]) {
        const c=await parry("Noble")
        if (kind==="disarmed") for (const o of c.actor.srd.heldObjects) dropObject(c,c.actor,o)
        else c.actor.conditions.push({id:kind})
        assert.ok(c.strike(10))
        assert.equal(c.actor.reactionAvailable,true)
    }
})
