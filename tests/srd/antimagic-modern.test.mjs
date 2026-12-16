import test from "node:test"
import assert from "node:assert/strict"
import {arena} from "./antimagic-fixture.mjs"
import {fighter} from "./duel.mjs"
import {imported} from "../../tools/combat-origin-context.mjs"
import {canSee,has} from "../../scripts/srd/core.mjs"
import {registerPower,syncPower} from "../../scripts/srd/staff-power.mjs"
import {spellAim} from "../../scripts/srd/aim-items.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {getSaveBonus} from "../../scripts/combat/actor-stats.mjs"
import {resistsDamage} from "../../scripts/combat/damage-traits.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"

function document(items=[],ac={},effects=[]) {
    return {id:"held",name:"Held",type:"character",items,effects,system:{details:{level:5},
        attributes:{hp:{max:60,value:60},ac:{calc:"default",...ac}},abilities:{dex:{mod:2},con:{mod:2}}}}
}

const add=(key,value)=>({key,type:"add",value})
const applied=(effect)=>({active:true,transfer:true,system:{magical:true},...effect})
const worn=(id,properties=[],over={})=>({id,name:id,type:"equipment",system:{equipped:true,identified:true,
    attuned:true,quantity:1,type:{value:"trinket"},properties,...over}})
function cycle(c,read){
    const before=read(c.hero),f=c.field(),during=read(c.hero)
    c.remove(f)
    return [before,during,read(c.hero)]
}

test("схема dnd5e 6.0.6 сохраняет четыре новых пути Благословения, вместе они дают одну кость",()=>{
    const changes=["rwak","msak","mwak","rsak"].map(k=>add("system.rolls.attack."+k+".bonus","1d4"))
    const card={_id:"bless",duration:{rounds:10},system:{magical:true,
        changes:[...changes,add("system.rolls.ability.save.bonus","1d4")]}}
    const c=arena({x:3,hero:imported(document([],{},[card]))})
    const rolls=t=>[c.sim.rollActiveAttackBonus(c.state,t,c.roller).total,c.sim.rollActiveSaveBonus(c.state,t,"dex",c.roller).total]
    assert.deepEqual(cycle(c,rolls),[[3,3],[0,0],[3,3]])
})

test("применимый переносимый эффект предмета сохраняет происхождение статуса, не удваивая прибавки к КД и спасброскам",()=>{
    for(const prepared of [false,true]){
        const ring=worn("ring",new Set(["mgc"]))
        const effect=applied({_id:"z",statuses:new Set(["invisible"]),system:{magical:true,
            changes:[add("system.attributes.ac.bonus",1),add("system.rolls.ability.save.bonus",1)]}})
        const inactive=applied({active:false,statuses:["paralyzed"]})
        ring.effects=[effect,inactive]
        const doc=document([ring],prepared?{value:13}:{})
        if (prepared){
            doc.system.abilities.dex.save={value:3}
            doc.statuses=new Set(["invisible","prone"])
            doc.allApplicableEffects=function*(){ yield effect; yield inactive }
            Object.defineProperty(effect,"parent",{value:ring})
        }
        const c=arena({x:3,hero:imported(doc)})
        const read=t=>[getArmorClass(t),getSaveBonus(t,"dex"),has(t,"invisible"),has(t,"prone"),has(t,"paralyzed")]
        const full=[13,3,true,prepared,false]
        assert.deepEqual(cycle(c,read),[full,[12,2,false,prepared,false],full])
    }
})

test("предмет со свойством mgc распознаётся по ссылке, исключение артефакта читается из rarities",()=>{
    for(const artifact of [false,true]){
        const item=worn("mantle",new Set(["mgc"]),{rarities:new Set(artifact?["artifact"]:["rare"])})
        const active={id:"z",origin:"Actor.held.Item.mantle",statuses:["invisible"]}
        const c=arena({x:3,hero:imported(document([item],{},[active]))})
        assert.deepEqual(cycle(c,t=>has(t,"invisible")),[true,artifact,true])
    }
})

test("в подготовленной КД участвуют только выбранные самой системой доспехи и щит",()=>{
    const armor=(id,type,base,bonus=0)=>worn(id,bonus?["mgc"]:[],{magicAvailable:!!bonus,type:{value:type},armor:{value:base+bonus,magicalBonus:bonus}})
    const a=armor("plain","heavy",16),b=armor("magic","heavy",16,2),s=armor("shield","shield",2),m=armor("magicShield","shield",2,1)
    const items=[a,b,s,m]
    for(const [ac,expected] of [
        [{value:18,calc:"armored",equippedArmor:a,equippedShield:s},18],
        [{value:21,calc:"armored",equippedArmor:b,equippedShield:m},18],
        [{value:22,calc:"natural",formula:"@attributes.ac.flat",equippedArmor:b,equippedShield:m},21],
        [{value:17,override:17,equippedArmor:b,equippedShield:m},17],
        [{value:21,min:20,equippedArmor:b,equippedShield:m},20]
    ]){
        const c=arena({x:3,hero:imported(document(items,ac))})
        assert.deepEqual(cycle(c,t=>getArmorClass(t)),[ac.value,expected,ac.value])
    }
})

