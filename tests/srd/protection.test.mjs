import assert from "node:assert/strict"
import test from "node:test"
import { fighter, setup } from "./duel.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { damage, effect } from "../../scripts/srd/core.mjs"
import { resolveSrdAction, srdEvent } from "../../scripts/srd/effects.mjs"
import { threatEnergy } from "../../scripts/srd/enchantments.mjs"

const part=(amount,type="slashing",magical=false)=>({amount,type,magical})
const hit=(ctx,...parts)=>ctx.sim.finalizeRolledTypedDamage(ctx.state,ctx.target,parts).total
const strike=(tags,damageType="slashing",amount=11)=>new CombatActionModel({id:"hit",name:"удар",type:"attack",attackBonus:40,
    damageFormula:String(amount),damageType,tags:["weaponAttack",...tags]})
const attack=(ctx,tags,amount=11)=>{
    const {sim,state,actor,target,roller,roundStats}=ctx
    const before=target.currentHP
    sim.resolveAttackDamage(state,actor,target,strike(tags,"slashing",amount),roller,roundStats)
    return before-target.currentHP
}

test("resistance applies once before vulnerability, including petrification, active effects and immunity",()=>{
    const ctx=setup([])
    ctx.target.resistances=["slashing"]
    ctx.target.vulnerabilities=["slashing"]
    ctx.target.temporaryResistances=["slashing"]
    ctx.target.activeEffects.push({kind:"rage",resistances:["slashing"]})
    assert.equal(hit(ctx,part(9)),8)
    ctx.target.conditions=[{id:"petrified"}]
    assert.equal(hit(ctx,part(9)),8)
    assert.equal(hit(ctx,part(9,"poison")),0)
    ctx.target.immunities=["slashing"]
    assert.equal(hit(ctx,part(9)),0)
    ctx.state.options.useResistances=false
    assert.equal(hit(ctx,part(9)),9)
})

test("same-type parts round once per hit, different types stay separate",()=>{
    const ctx=setup([])
    ctx.target.resistances=["slashing","cold"]
    assert.equal(hit(ctx,part(5),part(3),part(3,"cold")),5)
    ctx.target.srd.magicBypass={dr:true}
    assert.equal(hit(ctx,part(5),part(3,"slashing",true),part(3,"cold",true)),6)
})

test("Stoneskin filters nonmagical physical damage, preserving unrelated defences",()=>{
    const ctx=setup(["stoneskin"])
    ctx.actor.saveBonuses.con=20
    assert.ok(resolveSrdAction(ctx))
    const other={...ctx,target:ctx.actor,actor:ctx.target}
    assert.equal(hit(other,part(11)),5)
    assert.equal(hit(other,part(11,"thunder")),11)
    assert.equal(hit(other,part(11,"piercing",true)),11)
    assert.equal(attack(other,["str","melee","magicWeapon"]),11)
    assert.ok(effect(ctx.actor,"stoneskin"))
    assert.equal(attack(other,["str","melee"]),5)
    assert.equal(damage({...other,action:{name:"spell",tags:["spell"]}},ctx.actor,11,"bludgeoning"),11)
    ctx.actor.resistances=["piercing"]
    assert.equal(hit(other,part(11,"piercing",true)),5)
})

test("Ray of Enfeeblement follows Strength on the selected attack even when thrown",()=>{
    const ctx=setup([])
    ctx.actor.srdEffects=[{key:"ray-of-enfeeblement"}]
    for(const [tags,amount] of [[["melee","dex"],11],[["ranged","str"],5],[["melee","str"],5],[["melee","cha"],11],[["melee"],11]]) {
        assert.equal(attack(ctx,tags),amount,tags.join(" "))
    }
})

test("Deflect Missiles reduces the incoming damage before resistance",()=>{
    const ctx=setup([],["deflect-attacks"])
    ctx.target.srd.classes.monk=3
    ctx.target.resistances=["slashing"]
    const reduction=ctx.roller.die(10)+ctx.target.abilityMods.dex+3
    assert.equal(attack(ctx,["ranged","dex"],20),Math.floor((20-reduction)/2))
    assert.equal(ctx.target.reactionAvailable,false)
})

