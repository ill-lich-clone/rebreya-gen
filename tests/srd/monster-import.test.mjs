import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {rawMonster,monster} from "./monster-fixture.mjs"

const check=existsSync(packDirectory) ? test : test.skip
check("raw SRD 2014 monsters retain their real defenses and bonuses at all proficiency thresholds",async()=>{
    for (const [name,ac,pb,str,dex] of [
        ["Guard",16,2,1,1],["Goblin",15,2,-1,2],["Wolf",13,2,1,2],
        ["Ogre",11,2,4,-1],["Veteran",17,2,3,1],["Hill Giant",13,3,5,-1],
        ["Young Red Dragon",18,4,6,0],["Adult Red Dragon",19,6,8,0],["Ancient Red Dragon",22,7,10,0]
    ]) {
        const a=await monster(name)
        assert.deepEqual([a.AC,a.proficiencyBonus,a.abilityMods.str,a.abilityMods.dex],[ac,pb,str,dex],name)
    }
    const captain=await monster("Bandit Captain")
    assert.deepEqual([captain.saveBonuses.str,captain.saveBonuses.dex,captain.saveBonuses.wis,captain.saveBonuses.con],[4,5,2,2])
    const dragon=await monster("Young Red Dragon")
    assert.deepEqual([dragon.saveBonuses.dex,dragon.saveBonuses.con,dragon.saveBonuses.wis,dragon.saveBonuses.cha],[4,9,4,8])
})
check("unprepared attack activities use their actual mode, dice and ability without ghost melee reach",async()=>{
    for(const [name,id,bonus,formula,range] of [
        ["Wolf","bite",4,"2d4+2",5],["Ogre","greatclub",6,"2d8+4",5],
        ["Goblin","scimitar",4,"1d6+2",5],["Guard","spear",3,"1d6+1",5],
        ["Hill Giant","greatclub",8,"3d8+5",10],["Hill Giant","rock",8,"3d10+5",240],
        ["Kobold","sling",4,"1d4+2",120],["Skeleton","shortbow",4,"1d6+2",320],
        ["Veteran","heavy-crossbow",3,"1d10+1",400]
    ]) {
        const doc=await rawMonster(name)
        const before=structuredClone(doc)
        const who=doc.items.find(i=>i.system.identifier===id).id
        const a=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
        const action=a.actions.find(a=>a.sourceId===who && a.type==="attack")
        assert.ok(action,name)
        assert.equal(action.attackBonus,bonus,name+"/"+id)
        assert.equal(action.damageFormula.replaceAll(" ",""),formula,name+"/"+id)
        assert.equal(action.range,range,name+"/"+id)
        assert.equal(action.tags.includes("ranged"),range>10,name+"/"+id)
        assert.equal(action.reach,range<=10?range:5,name+"/"+id)
        assert.deepEqual(doc,before)
    }
})
test("explicit zero and prepared actor data beat the score fallback. A missing shield gives no AC",()=>{
    const doc={id:"npc",type:"npc",items:[
        {type:"equipment",system:{equipped:false,type:{value:"shield"},armor:{value:5}}},
        {type:"equipment",system:{equipped:true,type:{value:"medium"},armor:{value:14}}}
    ],system:{details:{cr:9},attributes:{prof:3,ac:{calc:"default",value:19},hp:{max:5,value:5}},
        abilities:{str:{value:20,mod:0,proficient:1,save:0},dex:{value:18,proficient:1,save:{value:2}}}}}
    const convert=()=>FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    let a=convert()
    assert.deepEqual([a.AC,a.proficiencyBonus,a.abilityMods.str,a.saveBonuses.str,a.saveBonuses.dex],[19,3,0,0,2])
    delete doc.system.attributes.ac.value
    delete doc.system.abilities.dex.save
    a=convert()
    assert.deepEqual([a.AC,a.abilityMods.dex,a.saveBonuses.dex],[16,4,7])
})