test("открытие двери третьим участником тут же меняет защиту и скорость неподвижного союзника",()=>{
    const friend=fighter("ally","party",[],{position:{x:4,y:4}})
    const walls=[{id:"gate",_id:"gate",c:[400,0,400,1100],door:1,ds:0,move:1,sight:1,light:1}]
    const c=arena({x:4,extra:[friend],walls})
    c.spell("longstrider")
    c.buff("shield-of-faith",{acBonus:2})
    c.field()
    const check=()=>[getArmorClass(c.hero),c.hero.speed]
    assert.deepEqual(check(),[14,40])
    assert.ok(changeDoor(c.sim,c.state,friend,"gate",true))
    assert.deepEqual(check(),[12,30])
    assert.ok(changeDoor(c.sim,c.state,friend,"gate",false))
    assert.deepEqual(check(),[14,40])
})

test("обычная невидимость продолжает скрывать цель после подавления кольца и пыли, с картой и без неё",()=>{
    for(const key of ["srdRingVeil","srdDust","srdVeil"]){
        const c=arena({x:3}),t=c.hero
        t.conditions=[{id:"invisible",magical:true}]
        t[key]=true
        const seen=()=>[c.state.world.canSee(c.actor,t),canSee({state:{},sim:c.sim},c.actor,t)]
        assert.deepEqual(seen(),[false,false])
        const field=c.field()
        assert.deepEqual(seen(),[true,true])
        t.conditions.push({id:"invisible"})
        assert.ok(has(t,"invisible"))
        assert.deepEqual(seen(),[false,false])
        c.remove(field)
        assert.deepEqual(seen(),[false,false])
    }
})

test("подготовленное сопротивление сохраняет второй источник с собственным сроком, даже если он немагический",()=>{
    const protection=(magical,rounds)=>({id:"ward"+rounds,duration:{rounds},system:{magical,
        changes:[add("system.traits.dr.value","fire"),add("system.traits.di.value","acid")]}})
    const doc=document([],{},[protection(true,1),protection(false,2)])
    doc._source={system:{traits:{dr:{value:[]},di:{value:[]}}}}
    doc.system.traits={dr:{value:["fire"]},di:{value:["acid"]}}
    const c=arena({x:3,hero:imported(doc)}),t=c.hero
    const read=()=>[resistsDamage(t,"fire"),resistsDamage(t,"acid")]
    assert.deepEqual(read(),[true,true])
    const field=c.field()
    assert.deepEqual(read(),[true,true])
    c.sim.expireActiveEffects(t,c.state,c.roller)
    c.remove(field)
    assert.deepEqual(read(),[true,true])
    c.sim.expireActiveEffects(t,c.state,c.roller)
    assert.deepEqual(read(),[false,false])
})

test("Благословение с известным источником на листе не даёт вторую к4 вместе с новым заклинанием",()=>{
    for(const origin of ["Actor.held.Item.chosen","Compendium.dnd5e.spells.Item.8dzaICjGy6mTUaUr"]){
        const spell={type:"spell",id:"chosen",name:"Иное имя",system:{level:1,identifier:"bless"}}
        const changes=["mwak","rwak","msak","rsak"].map(k=>add("system.bonuses."+k+".attack","1d4"))
        const card={origin,id:"abc",system:{magical:true,changes:[...changes,add("system.bonuses.abilities.save","1d4")]}}
        const c=arena({x:3,hero:imported(document([spell],{},[card]))})
        const rolls=t=>[c.sim.rollActiveAttackBonus(c.state,t,c.roller).total,c.sim.rollActiveSaveBonus(c.state,t,"con",c.roller).total]
        assert.deepEqual(rolls(c.hero),[3,3])
        c.buff("bless",{concentration:false})
        assert.deepEqual(cycle(c,rolls),[[3,3],[0,0],[3,3]])
    }
})

