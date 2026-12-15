import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {add,rule,strike} from "./fixture.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {save,sizeRank} from "../../scripts/srd/core.mjs"

function sworn(name,...extra){
    const c=battle(rule("oath",{name}),rule("oath-channel",{uses:2}),...extra)
    rememberDefenders(c.state,c.actor)
    c.incoming=(value=5,t=c.actor)=>c.sim.resolveAttackDamage(c.state,c.target,t,strike({attackBonus:value}),c.roller,c.roundStats)
    c.charges=()=>c.actor.pools["origin:oath-channel"]
    c.roll(.4)
    return c
}
test("Священный щит защищает себя и союзника только в пределах ХАР и досягаемости",()=>{
    for(const [bonus,dist,saved] of [[5,5,true],[7,5,false],[5,65,false],[3,5,false]]){
        const c=sworn("devotion")
        const ally=c.ally("a",{position:{x:c.actor.position.x+dist/5,y:1}})
        assert.equal(c.incoming(bonus,ally),!saved && bonus>=4)
        assert.equal(c.charges(),saved?1:2)
        assert.equal(c.actor.reactionAvailable,!saved)
        if(saved)assert.ok(c.incoming(5))
    }
    const c=sworn("devotion")
    assert.ok(!c.incoming(6))
    assert.equal(c.charges(),1)
    const crit=sworn("devotion")
    crit.roll(.99)
    assert.ok(crit.incoming(-7))
    assert.equal(crit.charges(),2)
})
test("Месть запоминает одного напавшего, преимущество не переходит на соседнюю цель",()=>{
    const c=sworn("vengeance")
    c.incoming()
    const mode=t=>{
        const mode={}
        c.event(c,"attackMode",{target:t,action:c.action,attackPart:c.action,mode})
        return !!mode.advantage
    }
    assert.equal(c.charges(),1)
    assert.ok(mode(c.target))
    assert.ok(!mode(c.enemy("other")))
    c.actor.reactionAvailable=true
    c.incoming()
    assert.equal(c.charges(),1)
    c.state.round+=10
    assert.ok(!mode(c.target))
})
test("Клятвопреступник может пресечь чужую атаку раньше попадания, без лишнего действия или удара по другу",()=>{
    const c=sworn("breaker")
    c.target.currentHP=10
    assert.equal(c.incoming(),false)
    assert.equal(c.target.currentHP,0)
    assert.equal(c.actor.currentHP,120)
    assert.equal(c.charges(),1)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.reactionAvailable,false)
})
test("Оружие веры усиливает только выбранное оружие и только после получения старшей черты",()=>{
    const a=strike({id:"longsword",attackBonus:1})
    for(const enabled of [true,false]){
        const c=sworn("devotion",...enabled?[rule("oath-feature")]:[])
        assert.equal(c.attempt(c.target,a),enabled)
        assert.ok(!c.attempt(c.target,strike({id:"other",attackBonus:1})))
        assert.equal(c.charges(),2)
    }
})

test("Подвиг расходует бонус и одну попытку, увеличивает размер, восстанавливает хиты и запрещает Отход",()=>{
    const c=sworn("heroism")
    const rank=sizeRank(c.actor)
    assert.equal(c.get("oath-channel","heroism")?.actionSlot,"bonus")
    c.resolve("oath-channel","heroism")
    assert.equal(c.charges(),1)
    assert.equal(sizeRank(c.actor),rank+1)
    c.hit(8)
    assert.equal(c.target.currentHP,112)
    assert.equal(c.sim.useDisengageAction(c.actor),false)
    assert.ok(c.actor.bonusSpent)
    c.actor.currentHP=10
    c.next()
    assert.equal(c.actor.currentHP,13)
    assert.equal(c.sim.bonusMovement(c.actor,true),false)
    c.actor.currentHP=1
    c.next()
    assert.equal(c.actor.currentHP,1)
    for(let i=0;i<8;i++)c.next()
    assert.equal(sizeRank(c.actor),rank)
    assert.ok(c.sim.useDisengageAction(c.actor))
})
test("Нир’Каду снижает половинное укрытие для атак и спасбросков до своего следующего хода",()=>{
    const c=sworn("nir")
    const {actor:a,state,target:t}=c
    const attack=strike({tags:["weaponAttack","rwak","ranged"],range:60,attackBonus:4})
    state.world={canSee:()=>true,canSense:()=>true,lineOfEffect:()=>true,cover:()=>2,distance:()=>15}
    assert.equal(c.attempt(t,attack),true)
    assert.ok(a.bonusSpent && a.reactionAvailable)
    assert.equal(c.charges(),1)
    assert.equal(c.attempt(t,attack),true)
    assert.equal(c.charges(),1)
    c.next()
    state.world.cover=()=>5
    assert.equal(c.attempt(t,attack),false)
    assert.equal(c.charges(),0)
})
test("Нир’Каду не тратит заряд против полного укрытия и без укрытия",()=>{
    const c=sworn("nir")
    for(const cover of [Infinity,0]){
        c.state.world={canSee:()=>true,canSense:()=>true,lineOfEffect:()=>true,cover:()=>cover,distance:()=>15}
        assert.equal(c.attempt(c.target,strike({tags:["weaponAttack","rwak"],range:60})),!cover)
        assert.equal(c.charges(),2)
    }
})

