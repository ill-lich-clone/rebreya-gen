import test from "node:test"
import assert from "node:assert/strict"

import {equipped,feat,weapon} from "./equipment.mjs"
import {fighter} from "../srd/duel.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"

const axe=(technique="return",second="wide")=>feat(1662,{technique,second})
const hand=()=>weapon("handaxe","1d6",["lgt","thr"],{range:{reach:5,value:20,long:60,units:"ft"}})
const other=(c,x,y,id="second")=>{
    const t=fighter(id,"enemy",[],{position:{x,y}})
    c.state.combatants.push(t)
    return t
}
test("Ловкое метание возвращает только потраченные топоры в конце своего хода",()=>{
    for(const valid of [true,false]){
        const items=[hand()]
        if(valid)items.push(axe())
        const c=equipped(items)
        const throwAxe=c.actor.actions.find(a=>a.sourceId==="handaxe" && a.tags.includes("rwak"))
        const pool=throwAxe.srd.thrownPool
        c.target.position.x=4
        assert.equal(c.actor.pools[pool],1)
        c.resolve(throwAxe)
        assert.equal(c.actor.pools[pool],0)
        c.event(c,"end")
        c.event(c,"end")
        assert.equal(c.actor.pools[pool],valid?1:0)
        if(valid)assert.ok(c.ready(throwAxe))
    }
})
test("Широкий удар сравнивает один бросок с разными КД и расходует бонус только на второе попадание",()=>{
    for(const [ac,spent,loss] of [[20,false,0],[10,false,7],[10,true,4]]){
        const c=equipped([hand(),axe()])
        c.actor.bonusSpent=spent
        const second=other(c,1,2)
        second.AC=ac
        c.target.AC=21
        const rolls=[]
        const base=c.roller.die.bind(c.roller)
        c.roller.die=s=>{rolls.push(s);return base(s)}
        c.attack(c.get("handaxe"))
        assert.equal(c.target.currentHP,120)
        assert.equal(second.currentHP,120-loss)
        assert.equal(c.actor.bonusSpent,spent || loss>0)
        assert.equal(rolls.filter(d=>d===20).length,1)
    }
})
test("Натиск в критической ситуации позволяет дотянуться до КД с помощью к4",()=>{
    const c=equipped([hand(),axe("return","press")])
    c.target.AC=20
    c.target.movement={walk:0}
    c.target.speed=0
    assert.ok(c.attack(c.get("handaxe")))
})
test("Прорубание расходует действие без лишней скорости, поражает врагов только в пересечённых клетках",()=>{
    const c=equipped([hand(),axe("cleave")])
    const {state,sim,actor,target}=c
    const third=other(c,3,1),safe=other(c,1,2,"safe")
    for(const t of state.combatants){
        Object.assign(t.position,{elevation:0,levelId:"base"})
        t.start=true
    }
    const scene=captureScene({id:"lane",width:1000,height:300,grid:{type:1,size:100,distance:5,units:"ft"},
        levels:[{id:"base",elevation:{bottom:0,top:80}}],environment:{globalLight:{enabled:true,bright:true}}})
    startEncounter(sim,state,scene)
    actor.movementSpent=actor.diagonalSteps=0
    const action=actor.actions.find(a=>a.srd?.originKey==="axe-master")
    assert.ok(action)
    c.roller.die=s=>s===20?1:4
    c.resolve(action)
    assert.equal(actor.position.x,4)
    assert.ok(actor.movementSpent>=15 && actor.movementSpent<=actor.speed)
    assert.equal(target.currentHP,116)
    assert.equal(third.currentHP,116)
    assert.equal(safe.currentHP,120)
    assert.equal(actor.actionSlotsRemaining,0)
})

test("второе попадание топором сохраняет признак магии на цели с сопротивлением",()=>{
    for(const magic of [false,true]){
        const w=hand()
        if(magic)w.system.properties.push("mgc")
        const c=equipped([w,axe()])
        const second=other(c,1,2)
        second.resistances=["piercing"]
        second.srd.magicBypass={dr:true}
        c.attack(c.get("handaxe"))
        assert.equal(second.currentHP,magic?113:117)
    }
})