test("связанный статус onSave сохраняется при успехе, но по-прежнему подавляется в поле",()=>{
    for(const onSave of [false,true]){
        const source={type:"feat",id:"stare",name:"Gaze",effects:[{_id:"hit",statuses:["blinded"],system:{magical:true}}],
            system:{activation:{type:"action"},activities:[{type:"save",id:"gaze",name:"Gaze",activation:{type:"action"},
                save:{ability:"wis",dc:{value:12}},damage:{parts:[]},effects:[{_id:"hit",onSave}],duration:{value:2},range:{value:30},target:{value:1}}]}}
        const c=arena({x:3}),t=c.hero
        const action=imported(document([source])).cloneForRun().actions.find(a=>a.sourceId==="stare")
        assert.equal(action.conditionPayload.id,"blinded")
        const cast=d20=>{
            c.roller.d20=()=>d20
            c.sim.resolveSaveDamage(c.state,c.actor,t,action,c.roller,c.roundStats)
        }
        cast(20)
        assert.equal(!!has(t,"blinded"),onSave)
        cast(1)
        assert.deepEqual(cycle(c,x=>!!has(x,"blinded")),[true,false,true])
    }
})

test("неактивное зачарование и принудительная КД не становятся вычитаемыми прибавками",()=>{
    for(const [ac,active] of [[{value:17,override:17},true],[{value:17},false],[{flat:17},true]]){
        const ring=worn("protection",["mgc"])
        ring.effects=[applied({active,system:{magical:true,changes:[add("system.attributes.ac.bonus","1")]}})]
        const c=arena({x:3,hero:imported(document([ring],ac))})
        assert.deepEqual(cycle(c,t=>getArmorClass(t)),[17,17,17])
    }
})

test("атакующий бонус Посоха силы из system.rolls учитывается только один раз и гасится полностью",()=>{
    const c=arena({x:3})
    const staff=worn("staff",["mgc"])
    staff.effects=[applied({system:{magical:true,changes:["rsak","msak"].map(k=>add("system.rolls.attack."+k+".bonus","2"))}})]
    const doc=document([staff])
    doc.system.rolls={attack:{rsak:{bonus:2},msak:{bonus:2}}}
    const t=c.hero
    registerPower(t,doc,staff,rows=>rows)
    const read=()=>["rsak","msak"].map(k=>2+(spellAim(c.state,t,{tags:[k]})?.bonus??0))
    assert.deepEqual(read(),[2,2])
    const f=c.field()
    syncPower(t,true)
    assert.deepEqual(read(),[0,0])
    c.remove(f)
    syncPower(t,false)
    assert.deepEqual(read(),[2,2])
})

test("длительность v14 учитывает units, точный остаток времени и флаг окончания, даже в сфере",()=>{
    for(const duration of [{value:3,units:"rounds",remaining:2},{value:12,units:"seconds"},
        {value:1,units:"minutes",remaining:1,secondsRemaining:7},{value:2,units:"turns",remaining:2}]){
        const card={id:"short",duration,statuses:["blinded"],system:{magical:true,changes:[add("system.attributes.ac.bonus",2)]}}
        const ended={id:"old",duration:{value:40,units:"rounds",expired:true},statuses:["prone"],system:{magical:true}}
        const c=arena({x:3,hero:imported(document([],{},[card,ended]))}),t=c.hero
        assert.equal(t.activeEffects[0].remainingRounds,2)
        assert.equal(t.conditions.find(e=>e.id==="blinded").remainingRounds,2)
        assert.equal(!!has(t,"prone"),false)
        assert.equal(getArmorClass(t),14)
        const f=c.field()
        for(let i=0;i<2;i++) c.sim.expireActiveEffects(t,c.state,c.roller)
        c.remove(f)
        assert.equal(getArmorClass(t),12)
        assert.equal(!!has(t,"blinded"),false)
    }
})

test("связанный спасбросок берёт минуты с эффекта при пустой длительности действия, несколько стадий не сворачиваются в первую",()=>{
    const card=(multiple=false)=>{
        const effects=[{_id:"freeze",statuses:["restrained"],system:{magical:true},duration:{value:1,units:"minutes"}}]
        if (multiple) effects.push({_id:"stone",statuses:["petrified"],system:{magical:true}})
        const item={type:"feat",id:"stages",name:"Unrelated label",effects,system:{activation:{type:"action"},
            activities:[{type:"save",id:"gas",name:"Gas",activation:{type:"action"},save:{ability:"con",dc:{value:12}},
            damage:{parts:[]},duration:{value:"",units:"disp"},effects:effects.map(e=>({_id:e._id})),range:{value:30},target:{value:1}}]}}
        return imported(document([item])).actions.find(a=>a.sourceId==="stages" && a.executable)
    }
    assert.equal(card()?.conditionPayload?.durationRounds,10)
    assert.equal(card(true),undefined)
})