test("По просьбе союзника Нир’Каду тратит именно реакцию на спасброске Ловкости",()=>{
    const c=sworn("nir")
    const {actor:a,state,target:t}=c
    const b=c.ally("b")
    state.world={canSee:()=>true,canSense:()=>true,lineOfEffect:()=>true,cover:()=>2,distance:()=>15}
    state.turn.actor=b
    t.saveBonuses.dex=0
    assert.equal(save({...c,actor:b},t,"dex",10),false)
    assert.equal(c.charges(),1)
    assert.equal(a.reactionAvailable,false)
    assert.equal(a.bonusSpent,false)
    assert.equal(save({...c,actor:b},t,"dex",10),false)
    assert.equal(c.charges(),1)
})

const smiter=(name,kind="humanoid",...extra)=>{
    const c=sworn(name,rule("divine-smite"),...extra)
    c.target.srd.kind=kind
    c.actor.spellSlots={1:{value:3}}
    c.actor.riders=[{kind:"divine-smite",trigger:"weapon-hit",damageType:"radiant",name:"Кара",spellLevel:1}]
    c.shot=()=>c.attempt(c.target,strike({tags:["weaponAttack","ranged","rwak"],range:60}))
    return c
}
test("Преданность выбирает одну кару. Половина урона излучением после сопротивления становится временными хитами",()=>{
    for(const [kind,amount,temporary] of [["undead",12,0],["humanoid",4,2],["fiend",12,0]]){
        const c=smiter("devotion",kind)
        if(kind==="humanoid")c.target.resistances=["radiant"]
        c.attempt()
        assert.equal(c.target.currentHP,120-6-amount)
        assert.equal(c.actor.tempHP,temporary)
        assert.equal(c.charges(),2)
    }
})
test("Гнилая кара меняет тип и увеличивает число кубов только по гуманоиду",()=>{
    for(const [kind,amount] of [["humanoid",12],["beast",8]]){
        const c=smiter("breaker",kind)
        c.target.immunities=["radiant"]
        c.attempt()
        assert.equal(c.target.currentHP,120-6-amount)
    }
})
test("Кара Нир’Каду разрешает выстрел и теряет один куб, у другой клятвы ячейка остаётся",()=>{
    const c=smiter("nir")
    c.shot()
    assert.equal(c.actor.spellSlots[1].value,2)
    assert.equal(c.target.currentHP,110)
    c.attempt()
    assert.equal(c.actor.spellSlots[1].value,2)
    const other=smiter("devotion")
    other.shot()
    assert.equal(other.actor.spellSlots[1].value,3)
})
test("Месть и Магистрат замедляют на один ход, задержание запрещает реакцию при провале спасброска",()=>{
    for(const name of ["vengeance","law"]){
        const c=smiter(name)
        c.target.saveBonuses.wis=-3
        const speed=c.target.speed
        c.attempt()
        assert.equal(c.target.speed,speed-10)
        assert.equal(c.target.reactionAvailable,name!=="law")
        c.next()
        assert.equal(c.target.speed,speed)
    }
})
test("Кара Подвига сбивает с ног цель подходящего размера",()=>{
    const c=smiter("heroism")
    c.attempt()
    assert.ok(c.target.conditions.some(k=>k.id==="prone"))
})

