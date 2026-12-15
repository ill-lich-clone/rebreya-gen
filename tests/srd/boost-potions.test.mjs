import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"
import {detach,effect} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {srdEvent,srdActionScore} from "../../scripts/srd/effects.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {offerTemporaryHP} from "../../scripts/combat/temporary-hp.mjs"

const check=existsSync(packDirectory)?test:test.skip
let docs
async function setup(kind,edit=()=>{}) {
    docs ??= (await readPacks(["items"])).items
    const item=structuredClone(docs.find(i=>i.system.identifier==="potion-of-"+kind))
    item.id=item._id
    item._stats={compendiumSource:"Compendium.dnd5e.items.Item."+item.id}
    item.system.quantity=2
    item.system.identified=true
    item.system.equipped=false
    edit(item)
    const actor=imported({id:"actor",type:"character",name:"Вор",items:[item],system:{
        attributes:{prof:3,hp:{value:80,max:80},movement:{walk:25,units:"ft"}},
        details:{level:5},abilities:{str:{mod:2},dex:{mod:2}}}})
    actor.srd.features["fast-hands"]=true
    const c=trial(actor)
    actor.concentration={id:"previous"}
    const options=actor.actions.filter(a=>a.sourceId===item.id)
    const [action]=options
    const drink=()=>c.cast(action)
    const expire=()=>detach(c,actor.srdEffects.find(e=>e.action===action))
    return {...c,item,action,options,drink,expire}
}

check("the resistance dose consumes one action, one bottle, no slot or concentration, expires, and never stacks",async()=>{
    const c=await setup("fire-resistance")
    const {actor,item,action}=c
    assert.equal(c.options.length,1)
    assert.equal(action.actionSlot,"action")
    const slots=structuredClone(actor.spellSlots)
    assert.ok(c.drink())
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.bonusSpent,false)
    assert.equal(actor.pools["quantity:"+item.id],1)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.concentration.id,"previous")
    assert.deepEqual(actor.spellSlots,slots)
    assert.equal(item.system.quantity,2)
    assert.equal(actor.srdEffects[0].remaining,600)
    c.hit(11,"fire","save")
    c.hit(11,"cold","save")
    assert.equal(actor.currentHP,64)
    actor.actionSlotsRemaining=1
    assert.ok(!c.drink())
    assert.equal(actor.resourcesUsed,1)
    c.expire()
    c.hit(11,"fire","save")
    assert.equal(actor.currentHP,53)
    assert.ok(c.drink())
    c.expire()
    actor.actionSlotsRemaining=1
    assert.ok(!c.drink())
})

check("resistance is considered when a visible enemy threatens matching damage and no resistance already applies",async()=>{
    const c=await setup("fire-resistance")
    c.start()
    c.target.actions=[new CombatActionModel({type:"attack",name:"Cold",range:5,damageType:"cold",damageFormula:"2d6"})]
    assert.equal(srdActionScore(c),0)
    c.target.actions=[new CombatActionModel({type:"attack",name:"Fire",range:5,damageType:"fire",damageFormula:"2d6"})]
    assert.ok(srdActionScore(c)>0)
    assert.equal(c.sim.chooseAction(c.state,c.actor),c.action)
    c.target.hidden=true
    assert.equal(srdActionScore(c),0)
    c.target.hidden=false
    c.actor.resistances.push("fire")
    assert.equal(srdActionScore(c),0)
})

check("Heroism supplies non-concentration Bless for one hour and relinquishes only its own temporary HP",async()=>{
    for (const replace of [false,true]) {
        const c=await setup("heroism")
        assert.ok(c.drink())
        assert.equal(c.actor.tempHP,10)
        assert.equal(c.actor.concentration.id,"previous")
        c.roller.die=()=>3
        assert.equal(c.sim.rollActiveAttackBonus(c.state,c.actor,c.roller).total,3)
        assert.equal(c.sim.rollActiveSaveBonus(c.state,c.actor,"int",c.roller).total,3)
        c.hit(6,"force","save")
        if(replace) offerTemporaryHP(c.actor,20)
        c.expire()
        assert.equal(c.actor.tempHP,replace?20:0)
        assert.equal(c.sim.rollActiveAttackBonus(c.state,c.actor,c.roller).total,0)
    }
})

