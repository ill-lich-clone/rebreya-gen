import test from "node:test"
import assert from "node:assert/strict"

import {equipped,feat} from "./equipment.mjs"
import {gear} from "./rebreya-gear.mjs"
import {fighter} from "../srd/duel.mjs"

function ready(props,feats=[]){
    const c=equipped([gear(props),...feats])
    const {actor:a,target:t,state}=c
    const hit=c.get("mtest")
    t.position={x:2,y:1}
    c.foe=fighter("second","enemy")
    c.foe.position={x:1,y:2}
    state.combatants.push(c.foe)
    c.start(a)
    c.swing=(target=t,die=12)=>{
        c.roller.die=s=>s===20?die:3
        const before=target.currentHP
        c.sim.resolveAttackDamage(state,a,target,hit,c.roller,c.roundStats,hit.attacks[0])
        return before-target.currentHP
    }
    c.base=hit.attacks[0].attackBonus
    return c
}

test("Силовое меняет урон только следующего удара тем же предметом один раз в ход, техника удваивает долю Силы",()=>{
    for(const trained of [false,true]){
        const c=ready(["lchPower"],trained?[feat(1532,{technique:"strong",second:"disarm"})]:[])
        assert.equal(c.swing(),6)
        assert.equal(c.swing(),trained?9:8)
        assert.equal(c.swing(),6)
        c.state.srdTurn++
        assert.equal(c.swing(),6)
        assert.equal(c.swing(),trained?9:8)
    }
})

test("Силовое не переносится на провоцированную атаку, разрушение оставляет трудную местность после удара",()=>{
    const c=ready(["lchPower"],[feat(1532,{technique:"terrain",second:"disarm"})])
    c.swing()
    c.state.turn={actor:c.foe}
    assert.equal(c.swing(),6)
    c.state.turn={actor:c.actor}
    c.state.srdTurn++
    c.swing()
    assert.equal(c.swing(),6)
    const z=c.state.srdZones?.find(e=>e.zone.kind==="difficultTerrain")
    assert.ok(z && z.remaining===10)
    assert.equal(z.zone.position.x,2)
})

test("Размах помогает сменить цель. Без техники эффект действует один раз в ход",()=>{
    for(const trained of [false,true]){
        const c=ready(["lchSwing"],trained?[feat(1773,{technique:"repeat",second:"whirl"})]:[])
        c.target.AC=c.foe.AC=c.base+12
        assert.equal(c.swing(c.target,10),0)
        assert.equal(c.swing(c.foe,10),6)
        assert.equal(c.swing(c.target,10),trained?6:0)
    }
    const same=ready(["lchSwing"])
    same.target.AC=same.base+12
    same.swing()
    assert.equal(same.swing(same.target,10),0)
})
test("Гибкий размах меняет +2 на кость урона, защитный вихрь расходует бонусное действие ради двух к4",()=>{
    const c=ready(["lchSwing"],[feat(1773,{technique:"flexible",second:"guard"})])
    c.swing()
    assert.equal(c.swing(c.foe),9)
    c.state.srdTurn++
    c.actor.currentHP=25
    c.swing()
    assert.ok(c.actor.bonusSpent)
    const damage=()=>c.event({...c,actor:c.foe},"beforeDamage",{target:c.actor,damage:10,action:{type:"damage",damageType:"force"}})
    assert.equal(damage(),4)
    assert.equal(damage(),10)
})
test("Обратный замах работает только после промаха. Эксперт выбирает урон при высокой точности",()=>{
    const c=ready(["lchBackswing"])
    c.target.AC=c.base+12
    assert.equal(c.swing(c.target,10),0)
    assert.equal(c.swing(c.target,10),6)
    assert.equal(c.swing(c.target,10),0)
    const expert=ready(["lchBackswing"],[feat(1940)])
    expert.target.AC=expert.base+6
    assert.equal(expert.swing(expert.target,1),0)
    assert.equal(expert.swing(),12)
    assert.equal(expert.swing(),6)
})
test("Обратный бросок — только после основной атаки тем же оружием, с бонусной костью, без потери предмета",()=>{
    const c=ready(["lchBackswing"],[feat(1940)])
    const bonus=c.get("mtest","bonus")
    assert.ok(bonus && !c.ready(bonus))
    c.swing()
    assert.ok(c.ready(bonus))
    assert.equal(bonus.range,30)
    assert.equal(bonus.srd.normalRange,15)
    assert.ok(bonus.tags.includes("rwak") && !bonus.tags.includes("mwak"))
    c.target.position.x=3
    c.foe.position.x=10
    const hp=c.target.currentHP
    c.resolve(bonus)
    assert.equal(hp-c.target.currentHP,9)
    assert.ok(c.actor.bonusSpent && !c.actor.srdDropped?.size)
})

