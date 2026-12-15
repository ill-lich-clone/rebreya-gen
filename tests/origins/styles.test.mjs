import test from "node:test"
import assert from "node:assert/strict"

import {weapon,feat,equipped,shield} from "./equipment.mjs"

const ranged=(id="pistol",props=[],dice="1d6")=>weapon(id,dice,props,{actionType:"rwak",type:{baseItem:id,value:"martialR"},range:{value:30,long:90,units:"ft"}})
function hit(c,id,n=13,die=()=>4){
    c.roller.die=s=>s===20?n:die(s)
    const hp=c.target.currentHP
    c.attack(c.get(id))
    return hp-c.target.currentHP
}

test("Продолжающий стрелок даёт Быстрый старт и критический выстрел по уровню",()=>{
    for(const [level,id,n,damage] of [[8,"pistol",19,11],[16,"pistol",18,7],[17,"pistol",18,11],[17,"shortbow",19,7]]){
        const c=equipped([ranged(id),feat(2306)],level)
        assert.ok(c.actor.srd.features["feral-instinct"])
        assert.equal(hit(c,id,n),damage)
    }
    const c=equipped([ranged(),feat(2306)],17)
    c.state.options.useCriticalHits=false
    assert.equal(hit(c,"pistol",19),7)
})

test("Стрельба даёт половину БМ без повторения того же стиля",()=>{
    const gear=[ranged("shortbow"),weapon("spear")]
    const style=feat(2300,{gunStyle:"archery"})
    const c=equipped([...gear,style]),base=equipped(gear)
    assert.equal(c.get("shortbow").attackBonus-base.get("shortbow").attackBonus,2)
    assert.equal(c.get("spear").attackBonus,base.get("spear").attackBonus)
    assert.equal(equipped([...gear,style,feat(2765)]).get("shortbow").attackBonus,c.get("shortbow").attackBonus)
})
test("Однорукий бандит требует свободную руку, превышение КД на 5 и новый раунд",()=>{
    const items=[ranged(),feat(2300,{gunStyle:"bandit"})]
    const c=equipped(items)
    const margin=18-c.get("pistol").attackBonus
    assert.equal(hit(c,"pistol",margin-1),7)
    assert.equal(hit(c,"pistol",margin),11)
    assert.equal(hit(c,"pistol",margin),7)
    c.state.round++
    assert.equal(hit(c,"pistol",margin),11)
    assert.equal(hit(equipped([...items,shield]),"pistol",margin),7)
})
test("Вита перебрасывает только одну низкую кость за ход, разброс требует свойства",()=>{
    for(const [gear,trait,total,next] of [
        [weapon("greatsword","2d6",["two"]),feat(2459,{god:"war"}),10,6],
        [ranged("pistol",["scatter"],"2d6"),feat(2300,{gunStyle:"scatter"}),10,10],
        [ranged("pistol",[],"2d6"),feat(2300,{gunStyle:"scatter"}),6,6]
    ]){
        const c=equipped([gear,trait,{id:"ancestry",name:"Кирисан",type:"race",system:{},
            flags:{"rebreya-main":{managed:true,sourceType:"race",raceId:"кирисан"}}}])
        const roll=()=>{const dice=[2,1,5];return hit(c,gear.id,13,()=>dice.shift())}
        assert.equal(roll(),total)
        assert.equal(roll(),next)
        c.state.srdTurn++
        assert.equal(roll(),total)
    }
})

test("Фузилёр выбирает мощный выстрел для подходящего действия, без разброса",()=>{
    for(const [gear,total] of [[ranged(),15],[ranged("pistol",["scatter"]),7],[ranged("shortbow"),7]]){
        const c=equipped([gear,feat(1905)])
        c.target.AC=7
        assert.equal(hit(c,gear.id,14),total)
    }
})
test("подготовка мастера отсчитывает минуту отдельно у каждого предмета после первой атаки",()=>{
    const c=equipped([ranged(),ranged("musket"),feat(879)])
    const edge=12-c.get("pistol").attackBonus
    c.state.round=4
    assert.equal(hit(c,"pistol",edge),7)
    c.state.round=13
    assert.equal(hit(c,"pistol",edge),7)
    c.state.round++
    assert.equal(hit(c,"pistol",edge),0)
    assert.equal(hit(c,"musket",edge),7)
})

test("свойства предметов из Rebreya Main распознаются по системным ключам",()=>{
    const gun=ranged("custom",["lchFirearmAmmunition","lchFirearmScatter","two"])
    const c=equipped([gun,feat(2306)])
    assert.ok(c.get("custom").tags.includes("scatter"))
    assert.equal(hit(c,"custom",19),11)
})