test("type-specific silence and Mind Blank immunity still allow the other part of a mixed hit",()=>{
    const ctx=setup([])
    ctx.target.srdSilenced=true
    ctx.target.activeEffects.push({kind:"mind-blank",immunities:["psychic"]})
    assert.equal(hit(ctx,part(8,"psychic"),part(4,"thunder"),part(7,"fire")),7)
})

test("energy choices prefer aggregate visible threats, ignore unavailable spells and current protection",()=>{
    const other=fighter("other","enemy",[],{actions:[strike(["ranged","dex"],"cold",8)]})
    const ctx=setup(["protection-from-energy"],["lightning-bolt"],[other])
    const pick=()=>threatEnergy(ctx,ctx.actor,["cold","fire","lightning"],"fire")
    ctx.target.actions.push(strike(["ranged","dex"],"fire",14),strike(["ranged","dex"],"cold",8))
    assert.equal(pick(),"lightning")
    ctx.target.spellSlots={}
    assert.equal(pick(),"cold")
    other.engaged=false
    assert.equal(pick(),"fire")
    ctx.actor.resistances=["fire"]
    assert.equal(pick(),"cold")
    ctx.actor.immunities=["cold"]
    other.engaged=true
    assert.equal(pick(),"lightning")
})

function bonded(){
    const friend=fighter("friend","party",[],{position:{x:1,y:2}})
    const ctx=setup(["warding-bond"],[],[friend])
    assert.ok(resolveSrdAction(ctx))
    assert.ok(effect(friend,"warding-bond"))
    return {...ctx,friend,dealt:(damage,type="fire")=>ctx.sim.applyDamage(ctx.state,ctx.target,friend,
        {id:"spell",name:"уязвимость",tags:["spell"],damageType:type},damage,ctx.roundStats,{roller:ctx.roller})}
}
test("the bond transfers only damage actually taken, using the same type and the caster's own defences",()=>{
    const ctx=bonded()
    ctx.actor.resistances=["fire"]
    ctx.actor.immunities=["thunder"]
    ctx.actor.conditions=[{id:"incapacitated"}]
    ctx.dealt(19)
    ctx.dealt(14,"thunder")
    assert.equal(ctx.actor.currentHP,116)
    assert.equal(ctx.friend.currentHP,104)
    ctx.actor.conditions=[]
    ctx.dealt(10,"acid")
    assert.equal(ctx.actor.currentHP,111)
})

test("mixed damage through the bond resolves each type independently",()=>{
    const ctx=bonded()
    const action=strike(["melee","str"])
    ctx.actor.immunities=["fire"]
    const parts=[{formula:"10",type:"fire"},{formula:"8",type:"cold"}]
    ctx.sim.resolveAttackDamage(ctx.state,ctx.target,ctx.friend,action,ctx.roller,ctx.roundStats,
        {...action.attacks[0],damageParts:parts})
    assert.equal(ctx.friend.currentHP,111)
    assert.equal(ctx.actor.currentHP,116)
})

test("a wall alone does not sever the bond, movement beyond sixty feet or a drop does",()=>{
    const ctx=bonded()
    ctx.state.world={lineOfEffect:()=>false}
    ctx.sim.distance=()=>60
    srdEvent(ctx,"move")
    assert.ok(effect(ctx.friend,"warding-bond"))
    ctx.sim.distance=()=>61
    srdEvent(ctx,"move")
    assert.ok(!effect(ctx.friend,"warding-bond"))
    const b=bonded()
    b.actor.currentHP=2
    b.dealt(10)
    assert.equal(b.actor.currentHP,0)
    assert.ok(!effect(b.friend,"warding-bond"))
    b.dealt(9)
    assert.equal(b.friend.currentHP,106)
})

test("a new bond cast on the prior caster breaks the previous link before damage",()=>{
    const ctx=bonded()
    const second=fighter("second","party",["warding-bond"],{position:{x:1,y:0}})
    ctx.state.combatants.push(second)
    assert.ok(resolveSrdAction({...ctx,actor:second,action:second.actions[0]}))
    assert.ok(effect(ctx.actor,"warding-bond"))
    assert.ok(!effect(ctx.friend,"warding-bond"))
    ctx.dealt(16)
    assert.equal(ctx.actor.currentHP,120)
    assert.equal(second.currentHP,120)
})

