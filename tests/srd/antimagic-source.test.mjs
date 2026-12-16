import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel,CombatantModel} from "../../scripts/combat-simulator.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {attach} from "../../scripts/srd/core.mjs"
import {imported} from "../../tools/combat-origin-context.mjs"
import {setup} from "./duel.mjs"

function roundTrip(t) {
    const {combatants}=readPreset(JSON.stringify({version:2,combatants:[t]}),true)
    return new CombatantModel(combatants[0]).cloneForRun()
}

test("симулятор сохраняет system.magical у действующих статусов dnd5e и не оживляет отключённые",()=>{
    const status=(id,magical,over={})=>({id,statuses:new Set([id]),system:{magical},...over})
    const data={id:"t",type:"character",items:[],system:{attributes:{hp:{value:20,max:20}}},
        effects:[status("blinded",true),status("frightened",false),status("restrained",true,{disabled:true}),
            status("stunned",true,{isSuppressed:true})]}
    const actor=imported(data)
    for(const t of [actor,roundTrip(actor)]){
        assert.deepEqual(t.conditions.map(c=>c.id),["blinded","frightened"])
        assert.equal(t.conditions[0].magical,true)
        assert.notEqual(t.conditions[1].magical,true)
    }
    assert.equal(data.effects[0].magical,undefined)
})

test("тег магии проходит через действие, условие, пассивный эффект и старый пресет",()=>{
    const actor=new CombatantModel({id:"x",team:"party",maxHP:25,
        conditions:[{id:"restrained",tags:["magical"]}],
        activeEffects:[{kind:"plain",magical:true},{kind:"unknown",system:{magical:true}},
            {kind:"other",tags:["магический"]},{kind:"buff",spellLevel:1},{kind:"rage",label:"Магический гнев"}],
        passiveEffects:[{kind:"aura-of-protection",magical:true}],
        actions:[{name:"manual",type:"condition",conditionPayload:{id:"blinded",magical:true}},
            {name:"Spell",type:"effect",tags:["spell"],effect:{kind:"buff"}},
            {name:"Power",type:"effect",effect:{kind:"same",tags:["magical"]}}]})
    for(const t of [actor,roundTrip(actor)]){
        assert.deepEqual(t.activeEffects.map(e=>!!e.magical),[true,true,true,true,false])
        assert.equal(t.conditions[0].magical,true)
        assert.equal(t.passiveEffects[0].magical,true)
        assert.equal(t.actions[0].conditionPayload.magical,true)
        assert.equal(t.actions[1].effect.magical,true)
        assert.equal(t.actions[2].effect.magical,true)
    }
})

test("новые эффекты заклинания, магического предмета и способности размечаются по источнику",()=>{
    for(const [key,props,expected] of [
        ["spell",{tags:["spell"]},true],["potion",{tags:["potion","magicItem"]},true],
        ["innate",{srd:{magical:true}},true],["custom",{magical:true},true],
        ["ordinary",{tags:["buff"],damageType:"fire"},false]]){
        const c=setup([])
        const action=new CombatActionModel({id:key,name:key,type:"effect",...props,
            effect:{kind:"sample",durationRounds:3,targetTeam:"allies"}})
        c.sim.resolveEffectAction(c.state,c.actor,action,c.roller,0,[c.actor])
        assert.equal(!!c.actor.activeEffects.at(-1).magical,expected,key)
    }
})

test("SRD и вложенные эффекты несут один признак, обычная способность остаётся обычной",()=>{
    for (const [key,expected] of [["mage-armor",true],["rage",false]]){
        const c=setup([key])
        if(key==="rage") c.action=new CombatActionModel({id:"r",type:"effect",srd:{key},tags:["rage"]})
        assert.ok(c.action,key)
        const e=attach(c,c.actor,{activeEffect:{acBonus:1}})
        assert.equal(!!e.magical,expected,key)
        assert.equal(!!c.actor.activeEffects.at(-1).magical,expected,key)
    }
})

test("метка берётся только от связанного ActiveEffect и сохраняется для отдельного спасброска",()=>{
    function action(magical,linked=true){
        const effect={_id:"hit",system:{magical},statuses:new Set(["frightened"])}
        const effects=linked?[{_id:"hit"}]:{condition:"frightened",system:{magical}}
        const doc={type:"character",id:"hero",name:"Hero",system:{attributes:{hp:{max:20,value:20}}},
            items:[{type:"feat",id:"stare",name:"Frightening Gaze",
                effects:[{_id:"other",system:{magical:true},statuses:["blinded"]},effect],
                system:{activation:{type:"action"},activities:[{type:"save",id:"gaze",name:"Gaze",activation:{type:"action"},
                    save:{ability:"wis",dc:{value:15}},damage:{parts:[]},effects,duration:{value:2},range:{value:30},target:{value:1}}]}}]}
        return roundTrip(imported(doc)).actions.find(a=>a.sourceId==="stare")
    }
    for(const linked of [true,false]){
        const magical=action(true,linked)
        assert.equal(magical?.conditionPayload?.id,"frightened")
        assert.equal(magical.conditionPayload.magical,true)
        assert.notEqual(action(false,linked)?.conditionPayload?.magical,true)
    }
})

test("источник-артефакт сохраняет исключение, тип урона его не создаёт",()=>{
    const item=new CombatActionModel({name:"gift",type:"effect",tags:["magicItem","artifact"],effect:{kind:"sample"}})
    assert.equal(item.clone().effect.magical,true)
    assert.equal(item.clone().effect.antimagicImmune,true)
    const ordinary=new CombatActionModel({name:"gift",type:"effect",tags:["magicItem"],damageType:"radiant",effect:{kind:"sample"}})
    assert.notEqual(ordinary.effect.antimagicImmune,true)
})
