import test from "node:test"
import assert from "node:assert/strict"

import {equipped} from "./equipment.mjs"
import {activity,gear} from "./rebreya-gear.mjs"

test("Main: выстрел использует обе дистанции, служебные операции не наследуют урон",()=>{
    const doc=gear(["lchFirearmAmmunition","two"],{},"2d6",{
        reload:{_id:"lchReloadGun0001",name:"Перезарядить",type:"utility",activation:{type:"action"}},
        unload:{_id:"lchUnloadGun0001",name:"Разрядить",type:"utility",activation:{type:"action"}}})
    const c=equipped([doc])
    const actions=c.actor.actions.filter(a=>a.sourceId===doc.id)
    assert.equal(actions.length,1)
    assert.ok(actions[0].tags.includes("rwak") && !actions[0].tags.includes("mwak"))
    assert.equal(actions[0].range,60)
    assert.equal(actions[0].srd.normalRange,20)
    assert.ok(actions[0].tags.includes("dex"))
    delete doc.system.activities.lchFirearmAtk001
    assert.ok(!equipped([doc]).get(doc.id))
})
test("Main: основная атака импортируется ровно один раз, уникальное действие игрока сохраняется",()=>{
    const stub=activity("stub")
    stub.attack.type={}
    const doc=gear(["lchWhirl","two"],{},"2d6",{
        stub,whirl:activity("lchWhirlAttack01","melee","Вихрь"),own:activity("custom","melee","Выпад")})
    const c=equipped([doc])
    assert.deepEqual(c.actor.actions.filter(a=>a.sourceId===doc.id).map(a=>a.id),[
        doc.id+"-lchMeleeAttack01",doc.id+"-custom"])
})
test("Main: Досягаемость 10 прибавляется к базовым пяти футам, обычная rch остаётся прежней",()=>{
    for(const [extra,expected] of [[10,15],[5,10],[0,10]]){
        const c=equipped([gear(extra?["lchReach","rch"]:["rch"],{reachBonus:extra})])
        const a=c.get("mtest")
        assert.equal(a.reach,expected)
        assert.equal(a.attacks[0].reach,expected)
        c.target.position={x:4,y:1}
        assert.equal(c.sim.canTarget(c.state,c.actor,c.target,a),extra===10)
    }
})

test("Залп с собственным спасброском не удваивает основной урон",()=>{
    const volley={_id:"lchSemiFire00001",type:"save",name:"Поток",activation:{type:"action"},
        flags:{"rebreya-main":{automation:"firearm-semi-automatic-fire"}},
        target:{template:{type:"cone",size:30,units:"ft"},affects:{type:"creature"}},
        save:{ability:["dex"],dc:{calculation:"dex"}},damage:{onSave:"half",
            parts:[{number:2,denomination:12,types:["piercing"]}]}}
    const doc=gear(["lchFirearmAmmunition","lchFirearmSemiAutomatic"],{},"1d12",{volley})
    const c=equipped([doc])
    const base=c.actor.actions.find(a=>a.sourceId===doc.id && a.type==="attack")
    const save=c.actor.actions.find(a=>a.sourceId===doc.id && a.type==="save")
    assert.equal(save.damageFormula,"2d12")
    assert.equal(save.saveDC,base.attackBonus+8)
    assert.ok(save.isAoE && save.tags.includes("saveHalf"))
})

test("Урон пустой карточки берётся из заряженного предмета, без данных предмета атака недоступна",()=>{
    const doc=gear(["lchFirearmAmmunition"],{reload:"Безмагазинное 1",ammunition:"Ракетный выстрел"})
    doc.system.damage={base:{types:[]}}
    doc.system.type.baseItem="ruchnitsa"
    const empty=equipped([doc])
    assert.ok(!empty.get(doc.id))
    assert.ok(empty.actor.warnings.some(s=>s.includes("боеприпас")))
    doc.flags["rebreya-main"].firearmAmmoState={schemaVersion:2,current:1,rounds:["red"],sources:{
        red:{flags:{"rebreya-main":{ammunition:{kind:"handCannon",damageModifiers:[{formula:"2d6",type:"fire"}]}}}}}}
    const c=equipped([doc])
    const hit=c.get(doc.id)
    assert.ok(hit)
    assert.equal(hit.damageFormula,"2d6")
    assert.equal(hit.damageType,"fire")
    assert.equal(doc.system.damage.base.number,undefined)
})

test("Состав магазина сохраняет порядок разных формул, повтор использует исходную последовательность",()=>{
    const ammo=(formula,type)=>({flags:{"rebreya-main":{ammunition:{kind:"handCannon",damageModifiers:[{formula,type}]}}}})
    const doc=gear(["lchFirearmAmmunition"],{reload:"Безмагазинное 2",ammunition:"Ракетный выстрел"})
    doc.system.type.baseItem="ruchnitsa"
    doc.system.damage={base:{types:[]}}
    doc.flags["rebreya-main"].firearmAmmoState={schemaVersion:2,current:2,rounds:["one","two"],
        sources:{one:ammo("2d6","piercing"),two:ammo("3d6","fire")}}
    const c=equipped([doc]),hp=c.target.currentHP
    const a=c.get(doc.id)
    c.roller.die=s=>s===20?15:3
    c.target.position={x:3,y:1}
    c.attack(a)
    assert.equal(hp-c.target.currentHP,6)
    c.attack(a)
    assert.equal(hp-c.target.currentHP,15)
    assert.equal(a.damageFormula,"2d6")
    assert.deepEqual(doc.flags["rebreya-main"].firearmAmmoState.rounds,["one","two"])
})
