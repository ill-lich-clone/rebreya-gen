import test from "node:test"
import assert from "node:assert/strict"
import {imported,trial} from "../../tools/combat-origin-context.mjs"
import {aquaticRespiration} from "../../scripts/scene/water.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {settleFalls} from "../../scripts/srd/falling.mjs"
import {srdTargets} from "../../scripts/srd/targets.mjs"
import {missileValue} from "../../scripts/srd/tactical-value.mjs"

const ids={brooch:"ZdcEtbtU3VkuxIFE",poison:"oYZNXHth1UYxPwVi",stabilize:"DWwBkOFuYf5VN3M2",
    cloak:"LpD064ilKEeFzVI8",mantle:"oxzUb5j1TMsccGW4",shield:"kpDbCYgUivh7NApp",vision:"XGAWqtmhK6SYBL6A",
    swim:"aA7MbjnpHYoYvmuW",air:"wwNpAz2KMukovewN",fall:"JyYwliYiWEw2g0yJ"}
function gear(name,patch={}) {
    const id=ids[name]
    return {id,type:"equipment",name,_stats:{compendiumSource:"Compendium.dnd5e.items.Item."+id},
        system:{equipped:true,quantity:1,attuned:true,identified:true,type:{value:name==="shield"?"shield":"trinket"},
            attunement:["swim","poison","vision"].includes(name)?"":"required",...patch}}
}
function wearer(keys,{prepared,base=0,patch,change=()=>{}}={}) {
    const items=keys.split(" ").map((k,n)=>({...gear(k,patch),id:"owned"+n}))
    const attrs={hp:{value:50,max:50},ac:{value:12},movement:{walk:30},senses:{ranges:{darkvision:prepared??base}}}
    const d={type:"character",name:"Испытатель",id:"tester",items,
        system:{details:{level:5},attributes:attrs,abilities:{str:{mod:2},dex:{mod:2}}}}
    if(prepared!=null){
        d._source={system:{attributes:{senses:{ranges:{darkvision:base}}}}}
        items[0].system.magicAvailable=true
    }
    change(d)
    const before=structuredClone(d)
    const ctx=trial(imported(d))
    assert.deepEqual(d,before)
    return ctx
}
const melee={type:"attack",tags:["weaponAttack","melee"],attackBonus:2}
const ray={type:"attack",tags:["spell","ranged"],attackBonus:2}
const spell={type:"save",tags:["spell"],srd:{key:"fireball"}}
const poison={type:"save",tags:[],damageType:"poison"}
const roll=(ctx,action=melee)=>ctx.sim.estimatedAttackChance(ctx.state,ctx.target,ctx.actor,action,false,false)
function adv(c,action){
    const mode={}
    c.event(c,"saveMode",{ability:"con",mode,action,caster:c.target})
    const actual=!!mode.advantage
    assert.equal(!!c.sim.saveRollMode(c.actor,"con",c.state,{action}).advantage,actual)
    return actual
}
test("brooch halves force and spares the shield reaction against both wand and slotted missiles",()=>{
    const c=wearer("brooch")
    c.hit(11,"force","save")
    assert.equal(c.actor.currentHP,45)
    for(const device of [false,true]){
        const action={type:"srd",id:"missiles",range:120,tags:["spell"],srd:{key:"magic-missile",device,level:1}}
        const ctx={...c,actor:c.target,action,up:0}
        assert.equal(missileValue(ctx,c.actor),0)
        assert.deepEqual(srdTargets(ctx),[])
    }
    assert.equal(c.actor.reactionAvailable,true)
    assert.equal(c.actor.resourcesUsed,0)
})
test("poison proof blocks both poison damage and poisoned without a matching defence on other damage",()=>{
    const c=wearer("poison")
    c.hit(15,"poison","save")
    assert.equal(c.actor.currentHP,50)
    assert.ok(c.actor.conditionImmunities.includes("poisoned"))
    c.hit(5,"acid","save")
    assert.equal(c.actor.currentHP,45)
})
test("unavailable or unverified items never grant poison immunity, a Main purchase does",()=>{
    for (const patch of [{quantity:0},{identified:false},{equipped:false},{magicAvailable:false},{source:{rules:"2024"}}])
        assert.deepEqual(wearer("poison",{patch}).actor.immunities,[])
    const withoutSource=d=>{delete d.items[0]._stats}
    assert.deepEqual(wearer("poison",{change:withoutSource}).actor.immunities,[])
    const purchased=wearer("poison",{change:d=>{
        const sourceUuid=d.items[0]._stats.compendiumSource
        withoutSource(d)
        d.items[0].flags={"rebreya-main":{purchaseBasketTransaction:{version:1,sourceUuid,transactionId:"x",rowId:"y"}}}
    }})
    assert.ok(purchased.actor.immunities.includes("poison"))
})
test("wound closure stabilizes before any death save without restoring HP or reviving the dead",()=>{
    for (const dead of [true,false]) {
        const c=wearer("stabilize")
        Object.assign(c.actor,{currentHP:0,lifeState:dead?"dead":"unstable",dead,deathFailures:2,deathSuccesses:1})
        c.roller.d20=()=>assert.fail("лишний спасбросок")
        c.event(c,"start")
        assert.equal(c.actor.currentHP,0)
        assert.equal(c.actor.lifeState,dead?"dead":"stable")
        assert.equal(c.actor.deathFailures,dead?2:0)
        assert.equal(c.actor.deathSuccesses,dead?1:0)
        c.sim.rollDeathSave(c.state,c.actor,c.roller)
    }
})
test("mantle and Spellguard Shield distinguish spells, magic effects and ordinary attacks",()=>{
    for (const shield of [false,true]) {
        const c=wearer(shield?"shield":"mantle")
        assert.ok(adv(c,spell))
        assert.equal(adv(c,{...poison,tags:["magicEffect"]}),shield)
        assert.equal(adv(c,poison),false)
        assert.equal(roll(c,ray)<roll(c),shield)
        if (shield) {
            c.actor.srd.carriesShield=false
            assert.equal(adv(c,spell),false)
            assert.equal(roll(c,ray),roll(c))
            c.actor.srd.carriesShield=true
            assert.ok(adv(c,spell))
        }
        assert.equal(roll(c),.55)
        c.state.options.useAdvantage=false
        assert.equal(adv(c,spell),false)
        assert.equal(roll(c,ray),.55)
    }
})
test("displacement goes away on actual damage including temp HP and resumes only at the carrier's turn",()=>{
    const c=wearer("cloak")
    assert.ok(roll(c)<.55)
    c.actor.tempHP=8
    c.hit(0)
    assert.ok(roll(c)<.55)
    c.hit(4)
    assert.equal(c.actor.currentHP,50)
    assert.equal(roll(c),.55)
    c.event({...c,actor:c.target},"start")
    assert.equal(roll(c),.55)
    c.event(c,"start")
    assert.ok(roll(c)<.55)
    for (const id of ["grappled","incapacitated","restrained"]) {
        c.actor.conditions=[{id}]
        assert.ok(roll(c)>=.55,id)
    }
    c.actor.conditions=[]
    c.actor.speed=0
    assert.equal(roll(c),.55)
    assert.equal(roll(wearer("cloak",{patch:{attuned:false}})),.55)
})

