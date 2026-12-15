import test from "node:test"
import assert from "node:assert/strict"

import {setup} from "../srd/duel.mjs"
import {rule,add} from "./fixture.mjs"
import {improveRoll} from "../../scripts/origins/rolls.mjs"
import {projectOrigins} from "../../scripts/origins/projection.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"

function caster(...rules){
    const c=setup(["magic-missile","healing-word","fire-bolt","mage-armor","shield"])
    add(c.actor,...rules)
    c.actor.turnSpellCast={}
    c.actor.actionSlotsRemaining=2
    c.state.turn={actor:c.actor}
    c.spell=k=>c.actor.actions.find(a=>a.srd?.key===k)
    c.usable=k=>c.sim.isActionAvailable(c.spell(k),c.state.options,c.actor)
    c.pay=k=>c.sim.consumeAction(c.actor,c.spell(k))
    return c
}

test("Ломающий ограничения тратит один заряд только при нарушении правила заклинания за БД, в обоих порядках",()=>{
    for(const order of [["healing-word","magic-missile"],["magic-missile","healing-word"]]){
        for(const count of [0,1]){
            const c=caster(rule("bonus-spell-limit",{uses:1}))
            const p=c.actor.pools
            p["origin:bonus-spell-limit"]=count
            assert.ok(c.usable(order[0]))
            c.pay(order[0])
            for(let i=0;i<3;i++)assert.equal(c.usable(order[1]),!!count)
            assert.equal(p["origin:bonus-spell-limit"],count)
            if(count){
                c.pay(order[1])
                assert.equal(p["origin:bonus-spell-limit"],0)
                assert.equal(c.actor.spellSlots[1].value,0)
            }
            assert.ok(!c.usable("healing-word"))
        }
    }
    const c=caster(rule("bonus-spell-limit",{uses:2}))
    c.pay("healing-word")
    c.pay("fire-bolt")
    assert.equal(c.actor.pools["origin:bonus-spell-limit"],2)
})
test("Сильное волшебство усиливает стрелы, списывает младшую ячейку и не расходует ничего на предпросмотр",()=>{
    for(const n of [0,1]){
        const c=caster(rule("strong-magic",{uses:1}))
        c.actor.pools["origin:strong-magic"]=n
        assert.equal(c.sim.effectiveSlot(c.actor,c.spell("mage-armor")),1)
        assert.equal(c.sim.effectiveSlot(c.actor,c.action),1+n)
        assert.equal(c.actor.pools["origin:strong-magic"],n)
        c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats)
        assert.equal(c.actor.spellSlots[1].value,1)
        assert.equal(c.actor.spellSlots[2].value,2)
        assert.equal(c.actor.pools["origin:strong-magic"],0)
        assert.equal(c.target.currentHP,120-2*(3+n))
    }
})
test("Сильное волшебство не повышает 9-ю ячейку, может спасти провал Магии тем же ресурсом",()=>{
    const c=caster(rule("strong-magic",{uses:1}))
    for(let n=1;n<9;n++)c.actor.spellSlots[n].value=0
    assert.equal(c.pay("magic-missile"),9)
    assert.equal(improveRoll(c,c.actor,2,"check","int","his"),0)
    assert.equal(improveRoll(c,c.actor,1,"check","int","arc"),1)
    assert.equal(improveRoll(c,c.actor,1,"check","int","arc"),0)
})
test("Маг смерти прибавляет бонус атаки к чарам, не повышая их КС и не затрагивая остальное оружие",()=>{
    const c=caster(rule("spell-attack",{bonus:1}))
    const spell=c.spell("fire-bolt"),actor=c.actor
    const doc={system:{},flags:{}}
    const weapon=new CombatActionModel({id:"sword",sourceId:"blade",type:"attack",name:"Клинок",attackBonus:5,tags:["weaponAttack","mwak"]})
    actor.actions.push(weapon)
    const items=[{id:spell.sourceId,type:"spell",system:{school:"evo"}}]
    projectOrigins(doc,actor,null,items,CombatActionModel)
    assert.equal(c.spell("fire-bolt").attackBonus,spell.attackBonus+1)
    assert.equal(c.spell("fire-bolt").saveDC,spell.saveDC)
    assert.equal(actor.actions.find(a=>a.id==="sword").attackBonus,5)
})

