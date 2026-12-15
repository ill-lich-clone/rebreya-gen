import test from "node:test"
import assert from "node:assert/strict"

import {verticalScene,attack} from "../srd/vertical-scene.mjs"
import {originActions} from "../../scripts/origins/actions.mjs"
import {damageProp} from "../../scripts/srd/structures.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {rule,add} from "./fixture.mjs"

function construction(rules,scene={}){
    const c=verticalScene([],{x:5,...scene}),{actor,state,target,sim,roundStats}=c
    state.round=1
    actor.proficiencyBonus=3
    Object.assign(actor.srd,{intelligence:20})
    actor.actionSlotsRemaining=1
    actor.bonusSpent=false
    actor.movementSpent=0
    add(actor,...rules)
    originActions(actor,CombatActionModel)
    c.roller=new DiceRoller(()=>.6)
    c.get=(mode,key="turrets")=>actor.actions.find(x=>x.srd?.originKey===key && (!mode || x.srd.originVariant===mode))
    c.use=(mode,key)=>sim.resolveTurnAction(state,actor,c.get(mode,key),c.roller,roundStats)
    c.start=(a=actor)=>{
        state.srdTurn++
        a.actionSlotsRemaining=1
        a.bonusSpent=a.turnActionSpent=false
        state.turn={...c,actor:a}
        srdEvent({...c,actor:a},"start")
    }
    c.move=(x,a=target)=>{
        a.position={...a.position,x}
        sim.moved(state,a,c.roller,roundStats,5)
    }
    c.barricade=()=>c.use(null,"barricade")
    c.props=()=>state.srdObjects??[]
    return c
}
const barrier=()=>rule("barricade",{uses:1})
test("Баррикада обходится за половину движения и бонусное действие. Даёт укрытие, перекрывает клетку и ломается с учётом порога",()=>{
    const c=construction([barrier()]),{actor,target,state,sim}=c
    const {world}=state
    const path=()=>world.path(target,actor,5,state.combatants)
    assert.equal(world.cover(target,actor),0)
    assert.ok(path().length)
    assert.ok(c.get(null,"barricade"))
    assert.ok(c.barricade())
    const [b]=c.props()
    assert.equal(b.hp,15)
    assert.equal(b.AC,10)
    assert.equal(b.position.x,2)
    assert.equal(b.position.y,2)
    assert.equal(actor.movementSpent,sim.fullMovement(actor)/2)
    assert.ok(actor.bonusSpent)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(world.cover(target,actor),2)
    assert.equal(world.lineOfEffect(target,actor),true)
    assert.ok(!world.canPlace(target,b.position,[actor]))
    assert.ok(path().length && !path().some(p=>p.x===b.position.x && p.y===b.position.y))
    const hurt=(amount,type="slashing")=>damageProp({...c,actor:target},b,[{amount,type}])
    hurt(1)
    hurt(20,"poison")
    assert.equal(b.hp,15)
    hurt(2)
    assert.equal(b.hp,13)
    hurt(13)
    assert.equal(c.props().length,0)
    assert.ok(!state.constructions.size)
    assert.equal(world.cover(target,actor),0)
    assert.ok(world.canPlace(target,b.position,[actor]))
    c.start()
    assert.ok(!c.barricade())
})
test("Строительство не съедает ресурс при нехватке движения, отсутствии материалов или опоры. Через минуту проход свободен",()=>{
    for(const fail of ["movement","materials","floor","time"]){
        const c=construction([barrier()]),{actor,sim,state}=c
        const key="origin:barricade"
        if(fail==="movement")actor.movementSpent=sim.fullMovement(actor)/2+1
        if(fail==="materials")actor.pools[key]=0
        if(fail==="floor"){actor.flying=true;actor.position.elevation=20}
        if(fail!=="time"){
            assert.ok(!c.barricade())
            assert.equal(actor.pools[key],fail==="materials"?0:1)
            assert.ok(!actor.bonusSpent)
        }else{
            assert.ok(c.barricade())
            for(let i=0;i<9;i++){state.round++;c.start()}
            assert.equal(c.props().length,1)
            state.round++
            c.start()
            assert.equal(c.props().length,0)
            assert.equal(state.world.cover(c.target,actor),0)
        }
    }
})
test("Противник, не способный достать бойца в узком проходе, может разбить баррикаду настоящим действием",()=>{
    const c=construction([barrier()],{x:3}),{sim,state,target}=c
    assert.ok(c.barricade())
    c.start(target)
    target.actions=[attack(5)]
    assert.ok(sim.fallbackAction(state,target,c.roller,c.roundStats))
    assert.equal(c.props()[0].hp,10)
    assert.equal(target.actionSlotsRemaining,0)
})

