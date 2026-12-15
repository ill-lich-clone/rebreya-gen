import test from "node:test"
import assert from "node:assert/strict"

import {equipped,feat,weapon} from "./equipment.mjs"
import {fighter} from "../srd/duel.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const kinds=["fire","acid","lightning","cold","","psychic","poison"]
const stats=["dex","dex","dex","con","dex","wis","con"]
function product(group,n=1,quantity=2){
    const rank=n===9?10:n
    const id="alchemy-"+(154+9*group+n-1)
    const a={type:"save",_id:"act",activation:{type:"attack",value:1},
        save:{ability:[stats[group]],dc:{calculation:"",formula:String(11+n)}},
        target:{template:{size:String(Math.ceil(n/3)*5)}},
        damage:{onSave:"half",parts:[{types:[kinds[group]],custom:{enabled:true,formula:rank+"d"+([2,5].includes(group)?4:6)}}]}}
    return {id,name:"Расходник",type:"consumable",flags:{"rebreya-main":{sourceType:"alchemyProduct",managed:true,
        alchemyProductId:id,productType:"Бомба",rank:n}},system:{quantity,type:{value:"trinket"},uses:{max:"1",spent:0},activities:{act:a}}}
}
function lab(group,rank=1,roll=.05,more=[]){
    const i=product(group,rank)
    const c=equipped([weapon(),i,...more])
    c.target.position={x:4,y:1}
    c.start(c.actor)
    c.roller=new DiceRoller(()=>roll)
    c.action=c.get(i.id)
    c.use=()=>{assert.ok(c.action,i.id);assert.ok(c.resolve(c.action))}
    c.end=t=>c.event({...c,actor:t},"end")
    return c
}
test("Семь семейств на девяти рангах. У каждого расходника одна цена, радиус, тип спасброска и урон из карточки",()=>{
    const items=kinds.flatMap((_,g)=>Array.from({length:9},(_,i)=>product(g,i+1)))
    const c=equipped([weapon(),...items])
    for(const [index,i] of items.entries()){
        const g=Math.floor(index/9),r=index%9+1
        const a=c.get(i.id)
        assert.ok(a,i.id)
        assert.equal(a.range,60)
        assert.equal(a.areaSize,Math.ceil(r/3)*5)
        assert.equal(a.saveAbility,stats[g])
        assert.equal(a.saveDC,11+r)
        assert.equal(a.costs[0].remaining,2)
        assert.equal(a.damageFormula,g===4?"0":i.system.activities.act.damage.parts[0].custom.formula)
    }
    assert.ok(readPreset(JSON.stringify({combatants:[c.actor]}),true))
})
test("Гениальный алхимик использует Сл класса, только если выгодно, обычный сохраняет фиксированное значение",()=>{
    const primary=product(0,2),top=product(2,9)
    for(const trained of [false,true]){
        const c=equipped([primary,top,feat(963),...trained?[feat(1369)]:[]])
        Object.assign(c.doc.system.attributes,{spellcasting:"int",spelldc:17})
        const f=FoundryActorAdapter.fromActor(c.doc,{team:"party"})
        const get=i=>f.actions.find(a=>a.sourceId===i.id)
        assert.equal(get(primary)?.saveDC,trained?17:13)
        assert.equal(get(top).saveDC,20)
    }
})
test("Поражение союзника и противника в одной точке, одна атака за расходник и одна оставшаяся за оружие",()=>{
    const c=lab(3,2,.2,[{id:"f",name:"Extra Attack",type:"feat",system:{identifier:"extra-attack"}}])
    c.target.position={x:2,y:1}
    let attacks=0
    const attack=c.sim.resolveAttackDamage.bind(c.sim)
    c.sim.resolveAttackDamage=(...args)=>{attacks++;return attack(...args)}
    const friend=fighter("friend","party",[],{position:{x:2,y:1}})
    c.state.combatants.push(friend)
    c.use()
    assert.ok(friend.currentHP<120)
    assert.equal(c.sim.fullMovement(friend),25)
    assert.equal(c.sim.fullMovement(c.target),25)
    assert.equal(c.actor.pools["quantity:alchemy-182"],1)
    assert.ok(!c.actor.bonusSpent)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.actionUses[c.get("spear").name],1)
    assert.equal(attacks,1)
})
test("Затихающий огонь 5(-2) наносит 5, 3, 1 в концы ходов и исчезает",()=>{
    const c=lab(0,4)
    c.use()
    const hp=c.target.currentHP
    for(const amount of [5,8,9,9]){
        c.end(c.target)
        assert.equal(hp-c.target.currentHP,amount)
    }
})
test("Слабость прибавляется к следующему урону, едкая смесь снижает КД только у брони",()=>{
    for(const roll of [.05,.95]){
        const c=lab(2,2,roll)
        c.use()
        const hp=c.target.currentHP
        c.sim.applyDamage(c.state,c.actor,c.target,{tags:[],damageType:"lightning"},5,c.roundStats,{roller:c.roller})
        assert.equal(hp-c.target.currentHP,roll>.5?6:7)
    }
    for(const armored of [true,false]){
        const c=lab(1,7)
        c.target.srd.armored=armored
        const ac=c.target.AC
        c.use()
        assert.equal(c.target.AC,armored?ac-2:ac)
    }
})
test("Липкая зона требует освобождения действием и снова срабатывает при входе",()=>{
    const c=lab(4)
    c.use()
    assert.equal(c.sim.fullMovement(c.target),0)
    assert.equal(c.target.currentHP,120)
    assert.equal(c.state.srdZones[0].zone.kind,"difficultTerrain")
    const ctx={...c,actor:c.target}
    assert.ok(c.event(ctx,"escape"))
    assert.equal(c.sim.fullMovement(c.target),30)
    const old=c.target.position
    c.target.position={x:10,y:10}
    c.event(ctx,"move")
    c.state.srdTurn++
    c.target.position=old
    c.event(ctx,"move")
    assert.equal(c.sim.fullMovement(c.target),0)
})
test("Страх получает заданную величину, тошнота влияет на броски и проходит при успешной проверке",()=>{
    const c=lab(5,5)
    c.use()
    assert.ok(has(c.target,"frightened"))
    assert.equal(c.target.conditions.find(q=>q.id==="frightened").fearValue,3)
    const t=lab(6)
    t.use()
    t.target.actions=[t.get("spear")]
    const ctx={...t,actor:t.target,action:t.target.actions[0]}
    assert.equal(t.event(ctx,"save",{ability:"int"}),-1)
    assert.equal(t.event(ctx,"attackBonus",{target:t.actor,action:ctx.action}),-1)
    assert.equal(t.target.nausea,1)
    t.roller=new DiceRoller(()=>.95)
    t.sim.runTurn(t.state,t.target,t.roller,t.roundStats)
    assert.ok(!t.target.nausea)
})

test("Источник страха — точка взрыва. Выйти из зоны к метателю можно, приближаться к центру нельзя",()=>{
    const c=lab(5,1)
    c.use()
    const fear=c.target.conditions.find(e=>e.id==="frightened")
    assert.ok(fear.fearPoint)
    c.target.position={x:3,y:1}
    assert.ok(c.sim.allowsApproach(c.target,c.actor,{x:2,y:1}))
    assert.ok(!c.sim.allowsApproach(c.target,c.actor,fear.fearPoint.position))
})
test("Стоимость и длительность из снимка неизменны при выполнении действия",()=>{
    const c=lab(3,1)
    const doc=JSON.stringify(c.doc)
    const a=JSON.stringify(c.action)
    c.use()
    assert.equal(JSON.stringify(c.doc),doc)
    assert.equal(JSON.stringify(c.action),a)
})
