import test from "node:test"
import assert from "node:assert/strict"

import {equipped,weapon,feat} from "./equipment.mjs"
import {add,rule} from "./fixture.mjs"

function trial(faces,level=9,gear=weapon("longsword","1d8")){
    const c=equipped([gear,feat(1340)],level)
    let i=0
    c.roller.die=s=>s===20?(faces[i++]??1):3
    c.swings=()=>i
    c.hit=()=>{const hp=c.target.currentHP;c.attack(c.get(gear.id));return hp-c.target.currentHP}
    return c
}
test("Выпад за действие требует два броска со штрафом, модификатор только у основной атаки",()=>{
    for(const [pair,total] of [[[7,7],0],[[7,8],3],[[8,7],6],[[8,9],9],[[20,8],12],[[9,20],12],[[20,20],15]]){
        const c=trial(pair)
        assert.equal(c.hit(),total)
        assert.equal(c.swings(),2)
    }
})
test("если одна из двух атак критическая, дополнительный урон удваивается ровно один раз",()=>{
    const c=trial([9,20])
    add(c.actor,rule("orc-fury",{uses:2,dice:1}))
    assert.equal(c.hit(),18)
    assert.equal(c.actor.pools["origin:orc-fury"],1)
})
test("лимит выпадов по уровню и штраф до конца хода, без повторения на реакции",()=>{
    for(const level of [10,11]){
        const c=trial([12,12,7,7,7,7,7,7],level)
        assert.equal(c.hit(),9)
        assert.equal(c.hit(),0)
        assert.equal(c.hit(),0)
        assert.equal(c.swings(),level===10?4:5)
        c.state.srdTurn++
        c.start(c.target)
        assert.equal(c.hit(),6)
        c.state.srdTurn++
        c.start(c.actor)
        const n=c.swings()
        c.hit()
        assert.equal(c.swings(),n+2)
    }
})
test("нет дополнительной атаки с двуручным оружием и под замедлением",()=>{
    const c=trial([11,11],11,weapon("greatsword","2d6",["two"]))
    assert.equal(c.hit(),9)
    assert.equal(c.swings(),1)
    const a=trial([11,11])
    a.actor.srdSlowed=true
    assert.equal(a.hit(),6)
    assert.equal(a.swings(),1)
})

test("Метка охотника усиливает один общий урон, Невероятная точность исключает дополнительные кости",()=>{
    for(const [rolls,max,expected] of [[[10,11],false,12],[[20,10],false,18],[[20,10],true,25]]){
        const c=trial(rolls)
        if(max)add(c.actor,rule("precise-critical"))
        c.actor.activeEffects.push({kind:"hunters-mark",targetId:c.target.id,weaponDamageParts:[{formula:"1d6",type:"piercing"}]})
        assert.equal(c.hit(),expected)
    }
})