test("goggles add 60 feet once even on a prepared elf and restore after two changes of shape",()=>{
    for (const prepared of [undefined,120]) {
        const c=wearer("vision vision poison brooch mantle swim cloak",{base:60,prepared})
        const a=c.actor
        a.srd.classes.druid=4
        c.key="wild-shape"
        c.action={name:c.key,id:c.key,srd:{key:c.key}}
        for (let i=0;i<2;i++){
            assert.equal(a.senses.darkvision,120)
            assert.equal(a.movement.swim,40)
            assert.ok(adv(c,spell))
            assert.ok(transform(c,a))
            assert.ok(!a.immunities.includes("poison"))
            assert.ok(!a.conditionImmunities.includes("poisoned"))
            assert.ok(!a.resistances.includes("force"))
            assert.ok(a.senses.darkvision<120)
            assert.ok(!adv(c,spell))
            assert.ok(!a.srd.wards)
            detach(c,a.srdEffects.find(e=>e.form))
            assert.equal(a.senses.darkvision,120)
            assert.ok(a.immunities.includes("poison")&&a.conditionImmunities.includes("poisoned"))
        }
    }
    assert.equal(wearer("vision").actor.senses.darkvision,60)
    assert.equal(wearer("vision",{base:120}).actor.senses.darkvision,180)
})
test("natural poison defenses survive when a duplicate item defense merges",()=>{
    const ctx=wearer("poison",{change:d=>{
        d.system.traits={di:{value:["poison"]},ci:{value:["poisoned"]}}
        d._source={system:{traits:structuredClone(d.system.traits)}}
    }})
    const a=ctx.actor
    a.srd.classes.druid=4
    ctx.key="wild-shape"
    ctx.action={name:ctx.key,id:ctx.key,srd:{key:ctx.key}}
    assert.ok(transform(ctx,a))
    assert.ok(a.immunities.includes("poison"))
    assert.ok(a.conditionImmunities.includes("poisoned"))
})
test("swimming, breathing and saves against gas are independent",()=>{
    const swimmer=wearer("swim")
    assert.equal(swimmer.actor.movement.swim,40)
    assert.equal(swimmer.actor.speed,30)
    assert.equal(aquaticRespiration(swimmer.actor),false)
    const c=wearer("air")
    assert.equal(aquaticRespiration(c.actor),true)
    assert.ok(!c.actor.movement.swim)
    for(const key of ["cloudkill","stinking-cloud","breath-weapon-green","fetid-cloud"])
        assert.equal(adv(c,{...poison,srd:{key}}),true,key)
    assert.equal(adv(c,poison),false)
    assert.equal(adv(c,spell),false)
})
test("ring descent costs no reaction, slows tall drops, and expires on landing",()=>{
    const c=wearer("fall")
    c.actor.position.elevation=145
    settleFalls(c,[{victim:c.actor,floor:5}])
    assert.equal(c.actor.position.elevation,85)
    c.event(c,"start")
    assert.equal(c.actor.position.elevation,25)
    c.event(c,"start")
    assert.equal(c.actor.position.elevation,5)
    assert.equal(c.actor.currentHP,50)
    assert.ok(c.actor.reactionAvailable)
    assert.equal(c.actor.resourcesUsed,0)
    assert.ok(!c.actor.srdEffects.some(e=>e.key==="feather-fall"))
    assert.ok(!c.actor.conditions.some(e=>e.id==="prone"))
})
