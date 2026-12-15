import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {equipped,weapon,feat} from "./equipment.mjs"
import {normalDistance,effectiveCover} from "../../scripts/origins/strikes.mjs"
import {cancelCritical} from "../../scripts/origins/defenses.mjs"
import {strikeObject} from "../../scripts/srd/structures.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"

const sword=()=>weapon("rapier","1d8",["fin"])
const armed=(...abilities)=>equipped([sword(),...abilities.map(ix=>feat(ix))])
test("Парирование Мастера-фехтовальщика. КД + БМ от одного рукопашного попадания только с фехтовальным оружием",()=>{
    function parry(c,by=0,extra={}){
        const t=c.actor
        const ctx={...c,actor:c.target}
        return !!c.event(ctx,"preventHit",{target:t,action:strike(),d20:14,attackTotal:getArmorClass(t,0)+by,cover:0,...extra})
    }
    const c=armed(1696)
    assert.ok(!parry(c,4))
    assert.ok(!parry(c,0,{d20:20}))
    assert.ok(!parry(c,0,{action:strike({tags:["ranged","rwak"]})}))
    assert.ok(c.actor.reactionAvailable)
    assert.ok(parry(c,3))
    assert.ok(!c.actor.reactionAvailable)
    assert.ok(!parry(c))
    assert.equal(c.actor.AC,16)
    const blind=armed(1696)
    blind.actor.conditions=[{id:"blinded"}]
    assert.ok(!parry(blind))
    const dropped=armed(1696)
    dropped.actor.srdDropped=new Set(["rapier"])
    assert.ok(!parry(dropped))
    assert.ok(!parry(equipped([feat(1696),weapon("club")])))
    assert.ok(!parry(armed()))
})
test("Фехтовальщик добавляет Ловкость на ответную атаку, обычный удар остаётся без прибавки",()=>{
    const damage=opportunity=>{
        const c=armed(1696),w=c.get("rapier")
        c.sim.resolveAttackDamage(c.state,c.actor,c.target,w,c.roller,c.roundStats,{...w.attacks[0],opportunity})
        return 120-c.target.currentHP
    }
    assert.equal(damage(true),damage(false)+2)
})
test("Дикие инстинкты дают Чувство опасности. Ослепление или глухота мешают заметить риск",()=>{
    const c=armed(2009),a=c.actor
    const save=(ability,condition)=>{
        a.conditions=condition?[{id:condition}]:[]
        const mode={}
        c.event(c,"saveMode",{ability,mode,action:strike(),caster:c.target})
        return !!mode.advantage
    }
    assert.ok(save("dex"))
    for(const status of ["blinded","deafened","incapacitated"])assert.ok(!save("dex",status))
    assert.ok(!save("wis"))
    assert.ok(a.srd.features["feral-instinct"])
})
test("Меткий стрелок сокращает укрытие на ступень и убирает помеху за дальность только для дальнобойного оружия",()=>{
    const c=armed(1701),bow=strike({tags:["ranged","weaponAttack","rwak"]})
    assert.equal(normalDistance(c.actor,bow,60),0)
    assert.deepEqual([0,2,5,Infinity].map(n=>effectiveCover(c.actor,bow,null,n)),[0,0,2,Infinity])
    const spell=strike({tags:["spell","ranged","rsak"]})
    assert.equal(normalDistance(c.actor,spell,60),60)
    assert.equal(effectiveCover(c.actor,spell,null,5),5)
    assert.equal(effectiveCover(c.actor,strike(),null,5),5)
})
test("Стили добавляют характеристику к урону второй рукой и +2 к метанию без бонуса к атаке",()=>{
    const build=(...ids)=>equipped([weapon("scimitar","1d6",["fin","lgt"]),
        weapon("dagger","1d4",["lgt","fin","thr"],{range:{value:20,long:60,units:"ft"}}),...ids.map(i=>feat(i))])
    const base=build(),two=build(2763),thrown=build(2771)
    for(const c of [two,thrown]){
        const tests=[w=>w.tags.includes("rwak"),w=>w.actionSlot==="bonus" && w.sourceId==="scimitar",
            w=>w.actionSlot==="action" && w.sourceId==="scimitar"]
        for(const [i,match] of tests.entries()){
            const b=base.actor.actions.find(match),w=c.actor.actions.find(match)
            assert.equal(w.attackBonus,b.attackBonus)
            const value=v=>c.roller.roll(v.damageParts[0].formula)
            assert.equal(value(w)-value(b),c===two?(i===1?3:0):(i===0?2:0))
        }
    }
})
test("Адамантитовое тело защищает без доспеха, без реакции и с расходом одного заряда",()=>{
    const c=armed(642),a=c.actor
    const k=a.srd.origins.rules["cancel-crit"][0].resource
    a.srd.armored=true
    assert.ok(!cancelCritical(c,a))
    assert.equal(a.pools[k],1)
    a.srd.armored=false
    assert.ok(cancelCritical(c,a))
    assert.ok(!cancelCritical(c,a))
    assert.ok(a.reactionAvailable)
    assert.equal(a.pools[k],0)
})
test("Адамантитовое тело усиливает безоружную атаку по предмету на минуту, тем же запасом и бонусным действием",()=>{
    const c=battle(rule("cancel-crit",{uses:1,unarmored:true}))
    c.roll(.5)
    const attack=strike({tags:["melee","mwak","unarmed","weaponAttack"]})
    c.actor.actions=[attack]
    const hit=()=>{
        let value
        c.actor.actionSlotsRemaining=1
        c.actor.turnActionSpent=false
        strikeObject(c,attack,{distance:5,cover:0},{hp:30,ac:12},parts=>value=parts[0].amount)
        return value
    }
    assert.equal(hit(),11)
    assert.equal(c.actor.pools["origin:cancel-crit"],0)
    assert.ok(c.actor.bonusSpent)
    assert.ok(!cancelCritical(c,c.actor))
    c.state.round+=9
    assert.equal(hit(),11)
    c.state.round++
    assert.equal(hit(),7)
})