test("the action, its clone and the real roll all preserve physical magic and material per part",()=>{
    const {sim,state,roller,target}=setup([])
    target.resistances=["slashing"]
    target.srd.magicBypass={dr:true}
    target.srd.materialBypass={sil:{dr:true}}
    const action=new CombatActionModel({type:"attack",tags:["magicWeapon","weaponAttack","melee"],damageParts:[
        {type:"slashing",formula:"5",magical:false},
        {type:"slashing",formula:"3",magical:true},
        {type:"slashing",formula:"3",magical:false,material:"sil"}
    ]})
    for(const a of [action,action.clone()]){
        const rolled=sim.rollDamageParts(roller,a.attacks[0],a)
        assert.deepEqual(rolled.map(p=>p.magical),[false,true,false])
        assert.equal(rolled[2].material,"sil")
        assert.equal(sim.finalizeRolledTypedDamage(state,target,rolled).total,8)
    }
})

test("a save or dodge rounds one same-type hit before resistance",()=>{
    const {state,target,sim}=setup([])
    const roll=()=>sim.finalizeRolledTypedDamage(state,target,[part(5),part(3)],{multiplier:.5}).total
    assert.equal(roll(),4)
    target.resistances=["slashing"]
    assert.equal(roll(),2)
})

test("a mixed multiattack uses the individual ability and projectile tags",()=>{
    const ctx=setup([],["deflect-attacks"])
    const {actor,sim,state,target,roundStats,roller}=ctx
    actor.srdEffects=[{key:"ray-of-enfeeblement"}]
    const action=new CombatActionModel({type:"attack",tags:["weaponAttack","str","melee","mwak"],attackBonus:40,
        damageFormula:"10",damageType:"slashing",attacks:[{tags:["str","melee"]},{tags:["dex","melee"]},{tags:["dex","ranged","rwak"]}]})
    for (const [i,amount] of [5,10,0].entries()){
        const before=target.currentHP
        sim.resolveAttackDamage(state,actor,target,action,roller,roundStats,action.attacks[i])
        assert.equal(before-target.currentHP,amount,"part "+i)
    }
    assert.equal(target.reactionAvailable,false)
})

test("turning resistance off also skips the reaction that would only grant resistance",()=>{
    const ctx=setup([])
    const {target,state}=ctx
    target.actions.push(new CombatActionModel({name:"Absorb",type:"reaction",actionSlot:"reaction",tags:["spell"],
        reaction:{kind:"absorb-elements"},spellLevel:1,consumesSpellSlot:true}))
    state.options.useResistances=false
    assert.equal(hit(ctx,part(8,"fire")),8)
    assert.equal(target.reactionAvailable,true)
    assert.equal(target.spellSlots[1].value,2)
    state.options.useResistances=true
    assert.equal(hit(ctx,part(8,"fire")),4)
    assert.equal(target.reactionAvailable,false)
    assert.equal(target.spellSlots[1].value,1)
})

test("a new caster can replace a bond on its original target, without the previous caster taking damage",()=>{
    const ctx=bonded()
    const second=fighter("second","party",["warding-bond"],{position:{x:1,y:3}})
    ctx.state.combatants.push(second)
    assert.ok(resolveSrdAction({...ctx,actor:second,action:second.actions[0]}))
    assert.equal(effect(ctx.friend,"warding-bond").actor.id,"second")
    ctx.dealt(18)
    assert.equal(ctx.actor.currentHP,120)
    assert.equal(second.currentHP,111)
})

test("a direct death effect breaks all bonds maintained by the slain caster",()=>{
    const ctx=bonded()
    const killer=fighter("killer","enemy",["power-word-kill"])
    ctx.state.combatants.push(killer)
    ctx.actor.currentHP=40
    assert.ok(resolveSrdAction({...ctx,actor:killer,action:killer.actions[0]}))
    assert.equal(ctx.actor.dead,true)
    assert.ok(!effect(ctx.friend,"warding-bond"))
})
