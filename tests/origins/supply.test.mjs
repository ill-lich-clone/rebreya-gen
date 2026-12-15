import test from "node:test"
import assert from "node:assert/strict"

import {feat,equipped,weapon} from "./equipment.mjs"
import {payShot,previewShots,shotPart} from "../../scripts/srd/weapon-skills.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
const goblin={type:"race",id:"goblin",system:{},flags:{"rebreya-main":{sourceType:"race",raceId:"гоблины"}}}
const bow=()=>weapon("longbow","1d8",["amm","two"],{type:{value:"martialR",baseItem:"longbow"},range:{value:60,long:300,units:"ft"},
    actionType:"rwak",ammunition:{type:"arrow"}})
const arrows=(n=20,id="quiver",effect)=>({type:"consumable",id,name:"Стрелы",system:{type:{value:"ammo",subtype:"arrow"},quantity:n},
    ...effect&&{flags:{"rebreya-gen":{originAmmo:effect}}}})
const sharpened=(id,...items)=>equipped([goblin,feat(2501,{sharpened:id}),...items])
const shot=(a,w)=>shotPart(w.attacks[0],payShot(a,w,()=>{}))
const value=(c,p)=>c.roller.roll(p.damageParts[0].formula)
test("Мастер кустарник усиливает ровно один клинок без придания магических свойств. Выбор не по названию",()=>{
    const doc=weapon("longsword"),raw=JSON.stringify(doc)
    const naked=sharpened(undefined,doc,weapon("dagger")),c=sharpened("longsword",doc,weapon("dagger"))
    for(const id of ["longsword","dagger"]){
        const w=c.get(id),basic=naked.get(id)
        assert.equal(w.attackBonus,basic.attackBonus+Number(id==="longsword"))
        assert.equal(value(c,w),value(c,basic)+Number(id==="longsword"))
        assert.equal(w.tags.includes("magicWeapon"),false)
        for(const part of w.attacks)assert.equal(part.attackBonus,w.attackBonus)
    }
    assert.equal(JSON.stringify(doc),raw)
    assert.equal(sharpened("mace",weapon("mace")).get("mace").attackBonus,sharpened(null,weapon("mace")).get("mace").attackBonus)
})
test("Заточка одного колчана на 20 стрел работает и в предварительной оценке. Не добавляет стрел и не зачаровывает их",()=>{
    const c=sharpened("quiver",bow(),arrows(22),weapon("dagger"))
    const {actor:a}=c,w=c.get("longbow")
    assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    const saved=JSON.stringify(w)
    for(let n=0;n<22;n++){
        const before=a.pools["quantity:quiver"]
        const forecast=previewShots({actor:a},{...w,attacks:[w.attacks[0],w.attacks[0]]})
        assert.equal(a.pools["quantity:quiver"],before)
        const p=shot(a,w),expected=Number(n<20)
        assert.equal(p.attackBonus,w.attacks[0].attackBonus+expected)
        assert.equal(value(c,p),value(c,w.attacks[0])+expected)
        assert.equal(forecast[0].attackBonus,p.attackBonus)
        if(n===19)assert.equal(forecast[1].attackBonus,w.attacks[0].attackBonus)
        assert.ok(!p.tags.includes("magicWeapon"))
    }
    assert.equal(a.pools["quantity:quiver"],0)
    assert.equal(JSON.stringify(w),saved)
})
test("Складывается с зачарованием самих стрел только на выбранной стопке, без черты не действует",()=>{
    const q=arrows(1)
    q.system.magicalBonus=2
    const c=sharpened("quiver",bow(),q,arrows(2,"plain")),w=c.get("longbow")
    const first=shot(c.actor,w)
    assert.equal(first.attackBonus,w.attacks[0].attackBonus+3)
    assert.ok(first.tags.includes("magicWeapon"))
    assert.equal(shot(c.actor,w).attackBonus,w.attacks[0].attackBonus)
    const plain=equipped([feat(2501,{sharpened:"quiver"}),bow(),q])
    const normal=plain.get("longbow")
    assert.equal(shot(plain.actor,normal).attackBonus,normal.attacks[0].attackBonus+2)
})

test("Число в bonus стандартного урона персонажа не заменяет Силу. Готовая, ручная и плоская формулы сохраняются",()=>{
    for(const [base,expected] of [
        [{number:1,denomination:8,bonus:"1"},9],
        [{number:1,denomination:8,bonus:"-1",formula:"1d8 - 1"},7],
        [{number:1,denomination:8,bonus:"1",custom:{enabled:true,formula:"1d8 + 1"}},6],
        [{formula:"1d8 + @mod + 1"},9],
        [{formula:"1d8 + 5"},10],
        [{number:0,denomination:0,bonus:"5"},5]
    ]){
        const w=weapon("longsword","1d8",[],{damage:{base:{...base,types:["slashing"]}},
            activities:{swing:{_id:"swing",type:"attack",attack:{type:{value:"melee",classification:"weapon"}},
                damage:{includeBase:true,parts:[]},activation:{type:"action"}}}})
        const c=equipped([w])
        assert.equal(value(c,c.get("longsword")),expected,JSON.stringify(base))
    }
})