test("Аркана может оплатить ячейку союзника по 10 очков Наложения рук за круг, не оплачивает противника или бесплатную магию",()=>{
    const c=sworn("arcana",rule("oath-feature"),rule("lay-on-hands",{uses:25}))
    const {actor:a,state,sim}=c
    const b=c.ally("b",{position:{x:2,y:1}})
    const cast=(who,level=2,free=false)=>{
        who.spellSlots={2:{value:1}}
        who.actionSlotsRemaining=1
        const spell={...strike({tags:["spell"],spellLevel:level,requiresSpellSlot:!free,consumesSpellSlot:!free,damageFormula:"1d4"}),type:"damage"}
        sim.resolveTurnAction(state,who,spell,c.roller,c.roundStats)
        return who.spellSlots[2].value
    }
    const points=()=>a.pools["origin:lay-on-hands"]
    assert.equal(cast(b,2,true),1)
    assert.equal(cast(c.target),0)
    assert.equal(points(),25)
    assert.equal(cast(b),1)
    assert.equal(points(),5)
    assert.equal(cast(b),0)
    assert.equal(points(),5)
})
test("Аркана мешает концентрации только на уроне от конкретной кары",()=>{
    const c=smiter("arcana")
    c.target.concentration={id:"x",level:1}
    const modes=[]
    c.roller.d20=mode=>{modes.push(!!mode.disadvantage);return 20}
    c.attempt()
    c.hit(5)
    assert.deepEqual(modes.slice(-2),[true,false])
})
test("Клятвопреступник с продолжением клятвы заменяет Наложение рук на запас губительной силы без развития по уровню",()=>{
    const c=sworn("breaker",rule("oath-feature"),rule("lay-on-hands",{uses:12}))
    const a=c.get("lay-on-hands")
    assert.equal(a?.type,"attack")
    assert.ok(a.tags.includes("msak"))
    assert.equal(a.damageType,"necrotic")
    assert.ok(!c.get("lay-on-hands","heal"))
    c.roll(0)
    c.attempt(c.target,a)
    assert.equal(c.actor.pools["origin:lay-on-hands"],12)
    c.roll(.6)
    c.attempt(c.target,a)
    assert.equal(c.actor.pools["origin:lay-on-hands"],0)
    assert.equal(c.target.currentHP,36)
})

test("Закон запрещает реакции обеим сторонам в пределах 100 футов и снимается при выходе из области",()=>{
    const c=sworn("law")
    const {actor:a,target:t}=c
    const ally=c.ally("a",{position:{x:24,y:1}})
    const watch=x=>!!c.sim.reactionAttack(c.state,x,x===t?a:t)
    assert.ok(watch(a) && watch(t))
    c.resolve("oath-channel","reactions")
    assert.equal(watch(a),false)
    assert.equal(watch(t),false)
    assert.ok(ally.reactionAvailable)
    assert.equal(ally.srdLaw?.("reactions")??false,false)
    a.position.x=24
    assert.equal(t.srdLaw?.("reactions")??false,false)
    assert.equal(ally.srdLaw?.("reactions"),true)
})
test("Закон об одном круге учитывает ранг и не мешает остальным заклинаниям",()=>{
    const c=sworn("law")
    assert.ok(c.get("oath-channel","spell-2"))
    assert.ok(!c.get("oath-channel","spell-3"))
    c.resolve("oath-channel","spell-2")
    for(const spellLevel of [0,1,2,3]){
        const action=strike({spellLevel,tags:["spell","rsak"]})
        assert.equal(c.sim.isActionAvailable(action,c.sim.options,c.target),spellLevel!==2)
    }
})
test("Правовой статус даёт союзнику временные хиты и один д4 в раунд, смена статуса снимает первый",()=>{
    const c=sworn("law",rule("oath-feature"))
    const t=c.ally("a",{currentHP:50})
    const action=c.get("oath-feature","protect")
    assert.ok(action)
    c.resolve("oath-feature","protect")
    assert.equal(t.tempHP,3)
    const check=()=>c.event({...c,actor:t},"saveFailed",{mode:{},ability:"wis",dc:12,roll:10,bonus:0})
    assert.ok(check())
    assert.ok(!check())
    c.next()
    assert.ok(check())
    c.resolve("oath-feature","supervise")
    c.next()
    assert.ok(!check())
    assert.equal(c.target.currentHP,118)
})
