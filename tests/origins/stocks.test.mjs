import test from "node:test"
import assert from "node:assert/strict"

import {equipped,feat} from "./equipment.mjs"
import {gear} from "./rebreya-gear.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

function setup({capacity=4,loaded=2,stock=0,other=0,props=[],rules=[],values={},reload="Смена магазина",extra=false}={}){
    const doc=gear(["lchFirearmAmmunition","lchFirearmReload",...props],
        {ammunition:"Пистолетные",reload:reload+" "+capacity,...values})
    doc.flags["rebreya-main"].firearmAmmoState={current:loaded}
    const inventory=[doc,...rules.map(i=>feat(i)),
        {id:"reserve",type:"consumable",name:"Боеприпас",system:{type:{value:"ammo",subtype:"rebreyaPistol"},quantity:stock}},
        {id:"second",type:"consumable",name:"Другая пачка",system:{type:{value:"ammo",subtype:"arrow"},quantity:other}}]
    if(extra)inventory.push({id:"extra",name:"Extra Attack",type:"feat",system:{identifier:"extra-attack"}})
    const c=equipped(inventory)
    c.hit=c.get(doc.id)
    c.turn=()=>c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    c.target.position={x:4,y:1}
    c.loaded=()=>c.actor.pools["magazine:"+doc.id]
    c.stock=()=>c.actor.pools["quantity:reserve"]
    return c
}

test("Начальный запас оплачивается за каждый бросок, промах тоже стоит боеприпас, прогоны изолированы",()=>{
    const c=setup({loaded:1,other:20})
    const copy=c.actor.cloneForRun()
    assert.equal(c.loaded(),1)
    assert.ok(c.ready(c.hit))
    c.target.AC=35
    c.attack(c.hit)
    assert.equal(c.loaded(),0)
    assert.ok(!c.ready(c.hit))
    assert.equal(copy.pools["magazine:ptest"],1)
    assert.equal(c.doc.items[0].flags["rebreya-main"].firearmAmmoState.current,1)
    assert.equal(c.doc.items[2].system.quantity,20)
    assert.ok(readPreset(JSON.stringify({combatants:[copy]}),true))
})

test("При долгой смене магазина расходуется действие, Ловкие пальчики оставляют его для атаки",()=>{
    for(const quick of [false,true]){
        const c=setup({loaded:0,stock:5,reload:"Долгая смена магазина",rules:quick?[832]:[]})
        const hp=c.target.currentHP
        c.turn()
        assert.equal(c.stock(),1)
        assert.equal(c.loaded(),quick?3:4)
        assert.equal(c.target.currentHP<hp,quick)
        assert.equal(c.doc.items[quick?2:1].system.quantity,5)
    }
})

test("Пустой запас не пополняется из стрел или из воздуха, занятая рука не даёт лишнее действие",()=>{
    const c=setup({loaded:0,other:15})
    assert.ok(!c.ready(c.hit))
    c.turn()
    assert.equal(c.loaded(),0)
    assert.ok(!c.actor.actionUses[c.hit.name])
    assert.equal(c.actor.actionUses["Безоружный удар"],1)
    assert.equal(c.target.maxHP-c.target.currentHP,4)
    assert.equal(c.doc.items[2].system.quantity,15)
    const busy=setup({loaded:0,stock:3})
    busy.actor.srd.handsFull=true
    busy.turn()
    assert.equal(busy.loaded(),3)
    assert.equal(busy.target.currentHP,busy.target.maxHP)
})

test("Быстрая смена магазина платит взаимодействием, обычная тратит бонусное действие",()=>{
    for(const quick of [true,false]){
        const c=setup({loaded:0,stock:2,rules:quick?[832]:[]})
        c.turn()
        assert.equal(c.stock(),0)
        assert.equal(c.loaded(),1)
        assert.equal(c.actor.bonusSpent,!quick)
        if(quick)assert.equal(c.actor.srdInteractionTurn,c.state.srdTurn)
    }
})
test("При осечке первая атака заканчивается, оставшаяся не проходит, устранение в следующий ход тратит действие",()=>{
    const c=setup({loaded:4,extra:true,values:{misfire:20},props:["lchFirearmMisfire"]})
    c.roller.die=s=>s===20?8:2
    c.turn()
    assert.equal(c.loaded(),3)
    assert.ok(!c.ready(c.hit))
    c.turn()
    assert.equal(c.loaded(),3)
    assert.ok(c.ready(c.hit))
})

test("Два дополнительных выстрела не дают обойти затвор, приём Ловких пальчиков меняет цену",()=>{
    for(const quick of [true,false]){
        const c=setup({loaded:4,extra:true,props:["lchFirearmBoltAction"],rules:quick?[832]:[]})
        c.turn()
        assert.equal(c.loaded(),2)
        assert.equal(c.actor.bonusSpent,!quick)
    }
})

test("После последнего выстрела ИИ подходит и наносит реальный безоружный удар",()=>{
    const c=setup({loaded:1})
    c.target.position.x=4
    c.roller.die=s=>s===20?15:4
    c.turn()
    assert.equal(c.loaded(),0)
    const hp=c.target.currentHP
    c.turn()
    assert.equal(c.actor.actionUses["Безоружный удар"],1)
    assert.equal(hp-c.target.currentHP,4)
    assert.equal(c.loaded(),0)
    assert.ok(c.sim.distance(c.state,c.actor,c.target)<=5)
})
test("Пресет проверяет целое количество зарядов и не разрешает подменить цену стрелкового действия",()=>{
    const c=setup({loaded:1})
    const bad=()=>readPreset(JSON.stringify({combatants:[c.actor]}),true)
    c.actor.pools["magazine:ptest"]=5
    assert.throws(bad)
    c.actor.pools["magazine:ptest"]=1
    c.hit.srd.ammunition[0].cost=0
    assert.throws(bad)
})