test("В обычном ходу Размах переключает второго удара на живого соседа с достижимой КД",()=>{
    const extra={id:"extra",name:"Extra Attack",type:"feat",system:{identifier:"extra-attack"}}
    const c=equipped([gear(["lchSwing"]),extra])
    c.target.position={x:2,y:1}
    const b=fighter("second","enemy")
    b.position={x:1,y:2}
    c.state.combatants.push(b)
    c.start(c.actor)
    c.roller.die=s=>s===20?12:3
    c.sim.chooseTargets=()=>[c.target]
    const hit=c.get("mtest")
    b.AC=hit.attackBonus+14
    c.resolve(hit)
    assert.equal(c.target.maxHP-c.target.currentHP,6)
    assert.equal(b.maxHP-b.currentHP,6)
})
test("Круговой вихрь Размашистого бойца расходует действие, наносит полные удары и имеет интервал в минуту",()=>{
    const c=ready(["lchSwing"],[feat(1773,{technique:"whirl",second:"repeat"})])
    const whirl=c.actor.actions.find(a=>a.srd?.originKey==="sweep")
    assert.ok(whirl)
    c.roller.die=s=>s===20?15:3
    const hp=c.target.currentHP
    c.resolve(whirl)
    assert.equal(hp-c.target.currentHP,6)
    assert.equal(hp-c.foe.currentHP,6)
    assert.ok(c.actor.turnActionSpent)
    c.actor.actionSlotsRemaining=1
    c.actor.turnActionSpent=false
    c.resolve(whirl)
    assert.equal(hp-c.foe.currentHP,6)
    c.state.round+=10
    c.resolve(whirl)
    assert.equal(hp-c.foe.currentHP,12)
})

test("Аккуратный круговой удар сравнивает один к20 с несколькими КД и сохраняет хиты союзника",()=>{
    const c=ready(["lchWhirl"],[feat(1501,{technique:"careful",second:"mobile"})])
    const ally=fighter("ally","party"),armored=fighter("third","enemy")
    ally.position={x:2,y:2}
    armored.position={x:1,y:0}
    armored.AC=35
    c.state.combatants.push(ally,armored)
    const hp=c.foe.currentHP
    let d20s=0
    const roll=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=mode=>{d20s++;return roll(mode)}
    assert.equal(c.swing(),3)
    assert.equal(hp-c.foe.currentHP,3)
    assert.equal(d20s,1)
    assert.equal(hp-ally.currentHP,0)
    assert.equal(hp-armored.currentHP,0)
    assert.equal(c.actor.movementBonusFeet,10)
    assert.equal(c.swing(),6)
    assert.equal(hp-c.foe.currentHP,3)
})
test("Круговая атака задевает других даже при промахе по главной цели и защищает владельца от одной реакции",()=>{
    const c=ready(["lchWhirl"],[feat(1501,{technique:"careful",second:"mobile"})])
    c.target.AC=35
    assert.equal(c.swing(),0)
    assert.equal(c.foe.maxHP-c.foe.currentHP,3)
    assert.equal(c.actor.whirlEscape,c.foe)
    assert.equal(c.actor.movementBonusFeet,5)
})
test("Одиночный круговой удар даёт МУ 1. Широкий теряет мастерство, когда заденет ещё одну цель",()=>{
    const make=()=>ready(["lchWhirl"],[feat(1501,{technique:"single",second:"wide"})])
    const one=make()
    one.foe.position.x=7
    assert.equal(one.swing(),9)
    const wide=make()
    wide.foe.position={x:3,y:2}
    wide.foe.AC=wide.base+10
    assert.equal(wide.swing(),3)
    assert.equal(wide.foe.currentHP,wide.foe.maxHP)
    const more=make()
    more.foe.position={x:3,y:2}
    more.foe.AC=more.base+8
    more.swing()
    assert.equal(more.foe.maxHP-more.foe.currentHP,3)
})
