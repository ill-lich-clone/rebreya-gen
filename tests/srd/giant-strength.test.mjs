import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {readPacks,packDirectory} from "../heroes/srd-fixture.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"
import {srdActionScore} from "../../scripts/srd/effects.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {jumpProfile} from "../../scripts/scene/jump.mjs"

const check=existsSync(packDirectory)?test:test.skip
const frost="potion-of-frost-giant-strength",fire="potion-of-fire-giant-strength",belt="belt-of-hill-giant-strength"
let data
async function load(names,{str=14,dex=14,prepare=false,edit=()=>{}}={}) {
    data??=(await readPacks(["items"])).items
    const items=names.map((name,n)=>{
        const i=structuredClone(data.find(d=>d.system.identifier===name))
        i.id="item"+n
        i._stats={compendiumSource:"Compendium.dnd5e.items.Item."+i._id}
        i._id=i.id
        Object.assign(i.system,{quantity:2,equipped:i.type!=="consumable",attuned:true,identified:true,proficient:1})
        if (prepare && i.type==="equipment") i.system.magicAvailable=true
        return i
    })
    const mod=n=>Math.floor((n-10)/2)
    const doc={id:"actor",name:"тест",type:"character",items,system:{
        attributes:{hp:{value:80,max:80},movement:{walk:30},prof:3},details:{level:5},
        abilities:{str:{value:str,mod:mod(str),proficient:1},dex:{value:dex,mod:mod(dex)}},
        skills:{ath:{ability:"str",value:1}}}}
    if (prepare) {
        doc._source={system:{abilities:{str:{value:14}}}}
        doc.system.abilities.str.save={value:mod(str)+4}
        doc.system.skills.ath.total=mod(str)+6
    }
    edit(doc)
    const before=structuredClone(doc)
    const a=imported(doc)
    const ctx=trial(a)
    const action=(n,filter=()=>true)=>a.actions.find(x=>x.sourceId==="item"+n&&filter(x))
    const dose=(n=0)=>action(n,x=>x.srd?.key==="drink-potion")
    const consume=n=>{assert.ok(dose(n),"нет действия");return ctx.cast(dose(n))}
    const expire=()=>detach(ctx,a.srdEffects.find(e=>e.key==="giant-strength"))
    const mean=x=>x.attacks[0].damageParts.reduce((n,p)=>n+ctx.roller.roll(p.formula),0)
    return {...ctx,doc,before,dose,action,consume,expire,mean}
}
check("a giant's belt upgrades the score, saves, athletics, reach of jumps and every normal and thrown strike",async()=>{
    const plain=await load(["javelin"])
    const c=await load(["javelin",belt,"gauntlets-of-ogre-power"])
    const a=c.actor
    assert.equal(a.strength,21)
    assert.equal(jumpProfile(a,false).long,21)
    assert.equal(a.abilityMods.str,5)
    assert.equal(a.saveBonuses.str,8)
    assert.equal(a.srd.skills.ath.total,8)
    assert.equal(a.srd.grappleBonus,8)
    assert.equal(a.srd.strength,21)
    const strikes=a.actions.filter(x=>x.sourceId==="item0"&&x.type==="attack")
    assert.equal(strikes.length,2)
    for(const x of strikes) {
        assert.equal(x.attackBonus,8)
        assert.equal(x.attacks[0].attackBonus,8)
        assert.equal(c.mean(x),plain.mean(plain.action(0))+3)
        assert.equal(x.averageDamage,plain.action(0).averageDamage+3)
    }
    assert.deepEqual(c.doc,c.before)
})
check("already stronger, inaccessible or unrecognized equipment gives no additional modifier",async()=>{
    for (const edit of [d=>d.items[1].system.equipped=false,d=>d.items[1].system.attuned=false,
        d=>d.items[1].system.identified=false,d=>d.items[1].system.magicAvailable=false,
        d=>d.items[1].effects[0].disabled=true,d=>delete d.items[1]._stats]){
        const c=await load(["longsword",belt],{edit})
        assert.equal(c.actor.strength,14,String(edit))
        assert.equal(c.action(0).attackBonus,5)
    }
    const c=await load(["longsword",belt],{str:24})
    assert.equal(c.actor.strength,24)
    assert.equal(c.action(0).attackBonus,10)
})
check("stock frost giant potion is 23, spends one action and dose, expires and leaves independent copies intact",async()=>{
    const c=await load([frost,"longsword-1"])
    const a=c.actor
    a.concentration={id:"old"}
    const copy=a.cloneForRun()
    const before=c.action(1).averageDamage
    assert.ok(c.consume(0))
    assert.equal(a.strength,23)
    assert.equal(a.abilityMods.str,6)
    assert.equal(a.saveBonuses.str,9)
    assert.equal(a.srd.grappleBonus,9)
    assert.equal(a.concentration.id,"old")
    assert.equal(a.actionSlotsRemaining,0)
    assert.equal(a.pools["quantity:item0"],1)
    assert.equal(a.resourcesUsed,1)
    assert.equal(c.action(1).attackBonus,10)
    assert.equal(c.action(1).averageDamage,before+4)
    assert.equal(a.srdEffects.find(e=>e.key==="giant-strength").remaining,600)
    a.actionSlotsRemaining=1
    assert.equal(!!c.consume(0),false)
    assert.equal(copy.strength,14)
    assert.equal(copy.srd.skills.ath.total,5)
    assert.equal(copy.actions.find(x=>x.sourceId==="item1").averageDamage,before)
    c.expire()
    assert.equal(a.strength,14)
    assert.equal(c.action(1).averageDamage,before)
    assert.equal(a.srd.grappleBonus,5)
    assert.deepEqual(c.doc,c.before)
})
check("prepared belt and better potion preserve authored proficiency, handle replacement and expiry during Wild Shape",async()=>{
    const c=await load([frost,fire,belt,"longsword"],{str:21,prepare:true})
    const a=c.actor
    a.srd.classes.druid=5
    assert.equal(a.saveBonuses.str,9)
    assert.equal(a.srd.grappleBonus,11)
    assert.equal(c.action(3).attackBonus,8)
    assert.ok(c.consume(0))
    assert.equal(a.strength,23)
    a.actionSlotsRemaining=1
    assert.ok(c.consume(1))
    assert.equal(a.strength,25)
    assert.equal(c.action(3).attackBonus,10)
    assert.equal(a.saveBonuses.str,11)
    assert.equal(a.srd.grappleBonus,13)
    const ctx={...c,key:"wild-shape",action:{name:"shape",id:"shape",srd:{key:"wild-shape"}}}
    assert.ok(transform(ctx,a))
    const animal=a.strength
    assert.notEqual(animal,25)
    c.expire()
    assert.equal(a.strength,animal)
    detach(ctx,a.srdEffects.find(e=>e.form))
    assert.equal(a.strength,21)
    assert.equal(c.action(3).attackBonus,8)
    assert.equal(a.saveBonuses.str,9)
    assert.equal(a.srd.grappleBonus,11)
})