check("Speed gives a minute of Haste and costs the following turn without ending concentration",async()=>{
    const c=await setup("speed")
    const ac=getArmorClass(c.actor)
    assert.ok(c.drink())
    assert.equal(getArmorClass(c.actor),ac+2)
    assert.equal(c.actor.concentration.id,"previous")
    assert.equal(c.actor.srdEffects[0].remaining,10)
    assert.ok(c.actor.activeEffects.some(e=>e.hastedWeaponAttack && e.dexSaveAdvantage))
    for(let turn=0;turn<9;turn++) srdEvent(c,"start")
    assert.equal(getArmorClass(c.actor),ac+2)
    srdEvent(c,"start")
    assert.equal(getArmorClass(c.actor),ac)
    assert.ok(c.actor.activeEffects.some(e=>e.kind==="skip-turn"))
    assert.equal(c.actor.concentration.id,"previous")
})

check("invisibility breaks on attacking, water breathing and flight use the normal effect lifecycle",async()=>{
    const c=await setup("invisibility")
    c.start()
    assert.ok(c.drink())
    assert.ok(!c.state.world.canSee(c.target,c.actor))
    srdEvent(c,"attackMode",{action:{type:"attack",tags:["weaponAttack"]},target:c.target,mode:{}})
    assert.ok(c.state.world.canSee(c.target,c.actor))
    const w=await setup("water-breathing")
    assert.ok(w.drink())
    assert.equal(effect(w.actor,"water-breathing").remaining,600)
    const f=await setup("flying")
    const before=f.actor.movement.fly
    assert.ok(f.drink())
    assert.equal(f.actor.movement.fly,25)
    f.expire()
    assert.equal(f.actor.movement.fly,before)
    for(const {actor} of [c,w,f]) assert.equal(actor.concentration.id,"previous")
})

check("empty, disabled, unrecognized and unidentified drinks stay unavailable, custom costs remain intact",async()=>{
    for (const edit of [i=>i.system.quantity=0,i=>i.system.identified=false,
        i=>Object.values(i.system.activities)[0].disabled=true,i=>i._stats.compendiumSource="Item."+i.id]) {
        const c=await setup("speed",edit)
        assert.ok(!c.options.some(a=>a.tags.includes("potion") && !a.disabled))
    }
    const c=await setup("speed",i=>{
        i.system.quantity=4
        i.system.uses.spent=1
        Object.values(i.system.activities)[0].consumption.targets[0].value="2"
    })
    assert.ok(c.drink())
    assert.equal(c.actor.resourcesUsed,2)
    assert.equal(c.actor.pools["quantity:"+c.item.id],1)
})

check("Heroism can refresh spent temporary HP while an ally's Bless is active, rolls still add one die",async()=>{
    const c=await setup("heroism")
    const {actor,sim,roller,state}=c
    actor.activeEffects=[{kind:"bless",casterId:"ally",attackBonusFormula:"1d4",saveBonusFormula:"1d4",concentrationId:"ally"}]
    roller.die=()=>3
    assert.ok(c.drink())
    assert.equal(actor.tempHP,10)
    assert.equal(sim.rollActiveAttackBonus(state,actor,roller).total,3)
    assert.equal(sim.rollActiveSaveBonus(state,actor,"dex",roller).total,3)
    c.hit(10,"force","save")
    assert.equal(actor.tempHP,0)
    actor.actionSlotsRemaining=1
    assert.ok(c.drink())
    assert.equal(actor.tempHP,10)
    assert.equal(actor.resourcesUsed,2)
    actor.activeEffects=actor.activeEffects.filter(e=>e.casterId!=="ally")
    assert.equal(sim.rollActiveAttackBonus(state,actor,roller).total,3)
    c.expire()
    assert.equal(sim.rollActiveAttackBonus(state,actor,roller).total,0)
})
