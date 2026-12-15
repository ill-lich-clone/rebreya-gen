import test from "node:test"
import assert from "node:assert/strict"
import { setup,item,fighter } from "./duel.mjs"
import { resolveSrdAction,srdEvent } from "../../scripts/srd/effects.mjs"
import { effect,detach } from "../../scripts/srd/core.mjs"

function duel(key,features=[],extra={},others=[]){
    const ctx=setup([item(key,{school:"evo",sourceItem:"class:wizard",...extra}),...features],[],others)
    ctx.action=ctx.actor.actions.find(a=>a.srd?.key===key)
    ctx.target.AC=8
    ctx.target.baseMaxHP=ctx.target.maxHP=ctx.target.currentHP=600
    ctx.state.srdTurn=1
    return {...ctx,cast:(action=ctx.action)=>{
        ctx.actor.actionSlotsRemaining=1
        ctx.actor.turnSpellCast={}
        ctx.state.srdTurn++
        const before=ctx.target.currentHP
        assert.ok(resolveSrdAction({...ctx,action}))
        return before-ctx.target.currentHP
    }}
}

test("Overchannel maximizes each ray, including critical dice, then takes escalating backlash that ignores immunity",()=>{
    const ctx=duel("scorching-ray",[item("overchannel",{uses:{max:1,spent:0}})])
    const {actor,roller}=ctx
    actor.immunities=["necrotic"]
    actor.resistances=["necrotic"]
    actor.spellSlots[2]={max:3,value:3}
    actor.currentHP=actor.maxHP=300
    assert.equal(ctx.cast(),36)
    assert.equal(actor.currentHP,300)
    assert.equal(actor.pools["uses:overchannel"],0)
    assert.equal(ctx.cast(),36)
    assert.equal(actor.currentHP,300-roller.roll("4d12"))
    roller.d20Result=()=>({value:20,rolls:[20]})
    assert.equal(ctx.cast(),72)
    assert.equal(actor.currentHP,300-roller.roll("4d12")-roller.roll("6d12"))
    assert.equal(actor.spellSlots[2].value,0)
})

test("spent use is imported, actual upcast sets the price, a low-health wizard refuses another dangerous use",()=>{
    for(const low of [true,false]){
        const ctx=duel("fireball",[item("overchannel",{uses:{max:1,spent:1}})])
        ctx.actor.spellSlots[3].value=0
        ctx.actor.spellSlots[4].value=0
        ctx.actor.currentHP=low?8:120
        ctx.sim.chooseTargets=()=>[ctx.target]
        assert.equal(ctx.cast(),low?20:60)
        assert.equal(ctx.actor.currentHP,low?8:120-ctx.roller.roll("10d12"))
        assert.equal(ctx.actor.spellSlots[5].value,1)
    }
})

test("Overchannel is unavailable to cantrips, level six casts, foreign class spells and devices",()=>{
    for(const [key,extras,level,device,expected] of [["ray-of-frost",{},0,false,6],
        ["fireball",{},6,false,22],["fireball",{sourceItem:"class:sorcerer"},3,false,16],
        ["fireball",{},3,true,16]]) {
        const ctx=duel(key,["overchannel"],extras)
        ctx.sim.chooseTargets=()=>[ctx.target]
        if(device){ctx.action.srd.device=true;ctx.action.tags.push("magicItem")}
        for(let i=1;i<level;i++) ctx.actor.spellSlots[i].value=0
        assert.equal(ctx.cast(),expected,key+" "+level)
        assert.ok(!ctx.actor.srdOverchannel)
    }
})

test("a countered cast does not spend the safe Overchannel use, misses after a successful casting do",()=>{
    const ctx=duel("scorching-ray",[item("overchannel",{uses:{max:1}})])
    const guard=fighter("mage","enemy",["counterspell"])
    ctx.state.combatants.push(guard)
    assert.equal(ctx.cast(),0)
    assert.equal(ctx.actor.pools["uses:overchannel"],1)
    ctx.target.AC=60
    assert.equal(ctx.cast(),0)
    assert.equal(ctx.actor.pools["uses:overchannel"],0)
})