check("finesse switches to strength, offhand damage omits positive modifiers, static and ranged attacks stay fixed",async()=>{
    const edit=d=>{
        const custom=d.items[3]
        const act=Object.values(custom.system.activities)[0]
        act.attack.flat=true
        act.attack.bonus="8"
        custom.system.damage.base.custom={enabled:true,formula:"1d6 + 7"}
        d.items.push({id:"ammo",type:"consumable",system:{quantity:5,type:{value:"ammo",subtype:"arrow"}}})
    }
    const c=await load([fire,"shortsword","scimitar","longsword","shortbow"],{str:12,dex:18,edit})
    const fast=c.action(1,x=>x.actionSlot==="action")
    const off=c.action(2,x=>x.tags.includes("offhand"))
    const fixed=c.action(3)
    const bow=c.action(4)
    assert.ok(fast && off && fixed && bow)
    const originals=[fast,off,fixed,bow].map(x=>[x.attackBonus,x.averageDamage])
    assert.ok(fast.tags.includes("dex"))
    assert.ok(c.consume(0))
    assert.equal(fast.attackBonus,10)
    assert.ok(fast.tags.includes("str") && !fast.tags.includes("dex"))
    assert.equal(fast.averageDamage,originals[0][1]+3)
    assert.equal(off.attackBonus,10)
    assert.equal(off.averageDamage,originals[1][1])
    assert.deepEqual([fixed.attackBonus,fixed.averageDamage],originals[2])
    assert.deepEqual([bow.attackBonus,bow.averageDamage],originals[3])
    c.expire()
    assert.deepEqual([fast,off,fixed,bow].map(x=>[x.attackBonus,x.averageDamage]),originals)
    assert.ok(fast.tags.includes("dex"))
})
check("AI prefers the effective dose only with a usable strength attack and does not repeat the same buff",async()=>{
    const c=await load([fire,"longsword"])
    c.start()
    assert.ok(c.dose())
    assert.ok(srdActionScore({...c,action:c.dose()})>0)
    assert.equal(c.sim.chooseAction(c.state,c.actor),c.dose())
    assert.ok(c.consume(0))
    c.actor.actionSlotsRemaining=1
    assert.equal(srdActionScore({...c,action:c.dose()}),0)
    const strong=await load([fire,"longsword"],{str:25})
    assert.equal(!!strong.consume(0),false)
    assert.equal(strong.actor.resourcesUsed,0)
    const archer=await load([fire,"longbow"])
    archer.start()
    assert.equal(srdActionScore({...archer,action:archer.dose()}),0)
})
check("a disabled dose and a revised BETA strength value are respected",async()=>{
    const missing=await load([frost],{edit:d=>Object.values(d.items[0].system.activities)[0].disabled=true})
    assert.equal(missing.dose(),undefined)
    const c=await load([frost,"javelin"],{edit:d=>d.items[0].effects[0].system.changes[0].value=26})
    assert.ok(c.consume())
    assert.equal(c.actor.strength,26)
    assert.equal(c.actor.saveBonuses.str,11)
})

