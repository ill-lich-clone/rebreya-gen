import test from "node:test"
import assert from "node:assert/strict"
import {item} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"

function caster(...spells) {
    const actor={id:"wizard",name:"Mage",type:"character",items:spells,system:{
        details:{level:3},attributes:{hp:{value:15,max:15},prof:2,spellcasting:"int",spelldc:14},
        bonuses:{rsak:{attack:"+2"},msak:{attack:"1"}},
        abilities:{int:{mod:3},cha:{mod:1},dex:{mod:0}},spells:{spell1:{level:1,value:3,max:4}}
    }}
    return FoundryActorAdapter.fromActor(actor)
}

function bolt(id,attack={},other={},ability="int") {
    const activity={id:"fire",type:"attack",activation:{type:"action"},range:{value:120},damage:{parts:[["1d10","fire"]]},
        attack:{type:{value:"ranged",classification:""},...attack},...other}
    return {...item("fire-bolt",{ability,activities:[activity]}),id}
}

test("SRD attacks retain per-copy Activity values, prefer prepared data and never add a bonus twice",()=>{
    let calls=0
    const mage=caster(bolt("class"),bolt("flat",{flat:true,bonus:"9"}),
        bolt("prepared",{}, {getAttackData:()=>{calls++;return {parts:["3","2","5"]}}}),
        bolt("species",{},{},"cha"),bolt("zero",{flat:true,bonus:"0"}))
    const lookup=id=>mage.actions.find(a=>a.srd?.key==="fire-bolt" && a.sourceId===id)?.attackBonus
    assert.deepEqual(["class","flat","prepared","species","zero"].map(lookup),[7,9,10,5,0])
    assert.equal(calls,1)
    assert.equal(mage.cloneForRun(0).actions.find(a=>a.sourceId==="flat").attackBonus,9)
})

test("save-only activities keep prepared DC and explicit formulas even with no authored damage",()=>{
    const save=(id,dc)=>({...item("hold-person",{activities:[{id:"hold",type:"save",
        activation:{type:"action"},save:{ability:"wis",dc},range:{value:60}}]}),id})
    const mage=caster(save("override",{value:18,calculation:"spellcasting"}),save("flat",{formula:"15+1",calculation:""}),
        save("normal",{calculation:"spellcasting",formula:""}))
    assert.deepEqual(["override","flat","normal"].map(id=>mage.actions.find(a=>a.sourceId===id)?.saveDC),[18,16,14])
})