test("Empowered Evocation is applied to only one damage roll per wizard spell, including the shared magic missile roll",()=>{
    for(const [key,expected] of [["scorching-ray",17],["magic-missile",21],["fireball",21]]){
        const ctx=duel(key,["empowered-evocation"])
        ctx.sim.chooseTargets=()=>[ctx.target]
        assert.equal(ctx.cast(),expected,key)
        assert.equal(ctx.cast(),expected,key+" cast again")
    }
    const other=duel("fireball",["empowered-evocation"],{sourceItem:"class:sorcerer"})
    other.sim.chooseTargets=()=>[other.target]
    assert.equal(other.cast(),16)
})

test("Elemental Affinity works on secondary damage, grants resistance only in response to a threat, and leaves the spell's resource alone",()=>{
    const ctx=duel("ice-storm",["elemental-affinity","font-of-magic"],{sourceItem:"class:sorcerer"})
    const {actor,target,sim}=ctx
    actor.srd.element="cold"
    const key=actor.srd.poolKeys["font-of-magic"]
    const before=actor.pools[key]
    sim.chooseTargets=()=>[target]
    assert.equal(ctx.cast(),15)
    assert.equal(actor.pools[key],before)
    target.actions.push(fighter("other","enemy",["ray-of-frost"]).actions[0])
    assert.equal(ctx.cast(),15)
    assert.equal(actor.pools[key],before-1)
    const ward=effect(actor,"elemental-affinity")
    assert.equal(ward.remaining,600)
    const roll=()=>sim.finalizeRolledTypedDamage(ctx.state,actor,[{type:"cold",amount:11}]).total
    assert.equal(roll(),5)
    detach(ctx,ward)
    assert.equal(roll(),11)
})

test("Elemental Affinity never spends again while protected and applies once across hit rays, even on a first miss",()=>{
    const ctx=duel("scorching-ray",["elemental-affinity","font-of-magic"],{sourceItem:"class:sorcerer"})
    const {actor,roller}=ctx
    actor.srd.element="fire"
    actor.resistances=["fire"]
    const key=actor.srd.poolKeys["font-of-magic"],before=actor.pools[key]
    ctx.target.actions.push(fighter("other","enemy",["fire-bolt"]).actions[0])
    const results=[1,12,12]
    roller.d20Result=()=>({value:results.shift(),rolls:[1]})
    assert.equal(ctx.cast(),11)
    assert.equal(actor.pools[key],before)
})

test("an ongoing damaging zone retains its maximized roll across turns without additional backlash or slot use",()=>{
    const ctx=duel("wall-of-fire",["overchannel","empowered-evocation"])
    const {actor,target,state}=ctx
    actor.position={x:15,y:2}
    ctx.sim.chooseTargets=()=>[target]
    assert.equal(ctx.cast(),45)
    state.srdTurn++
    const previous=target.currentHP
    srdEvent({...ctx,actor:target},"end")
    assert.equal(previous-target.currentHP,40)
    assert.equal(actor.currentHP,120)
    assert.equal(actor.spellSlots[4].value,1)
})

test("Overchannel and Empowered Evocation travel with Fire Shield, maximum persists but Intelligence is added only once",()=>{
    const ctx=duel("fire-shield",["empowered-evocation","overchannel"])
    ctx.target.position={x:2,y:1}
    assert.ok(resolveSrdAction(ctx))
    const act={id:"fist",type:"attack",tags:["melee","weaponAttack","str"],damageType:"bludgeoning"}
    for(const n of [21,16]){
        const before=ctx.target.currentHP
        srdEvent({...ctx,actor:ctx.target},"attack",{action:act,target:ctx.actor,attackPart:act})
        assert.equal(before-ctx.target.currentHP,n)
    }
})