check("a dexterous monk switches both a staff and punches to a higher strength even without finesse",async()=>{
    const edit=d=>d.items.push(
        {id:"martial",type:"feat",system:{identifier:"martial-arts"},_stats:{compendiumSource:"Compendium.dnd5e.classfeatures.Item.l50hjTxO2r0iecKw"}},
        {id:"class",type:"class",system:{identifier:"monk",levels:5}})
    for (const names of [[fire,"quarterstaff"],[fire]]) {
        const c=await load(names,{str:12,dex:18,edit})
        const action=c.actor.actions.find(a=>a.type==="attack" && a.actionSlot==="action")
        assert.equal(action.attackBonus,7)
        assert.ok(action.attacks[0].tags.includes("dex"))
        const usual=action.averageDamage
        assert.ok(c.consume())
        assert.equal(action.attackBonus,10)
        assert.ok(action.attacks[0].tags.includes("str"))
        assert.equal(action.averageDamage,usual+3*action.attacks.length)
        c.expire()
        assert.equal(action.attackBonus,7)
        assert.ok(action.attacks[0].tags.includes("dex"))
    }
})
check("no AI benefit from a two-handed attack blocked by an equipped shield",async()=>{
    const c=await load([fire,"greatsword"],{edit:d=>d.items.push({
        type:"equipment",system:{type:{value:"shield"},armor:{value:2},equipped:true}})})
    c.start()
    assert.equal(c.sim.isActionAvailable(c.action(1),c.state.options,c.actor),false)
    assert.equal(srdActionScore({...c,action:c.dose()}),0)
})
check("a recovered weapon gains and loses the active strength bonus exactly once",async()=>{
    const {dropObject,recoverObject}=await import("../../scripts/srd/objects.mjs")
    const c=await load([fire,"javelin"])
    const held=c.actor.srd.heldObjects.find(i=>i.sourceId==="item1")
    const original=c.action(1).averageDamage
    assert.ok(dropObject(c,c.actor,held))
    assert.equal(c.action(1),undefined)
    assert.ok(c.consume())
    recoverObject(c)
    assert.equal(c.action(1).attackBonus,10)
    assert.equal(c.action(1).averageDamage,original+5)
    c.expire()
    assert.equal(c.action(1).attackBonus,5)
    assert.equal(c.action(1).averageDamage,original)
})
check("fixed attack roll and fixed damage are preserved independently",async()=>{
    for(const flat of [true,false]){
        const c=await load([fire,"longsword"],{edit:d=>{
            const s=d.items[1].system
            const activity=Object.values(s.activities)[0]
            if (flat) Object.assign(activity.attack,{flat:true,bonus:"8"})
            else s.damage.base.custom={enabled:true,formula:"1d8 + 9"}
        }})
        const x=c.action(1)
        const first=x.attackBonus, base=x.averageDamage
        assert.ok(c.consume())
        assert.equal(x.attackBonus,first+(flat?0:5))
        assert.equal(x.averageDamage,base+(flat?5:0))
    }
})