const turret=(extra=[])=>[rule("turrets",{uses:"pb"}),...extra]
test("Турель ждёт приказа, атакует из своей клетки при входе и лишь один раз в раунд",()=>{
    const c=construction(turret(),{x:8}),{actor,state,target}=c
    assert.ok(c.get("deploy"))
    assert.ok(!c.get("batch"))
    assert.ok(c.use("deploy"))
    const [obj]=c.props()
    assert.equal(obj.AC,20)
    assert.equal(obj.hp,15)
    assert.equal(actor.pools["origin:turrets"],2)
    assert.equal(actor.actionSlotsRemaining,0)
    c.move(4)
    assert.equal(target.currentHP,120)
    c.move(8)
    assert.ok(c.use("order"))
    assert.ok(actor.bonusSpent)
    assert.equal(actor.pools["origin:turrets"],2)
    c.start(target)
    assert.equal(target.currentHP,120)
    c.move(5)
    assert.equal(target.currentHP,109)
    assert.equal(actor.damageDealt,11)
    c.move(7)
    c.move(5)
    assert.equal(target.currentHP,109)
    state.round++
    c.start(actor)
    c.start(target)
    assert.equal(target.currentHP,109)
    c.start(actor)
    assert.ok(c.use("order"))
    c.start(target)
    assert.equal(target.currentHP,98)
    damageProp({...c,actor:target},obj,[{type:"force",amount:99}])
    assert.equal(c.props().length,0)
})
test("Приказ турели не раскрывает скрытых, не стреляет через стены, союзников и мирных жителей",()=>{
    const c=construction(turret(),{x:4,walls:[{id:"wall",c:[300,0,300,1500],move:1,sight:1,sound:1}]}),{target,actor}=c
    // Sight of an enemy on our own side is needed to decide where to place it.
    target.position={...target.position,x:2,y:4}
    assert.ok(c.use("deploy"))
    assert.ok(c.use("order"))
    target.position={...target.position,x:4,y:2}
    c.start(target)
    assert.equal(target.currentHP,120)
    target.position={...target.position,x:2,y:4}
    target.hidden=true
    c.start(target)
    assert.equal(target.currentHP,120)
    target.hidden=false
    for(const allegiance of ["neutral",actor.team]){
        target.team=allegiance
        c.start(target)
        assert.equal(target.currentHP,120)
    }
})
test("Элитный конструктор разворачивает весь запас действием до 30 футов. Каждая турель стреляет отдельно до 60",()=>{
    const c=construction(turret([rule("turret-master")]),{x:16}),{target,actor,state,sim}=c
    assert.ok(c.use("batch"))
    assert.equal(c.props().length,3)
    assert.equal(new Set(c.props().map(t=>JSON.stringify(t.position))).size,3)
    assert.ok(c.props().every(t=>sim.distance(state,actor,t)<=30 && sim.distance(state,target,t)<=60))
    assert.equal(actor.pools["origin:turrets"],0)
    assert.ok(c.use("order"))
    c.start(target)
    assert.equal(target.currentHP,87)
    assert.equal(actor.damageDealt,33)
    c.start()
    assert.ok(!c.use("deploy"))
    assert.ok(!c.use("quick"))
})
test("Дрон сменяет турель, ставится бонусом или вместо атаки, парит и перемещается по приказу до 30 футов",()=>{
    for(const mode of ["quick","replace"]){
        const c=construction(turret([rule("drone")]),{x:10}),{actor,target,state,sim}=c
        assert.equal(c.get("batch").range,5)
        assert.ok(c.use(mode))
        const [d]=c.props()
        assert.equal(c.props().length,1)
        assert.ok(d.flying)
        assert.equal(d.position.elevation,10)
        assert.equal(actor.bonusSpent,mode==="quick")
        assert.equal(actor.actionSlotsRemaining,mode==="quick"?1:0)
        const at={position:{...d.position},size:d.size}
        if(mode==="quick")c.start()
        assert.ok(c.use("order"))
        assert.ok(sim.distance(state,d,at)>0 && sim.distance(state,d,at)<=30)
        assert.ok(sim.distance(state,d,target)<=10)
        c.start(target)
        assert.equal(target.currentHP,109)
    }
})

test("Одновременная расстановка не накладывает пятифутовые турели друг на друга на сетке по 2,5 фута",()=>{
    const c=construction(turret([rule("turret-master")]),{x:17})
    c.state.world.grid.feet=2.5
    assert.ok(c.use("batch"))
    const props=c.props()
    assert.equal(props.length,3)
    for(const [i,a] of props.entries())for(const b of props.slice(i+1)){
        assert.ok(Math.abs(a.position.x-b.position.x)>=2 || Math.abs(a.position.y-b.position.y)>=2)
    }
})
