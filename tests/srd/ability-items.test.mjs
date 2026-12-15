import assert from "node:assert/strict"
import {check,item} from "./device-fixture.mjs"
import {item as feature} from "./duel.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {effect,detach} from "../../scripts/srd/core.mjs"

const head="headband-of-intellect",amulet="amulet-of-health"
const stones={str:"strength",dex:"agility",con:"fortitude",int:"intellect",wis:"insight",cha:"leadership"}
const stone=k=>"ioun-stone-of-"+stones[k]
const keys=[head,amulet,...Object.keys(stones).map(stone)]
const ability=(value=14)=>({value,mod:Math.floor((value-10)/2)})
function read(keys,change=()=>{},extras=[]) {
    const gear=keys.map((k,i)=>({...item(k),id:"item"+i}))
    const abilities=Object.fromEntries(Object.keys(stones).map(k=>[k,ability()]))
    const doc={type:"character",id:"pc",name:"pc",items:[...gear,{type:"class",system:{identifier:"wizard",levels:5}},...extras],
        system:{details:{level:5},abilities,attributes:{hp:{value:37,max:45},prof:3,
            spellcasting:"int",spelldc:13,init:{total:2},ac:{calc:"default"}}}}
    change(doc,gear,abilities,doc.system.attributes)
    const source=JSON.stringify(doc)
    const actor=imported(doc)
    assert.equal(JSON.stringify(doc),source)
    return actor
}
const slot=(a,k)=>a.actions.find(t=>t.srd?.key===k || t.sourceId===k)

check("each of six 2014 stones grants +2 to its own score once, capped at 20 while a higher score stands",()=>{
    for (const k of Object.keys(stones)) for(const [start,want] of [[14,3],[17,4],[18,5],[19,5],[20,5],[22,6]]) {
        const a=read([stone(k),stone(k)],(d,g,v)=>{v[k]=ability(start);v[k].proficient=1})
        assert.equal(a.abilityMods[k],want,k+" "+start)
        assert.equal(a.saveBonuses[k],want+3)
        for(const other of Object.keys(stones)) if (other!==k) assert.equal(a.abilityMods[other],2)
        if(k==="str") assert.equal(a.strength,Math.max(start,Math.min(20,start+2)))
    }
})

check("the headband and amulet set a floor, respecting native scores, other sources, repeated equipment and higher strength",()=>{
    for(const [start,expected] of [[9,19],[14,19],[19,19],[20,20],[22,22]]) {
        const a=read([head,amulet],(d,g,v)=>{v.int=ability(start);v.con=ability(start)})
        assert.equal(a.srd.intelligence,expected)
        assert.equal(a.abilityMods.int,ability(expected).mod)
        assert.equal(a.abilityMods.con,ability(expected).mod)
    }
    assert.equal(read([stone("int"),head]).srd.intelligence,19)
    assert.equal(read([head,stone("int")],(d,g,v)=>v.int=ability(18)).srd.intelligence,20)
    const strong=read([stone("str"),"belt-of-hill-giant-strength"])
    assert.equal(strong.strength,21)
    assert.equal(strong.abilityMods.str,5)
})

check("every stat source accepts Main and localization and needs actual available, worn, attuned 2014 equipment",()=>{
    for(const key of keys) {
        const k=key===head?"int":key===amulet?"con":Object.keys(stones).find(t=>stone(t)===key)
        const main=read([key],(d,[g])=>{
            g.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"t",rowId:"r",sourceUuid:g._stats.compendiumSource}}}
            g.name="Перевод";g.system.identifier="translated"
            delete g._stats
        })
        assert.equal(main.abilityMods[k],key===head || key===amulet?4:3,key)
        for (const off of [g=>delete g._stats,g=>g.system.source.rules="2024",g=>g.system.identified=false,
            g=>g.system.equipped=false,g=>g.system.quantity=0,g=>g.system.attuned=false,g=>g.type="loot",
            g=>g.system.magicAvailable=false,g=>g.system.type.value="wand",g=>g._stats.compendiumSource="Item.broken"]) {
            assert.equal(read([key],(d,[g])=>off(g)).abilityMods[k],2,key+" "+off)
        }
        if(key!==head) for (const change of [e=>e.disabled=true,e=>e.isSuppressed=true,e=>e.transfer=false,e=>e.system.changes[0].value=9])
            assert.equal(read([key],(d,[g])=>change(g.effects[0])).abilityMods[k],2,key+" "+change)
    }
})