import {strike} from "./fixture.mjs"
import {effect} from "../../scripts/srd/core.mjs"
test("Волшебное оружие повышается до +2 или +3 только на порогах 4 и 6, без траты на холостой уровень",()=>{
    for(const level of [2,3,4,5,6,7,8]){
        const c=setup(["magic-weapon"])
        add(c.actor,rule("strong-magic",{uses:1}))
        for(const [n,slot] of Object.entries(c.actor.spellSlots))slot.value=Number(n)===level?1:0
        const weapon=strike({sourceId:"mace",attackCount:1,attacks:[strike({sourceId:"mace"})]})
        c.actor.actions.push(weapon)
        const boost=level===3 || level===5
        assert.equal(c.sim.effectiveSlot(c.actor,c.action),level+Number(boost))
        c.actor.actionSlotsRemaining=1
        c.state.turn={actor:c.actor}
        c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats)
        assert.equal(c.actor.spellSlots[level].value,0)
        assert.equal(c.actor.pools["origin:strong-magic"],Number(!boost))
        assert.equal(effect(c.actor,"magic-weapon").bonus,level>=5?3:level>=3?2:1)
    }
})

import {battle} from "./battle.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
test("Магическое направление перебрасывает провал к20 один раз, второй результат обязателен",()=>{
    for(const [first,second,total,cost] of [[.5,.1,4,1],[.3,.9,20,1],[.95,.1,21,0]]){
        const c=battle(rule("metamagic",{uses:4,points:4}),rule("magical-guidance"))
        const rolls=[first,second]
        c.roller=new DiceRoller(()=>rolls.shift())
        assert.equal(check(c,c.actor,"str",14),total)
        assert.equal(c.actor.pools["origin:metamagic"],4-cost)
    }
})
test("Метамагия обменивает подходящую ячейку на восстановление только потраченных очков черты",()=>{
    const c=battle(rule("metamagic",{uses:2,points:2}))
    const r=c.get("metamagic")
    assert.equal(r.actionSlot,"bonus")
    assert.ok(!c.resolve("metamagic"))
    c.actor.pools["origin:metamagic"]=0
    for(let n=4;n<=9;n++)c.actor.spellSlots[n].value=0
    c.actor.spellSlots[3].value=0
    assert.ok(!c.resolve("metamagic"))
    c.actor.spellSlots[3].value=1
    assert.ok(c.resolve("metamagic"))
    assert.equal(c.actor.pools["origin:metamagic"],2)
    assert.equal(c.actor.spellSlots[3].value,0)
    assert.equal(c.actor.spellSlots[2].value,2)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.ok(c.actor.bonusSpent)
})

import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {applyGrants} from "../../scripts/origins/grants.mjs"
test("Проблеск гениальности срабатывает на проверке или спасброске союзника, только в пределах 30 футов с расходом реакции и запаса",()=>{
    for(const kind of ["save","check"])for(const [n,d,ok] of [[4,30,true],[5,30,false],[1,35,false]]){
        const c=battle()
        const t=c.ally("inventor",{position:{x:1+d/5,y:1}})
        add(t,rule("flash-of-genius",{uses:2}))
        t.abilityMods.int=4
        c.roll(.5)
        rememberDefenders(c.state,t)
        const result={total:12}
        const total=kind==="save"?c.event(c,"saveFailed",{ability:"str",roll:11,bonus:1,dc:12+n,mode:{},result})?
            result.total:12:check(c,c.actor,"str",12+n)
        assert.equal(total,ok?16:12)
        assert.equal(t.reactionAvailable,!ok)
        assert.equal(t.pools["origin:flash-of-genius"],ok?1:2)
    }
})
test("Подготовка плута разрешает взять воровские инструменты вместо первого навыка, обучение изобретателя выбирает только освоенные",()=>{
    for(const ix of [2170,2271]){
        const tools={thief:{value:1},herb:{value:1},dice:{value:0}}
        const ctx={actor:{system:{skills:{acr:{value:1}},abilities:{},traits:{languages:{value:[]}},tools}},skillLabels:{acr:"Акробатика"},level:10,
            origin:{notes:new Set()},pick:(k,n,p)=>p.find(i=>i.id==="thief")?.id??p.at(-1).id}
        applyGrants(ctx,ix===2170?{ix,expertTools:2}:{ix,expertiseChoice:1,extraExpertiseAt:10},"test",{ix})
        assert.equal(tools.thief.value,2)
        assert.equal(tools.herb.value,ix===2170?2:1)
        assert.equal(tools.dice.value,0)
        assert.equal(ctx.actor.system.skills.acr.value,ix===2170?1:2)
    }
})