test("an empowered spell is paid once even for multiple damage rolls across a persistent zone",()=>{
    const ctx=duel("wall-of-fire",["font-of-magic","empowered-spell"],{sourceItem:"class:sorcerer"})
    const action=ctx.actor.actions.find(a=>a.srd?.metamagic==="empowered-spell")
    assert.ok(action)
    const pool=ctx.actor.srd.poolKeys["font-of-magic"]
    const initial=ctx.actor.pools[pool]
    ctx.actor.position={x:15,y:2}
    ctx.sim.chooseTargets=()=>[ctx.target]
    let count=0
    ctx.roller.die=d=>d===8?(++count<=5?1:8):3
    assert.equal(ctx.cast(action),26)
    assert.equal(ctx.actor.pools[pool],initial-1)
    ctx.state.srdTurn++
    srdEvent({...ctx,actor:ctx.target},"end")
    assert.equal(ctx.actor.pools[pool],initial-1)
})

test("one initial zone roll applies to all simultaneous targets, including the one-use evocation modifier",()=>{
    const other=fighter("other","enemy",[],{position:{x:3,y:2}})
    const ctx=duel("wall-of-fire",["empowered-evocation"],{},[other])
    ctx.actor.position.x=15
    assert.equal(ctx.cast(),15)
    assert.equal(other.maxHP-other.currentHP,15)
})

test("damage on later failed saves retains the cast and Weird has its own 4d10 base",()=>{
    for (const [key,n] of [["weird",12],["phantasmal-killer",40]]) {
        const ctx=duel(key,["overchannel"],{school:"ill"})
        ctx.sim.chooseTargets=()=>[ctx.target]
        assert.equal(ctx.cast(),0)
        ctx.state.srdTurn++
        srdEvent({...ctx,actor:ctx.target},"end")
        assert.equal(600-ctx.target.currentHP,n,key)
    }
})

test("a delayed fireball and a later hound attack keep their own spell modifiers",()=>{
    for(const [spell,expected] of [["delayed-blast-fireball",29],["faithful-hound",32]]) {
        const ctx=duel(spell,["overchannel","empowered-evocation"],{school:spell==="faithful-hound"?"con":"evo"})
        ctx.actor.position.x=8
        assert.equal(ctx.cast(),0)
        if (spell==="faithful-hound") srdEvent(ctx,"start")
        else detach(ctx,effect(ctx.actor,spell))
        assert.equal(600-ctx.target.currentHP,expected,spell)
    }
})

test("reaction damage takes the caster's elemental affinity, not the original attack's casting data",()=>{
    const ctx=duel("hellish-rebuke",["elemental-affinity"],{sourceItem:"class:sorcerer"})
    ctx.actor.srd.element="fire"
    srdEvent({...ctx,actor:ctx.target,castDamage:{maximum:true}},"afterDamage",{
        action:{id:"strike",type:"attack",tags:[]},damage:5,target:ctx.actor
    })
    assert.equal(ctx.actor.reactionAvailable,false)
    assert.equal(600-ctx.target.currentHP,9)
})

test("the initial wall damage uses the wizard bonus or sorcerer metamagic across a shared line",()=>{
    const ctx=duel("wall-of-ice",["empowered-evocation"])
    ctx.actor.position.x=14
    assert.equal(ctx.cast(),25)
    const wind=duel("wind-wall",["empowered-spell","font-of-magic"],{sourceItem:"class:sorcerer"})
    wind.actor.position.x=14
    const option=wind.actor.actions.find(a=>a.srd?.metamagic==="empowered-spell")
    assert.ok(option)
    let i=0
    wind.roller.die=d=>d===8?(++i<=3?1:8):3
    assert.equal(wind.cast(option),24)
})