check("prepared actors retain their actual numbers once, including HP, static additions and naturally higher scores",()=>{
    for (const k of Object.keys(stones)) {
        const a=read([stone(k)],(d,g,v,s)=>{
            d._source={system:{abilities:structuredClone(v)}}
            v[k]={...ability(16),save:{value:8}}
            if(k==="con") s.hp={value:42,max:50}
            if(k==="int") s.spelldc=14
            if(k==="dex"){s.init.total=5;s.ac.value=15}
        })
        assert.equal(a.abilityMods[k],3,k)
        assert.equal(a.saveBonuses[k],8)
        if (k==="con") assert.deepEqual([a.currentHP,a.maxHP],[42,50])
        if (k==="int") assert.equal(a.srd.spellDC,14)
        if (k==="dex") assert.deepEqual([a.AC,a.initiativeBonus],[15,5])
    }
    const prepared=read([amulet],(d,g,v,s)=>{
        d._source={system:{abilities:{con:ability()}}}
        v.con=ability(19)
        s.hp={value:47,max:55}
    })
    assert.deepEqual([prepared.maxHP,prepared.baseMaxHP,prepared.currentHP],[55,55,47])
    const overflow=read([stone("wis")],(d,g,v)=>{
        d._source={system:{abilities:{wis:ability(20)}}}
        v.wis=ability(22)
    })
    assert.equal(overflow.abilityMods.wis,5)
})

check("Constitution changes hit point maximum by class levels and never wakes or revives a dying character",()=>{
    for (const [hp,now] of [[45,55],[37,47],[0,0]]) {
        const a=read([amulet],(d,g,v,s)=>s.hp.value=hp)
        assert.deepEqual([a.maxHP,a.baseMaxHP,a.currentHP],[55,55,now])
        assert.equal(a.saveBonuses.con,4)
        const clone=trial(a).sim.combatants[0]
        assert.equal(clone.maxHP,55)
    }
    const npc=read([amulet],d=>{d.type="npc";d.system.details={cr:9};d.items.pop()})
    assert.deepEqual([npc.maxHP,npc.currentHP],[45,37])
    const dead=read([amulet],(d,g,v,s)=>{s.hp.value=0;s.death={failure:3}})
    assert.equal(dead.currentHP,0)
    assert.ok(dead.dead)
})

check("Dexterity changes actual arrows, initiative and light armor, respecting caps, expertise, static and fixed armor",()=>{
    for (const [armor,ac] of [[null,13],["leather-armor",14],["scale-mail",16],["plate-armor",18]]) {
        const extras=[item("longbow"),item("arrow")]
        if (armor) extras.push(item(armor))
        const actor=read([stone("dex")],(d,g,v,s)=>{
            s.init.total=6
            d.system.traits={weaponProf:{value:["longbow"]}}
            d.system.skills={ste:{value:2,total:9},acr:{value:1}}
            v.dex.save={value:6}
        },extras)
        assert.equal(actor.AC,ac,armor)
        assert.equal(actor.initiativeBonus,7)
        assert.equal(actor.srd.skills.ste.total,10)
        assert.equal(actor.stealth,10)
        assert.equal(actor.srd.skills.acr.total,6)
        assert.equal(actor.saveBonuses.dex,7)
        const action=slot(actor,"longbow")
        assert.equal(action.attackBonus,6)
        const {sim,roller,target,state,roundStats}=trial(actor)
        target.position.x=6
        roller.d20Result=()=>({value:6,rolls:[6]})
        assert.ok(sim.resolveAttackDamage(state,actor,target,action,roller,roundStats,action.attacks[0]))
        assert.equal(target.currentHP,145)
        assert.equal(actor.pools["quantity:arrow"],0)
    }
    const fixed=read([stone("dex")],(d,g,v,s)=>s.ac={calc:"flat",flat:17,value:17})
    assert.equal(fixed.AC,17)
    const automatic=read([stone("dex")],(d,g,v,s)=>s.ac={calc:"default",value:15})
    assert.equal(automatic.AC,16)
})

check("the headband modifies attacks, DC, class saves and investigation without overwriting custom values",()=>{
    const bolt=item("fire-bolt","spells"),save=item("burning-hands","spells")
    const actor=read([head],(d,g,v,s)=>{
        v.int.save={value:6}
        d.system.skills={inv:{total:7}}
        s.spelldc=14
    },[bolt,save])
    assert.equal(actor.srd.intelligence,19)
    assert.equal(actor.srd.spellDC,16)
    assert.equal(actor.srd.skills.inv.total,9)
    assert.equal(actor.saveBonuses.int,8)
    assert.equal(slot(actor,"burning-hands").saveDC,16)
    assert.equal(slot(actor,"fire-bolt").attackBonus,7)
    const c=trial(actor)
    c.target.position.x=5
    c.roller.d20Result=()=>({value:5,rolls:[5]})
    assert.ok(c.cast(slot(actor,"fire-bolt")))
    assert.equal(c.target.currentHP,144)
    Object.values(save.system.activities)[0].save.dc={value:18,calculation:"",formula:"18"}
    Object.values(bolt.system.activities)[0].attack={flat:true,bonus:"12",type:{value:"ranged",classification:"spell"}}
    const fixed=read([head],undefined,[bolt,save])
    assert.equal(slot(fixed,"fire-bolt").attackBonus,12)
    assert.equal(slot(fixed,"burning-hands").saveDC,18)
})