check("accumulated loss recomputes Athletics, Strength saves and real weapon attacks with a Dexterity fallback",async()=>{
    const {loseStrength,removeStrengthLoss}=await import("../../scripts/srd/giant-strength.mjs")
    const c=await load([frost,"longsword","shortsword"],{str:14,dex:12})
    const a=c.actor,sword=c.action(1),finesse=c.action(2)
    const before=[sword.damageFormula,finesse.damageFormula]
    const normal=c.mean(sword),light=c.mean(finesse)
    assert.equal(finesse.attackBonus,5)
    loseStrength(a,c.state,2)
    loseStrength(a,c.state,2)
    assert.equal(a.strength,10)
    assert.equal(a.srd.grappleBonus,3)
    assert.equal(a.srd.skills.ath.total,3)
    assert.equal(a.saveBonuses.str,3)
    assert.equal(sword.attackBonus,3)
    assert.equal(c.mean(sword),normal-2)
    assert.equal(sword.damageFormula.split("(").length,before[0].split("(").length+1)
    assert.equal(finesse.attackBonus,4)
    assert.ok(finesse.tags.includes("dex") && finesse.attacks[0].tags.includes("dex"))
    assert.equal(c.mean(finesse),light-1)
    removeStrengthLoss(a)
    assert.deepEqual([sword.damageFormula,finesse.damageFormula],before)
    assert.equal(a.srd.grappleBonus,5)
    assert.equal(finesse.attackBonus,5)
})

check("a potion can expire during a form without clearing prior or subsequent Strength loss",async()=>{
    const {loseStrength,removeStrengthLoss}=await import("../../scripts/srd/giant-strength.mjs")
    for (const useForm of [false,true]){
        const c=await load([frost,"longsword"],{str:14})
        const a=c.actor,base=c.action(1).damageFormula
        loseStrength(a,c.state,3)
        assert.ok(c.consume(0))
        assert.equal(a.strength,20)
        loseStrength(a,c.state,2)
        assert.equal(a.strength,18)
        assert.equal(c.action(1).attackBonus,7)
        if(useForm)assert.ok(transform({...c,key:"wild-shape",action:{id:"shape",srd:{key:"wild-shape"}}},a))
        c.expire()
        if(useForm)detach(c,a.srdForm)
        assert.equal(a.strength,9)
        assert.equal(a.abilityMods.str,-1)
        assert.equal(c.action(1).attackBonus,2)
        removeStrengthLoss(a)
        assert.equal(a.strength,14)
        assert.equal(c.action(1).damageFormula,base)
        assert.equal(c.action(1).attackBonus,5)
    }
})