test("Blight on a plant is maximum already, so no reroll or Overchannel use or backlash can occur",()=>{
    for(const spent of [0,1]) {
        const ctx=duel("blight",[item("overchannel",{uses:{max:1,spent}}),"font-of-magic","empowered-spell"],{school:"nec"})
        ctx.actor.maxHP=ctx.actor.currentHP=200
        ctx.target.srd={...ctx.target.srd,kind:"plant"}
        ctx.target.creatureType="plant"
        const choice=ctx.actor.actions.find(a=>a.srd?.metamagic==="empowered-spell")
        assert.equal(ctx.cast(choice),64)
        assert.equal(ctx.actor.currentHP,200)
        assert.equal(ctx.actor.pools["uses:overchannel"],1-spent)
        assert.equal(ctx.actor.pools["uses:font-of-magic"],11)
    }
})

test("an ally protected by Sculpt Spells is not a reason to pay Overchannel's backlash",()=>{
    const ally=fighter("friend","party")
    const ctx=duel("fireball",[item("overchannel",{uses:{max:1,spent:1}}),"sculpt-spells"],{},[ally])
    ctx.target.currentHP=1
    ctx.sim.chooseTargets=()=>[ctx.target,ally]
    ctx.cast()
    assert.equal(ctx.actor.currentHP,120)
    assert.equal(ally.currentHP,120)
    assert.equal(ctx.target.currentHP,0)
})

test("Prismatic Spray shares each color damage roll and rolls one save per target, even for double rays",()=>{
    for(const double of [false,true]) {
        const ally=fighter("other","enemy")
        const ctx=duel("prismatic-spray",["empowered-evocation"],{},[ally])
        ctx.sim.chooseTargets=()=>[ctx.target,ally]
        let count=0
        ctx.roller.d20=()=>{count++;return 2}
        ctx.roller.die=n=>n===8 && double ? 8 : 1
        const dealt=ctx.cast()
        assert.equal(count,2)
        assert.equal(dealt,ally.damageTaken)
        assert.equal(dealt,double?25:15)
    }
})

test("Storm of Vengeance records second-round damage in the new round",()=>{
    const ctx=duel("storm-of-vengeance",[],{school:"con"})
    ctx.actor.position.x=80
    ctx.cast()
    const before=ctx.roundStats.partyDamage
    ctx.state.round++
    const stats=ctx.sim.createRoundStats(ctx.state)
    srdEvent({...ctx,roundStats:stats},"start")
    assert.equal(ctx.roundStats.partyDamage,before)
    assert.ok(stats.partyDamage>0)
})

test("Vampiric Touch heals after a killing blow and only for the spell's adjusted necrotic damage",()=>{
    for (const [hp,extra,resistance,gained] of [[6,0,null,3],[40,10,null,3],[40,10,"necrotic",1],[6,10,"immune",0]]) {
        const d=duel("vampiric-touch")
        d.actor.currentHP=30
        d.target.currentHP=hp
        if (extra) d.actor.activeEffects.push({kind:"rider",attackDamageParts:[{type:"fire",formula:String(extra)}]})
        if (resistance) d.target[resistance==="immune"?"immunities":"resistances"]=["necrotic"]
        d.cast()
        assert.equal(d.actor.currentHP,30+gained)
        assert.equal(d.actor.healingDone,gained)
        assert.equal(d.target.damageTaken,extra+(resistance==="immune"?0:resistance?3:6))
    }
})
test("Champion critical range applies to a weapon but not a spell attack, natural twenty still works",()=>{
    for (const [key,roll] of [["improved-critical",19],["superior-critical",18],["superior-critical",20]]) {
        const d=duel("fire-bolt",[key])
        d.roller.die=sides=>sides===20?roll:2
        assert.equal(d.cast(),roll===20?12:6)
        const before=d.target.currentHP
        const a={name:"Blade",type:"attack",tags:["weaponAttack","melee"],damageFormula:"1d6",attackBonus:5,range:5}
        assert.ok(d.sim.resolveAttackDamage(d.state,d.actor,d.target,a,d.roller,d.roundStats))
        assert.equal(before-d.target.currentHP,4)
    }
})