check("mental item contributions leave with merged equipment and return exactly once, including retained spells",()=>{
    const actor=read([stone("wis"),head],(d,g,v,s)=>{
        d.items.find(i=>i.type==="class").system={identifier:"druid",levels:18}
        d.system.details.level=18
        s.spellcasting="wis"
        d.system.skills={prc:{total:5,passive:15}}
    },[feature("wild-shape"),feature("beast-spells"),item("produce-flame","spells")])
    const c=trial(actor)
    c.target.position.x=6
    assert.equal(actor.passivePerception,16)
    const a=slot(actor,"produce-flame")
    assert.equal(a.attackBonus,6)
    for(let i=0;i<2;i++) {
        const form={...c,key:"wild-shape",action:slot(actor,"wild-shape"),rule:{rounds:10}}
        assert.ok(transform(form,actor))
        assert.equal(actor.srd.intelligence,14)
        assert.equal(actor.abilityMods.int,2)
        assert.equal(actor.abilityMods.wis,2)
        assert.equal(actor.srd.mod,2)
        assert.equal(actor.srd.spellDC,13)
        assert.equal(slot(actor,"produce-flame").attackBonus,5)
        detach(c,effect(actor,"wild-shape"))
        assert.equal(actor.srd.intelligence,19)
        assert.equal(actor.abilityMods.wis,3)
        assert.equal(actor.srd.mod,3)
        assert.equal(actor.srd.spellDC,14)
        assert.equal(slot(actor,"produce-flame").attackBonus,6)
    }
})

check("prepared activity numbers follow a new score but independent static attack and damage parts are preserved",()=>{
    for (const roll of [null,["2","3"],["@mod","3"],["@abilities.int.mod","3"]]) {
        const bolt=item("fire-bolt","spells"),save=item("burning-hands","spells")
        const atk=Object.values(bolt.system.activities)[0]
        atk.labels={modifier:"+5"}
        if (roll) atk.getAttackData=()=>({parts:roll})
        Object.values(save.system.activities)[0].save.dc={value:13,calculation:"spellcasting"}
        const actor=read([head],undefined,[bolt,save])
        assert.equal(slot(actor,"fire-bolt").attackBonus,7,String(roll))
        assert.equal(slot(actor,"burning-hands").saveDC,15)
    }
    const bow=item("longbow")
    const action=Object.values(bow.system.activities)[0]
    action.getAttackData=()=>({parts:["2","3"]})
    action.labels={damages:[{type:"piercing",formula:"1d8 + 2"},{type:"fire",formula:"3"}]}
    const arch=read([stone("dex")],undefined,[bow,item("arrow")])
    const a=slot(arch,"longbow")
    assert.equal(a.attackBonus,6)
    const c=trial(arch)
    assert.deepEqual(c.sim.rollDamageParts(c.roller,a.attacks[0],a).map(p=>p.amount),[5,3])
})

check("a native Foundry stat without a separate source stays authoritative for an active transfer",()=>{
    const actor=read([stone("wis"),head],(d,g,v)=>{
        d.documentName="Actor"
        d.getRollData=()=>({})
        v.wis=ability(16)
    })
    assert.equal(actor.abilityMods.wis,3)
    assert.equal(actor.abilityMods.int,4)
})

check("raw unarmored monk and barbarian AC uses the right ability, including shield eligibility",()=>{
    for(const [key,calc,shield,want] of [
        [stone("wis"),"unarmoredMonk",false,15],[amulet,"unarmoredBarb",false,16],
        [stone("wis"),"unarmoredMonk",true,14],[amulet,"unarmoredBarb",true,18]
    ]) {
        const extras=shield?[item("shield")]:[]
        const a=read([key],(d,g,v,s)=>{
            d.items.find(i=>i.type==="class").system.identifier=calc==="unarmoredMonk"?"monk":"barbarian"
            s.ac={calc}
        },extras)
        assert.equal(a.AC,want,calc+" shield="+shield)
    }
})

check("duplicate applied stone transfers cannot inflate prepared ability, save, AC, HP or spell DC",()=>{
    for (const key of Object.keys(stones)) {
        const a=read([stone(key),stone(key)],(d,g,v,s)=>{
            d._source={system:{abilities:structuredClone(v)}}
            v[key]={...ability(18),save:{value:7}}
            if(key==="dex") {s.ac.value=14;s.init.total=4}
            if(key==="con") s.hp={value:47,max:55}
            if(key==="int") s.spelldc=15
        })
        assert.equal(a.abilityMods[key],3,key)
        assert.equal(a.saveBonuses[key],6)
        if(key==="dex") assert.deepEqual([a.AC,a.initiativeBonus],[13,3])
        if(key==="con") assert.deepEqual([a.currentHP,a.maxHP],[42,50])
        if(key==="int") assert.equal(a.srd.spellDC,14)
    }
})