const compact=f=>f?.replaceAll(" ","")
function primary(actor,doc,key) {
    const id=doc.items.find(i=>i.system.identifier===key).id
    return actor.actions.find(a=>a.sourceId===id && a.type==="attack" && a.actionSlot==="action")
}
check("natural NPC attacks follow dnd5e ability selection, a fixed zero is valid and none adds no ability",async()=>{
    for(const [name,id,hit,damage,stat] of [
        ["Air Elemental","slam",8,"2d8+5","dex"],["Fire Elemental","touch",6,"2d6+3","dex"],
        ["Dust Mephit","claws",4,"1d4+2","dex"],["Giant Wasp","sting",4,"1d6+2","dex"],
        ["Camel","bite",5,"1d4",null],["Magmin","touch",4,"2d6",null],
        ["Cat","claws",0,"1",null],["Spider","bite",4,"1","dex"],["Giant Bat","bite",5,"1d6+-1+3","dex"],
        ["Ghoul","bite",2,"2d6+2","dex"],["Ghoul","claws",4,"2d4+2","dex"]
    ]) {
        const doc=await rawMonster(name),npc=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
        const a=primary(npc,doc,id)
        const actual=compact(a.damageParts[0]?.formula || a.damageFormula)
        assert.equal(a.attackBonus,hit,name)
        if (name==="Giant Bat") assert.ok(["1d6+2","1d6+-1+3","1d6-1+3"].includes(actual),actual)
        else assert.equal(actual,damage,name)
        if (stat) assert.ok(a.tags.includes(stat),name)
        else if (["Magmin","Camel"].includes(name)) assert.ok(!a.tags.some(t=>t==="str" || t==="dex"))
        if (name==="Air Elemental") {
            const strikes=npc.actions.find(a=>a.tags.includes("multiattack")).attacks
            assert.deepEqual(strikes.map(s=>[s.attackBonus,compact(s.damageFormula)]),[[8,"2d8+5"],[8,"2d8+5"]])
        }
    }
})

check("a natural attack honors explicit abilities and bonuses, authored formulas and prepared rolls",async()=>{
    const doc=await rawMonster("Air Elemental")
    const weapon=doc.items.find(i=>i.system.identifier==="slam")
    const activity=Object.values(weapon.system.activities).find(a=>a.type==="attack")
    const action=()=>primary(FoundryActorAdapter.fromActor(doc,{team:"enemy"}),doc,"slam")
    activity.attack.ability="str"
    activity.attack.bonus="2"
    weapon.system.damage.base.custom={enabled:true,formula:"3d6 + @mod + 7"}
    assert.ok(action().tags.includes("str"))
    assert.equal(action().attackBonus,7)
    assert.equal(compact(action().damageFormula),"3d6+2+7")
    weapon.system.damage.base.custom.formula="2d10+9"
    assert.equal(compact(action().damageFormula),"2d10+9")
    activity.attack.ability=""
    activity.attack.type.classification="spell"
    doc.system.attributes.spellcasting="int"
    assert.ok(action().tags.includes("int"))
    activity.getAttackData=()=>({parts:["17"]})
    assert.equal(action().attackBonus,17)
})

check("NPC reach uses item and override ranges, retaining a real zero and exact tentacle source",async()=>{
    for(const [name,id,feet] of [
        ["Giant Octopus","tentacles",15],["Couatl","constrict",10],
        ["Ancient Red Dragon","tail",20],["Young Black Dragon","bite",10],
        ["Spider","bite",5],["Triceratops","gore",5],["Swarm of Rats","bites",0]
    ]) {
        const doc=await rawMonster(name)
        const attack=()=>primary(FoundryActorAdapter.fromActor(doc,{team:"enemy"}),doc,id)
        const a=attack()
        assert.deepEqual([a.range,a.reach],[feet,feet],name)
        if (name!=="Giant Octopus") continue
        const i=doc.items.find(i=>i.system.identifier===id)
        doc._stats={compendiumSource:"Compendium.other.monsters.Actor."+doc._id}
        assert.equal(attack().range,5)
        delete doc._stats.compendiumSource
        i.system.range.reach=25
        assert.equal(attack().range,25)
        Object.values(i.system.activities)[0].range={override:true,value:"30",units:"ft"}
        assert.equal(attack().range,30)
    }
})
