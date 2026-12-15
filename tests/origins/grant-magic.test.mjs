import test from "node:test"
import assert from "node:assert/strict"

import {magic} from "./magic.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"
import {effect,has,canReact} from "../../scripts/srd/core.mjs"
import {rule} from "./fixture.mjs"

test("Дополнительные заклинания порождают реальные варианты, не теряют врождённое применение и не плодят ячейки",()=>{
    for(const id of "gust ray-of-sickness cause-fear aganazzars-scorcher tidal-wave mind-spike tashas-mind-whip conjure-barrage wither-and-bloom maximilians-earthen-grasp".split(" ")){
        const c=magic(id)
        const count=id==="gust"?1:2
        assert.equal(c.spells.length,count,id)
        assert.equal(c.spell.type,"srd",id)
        assert.ok(c.spell.executable && !c.spell.disabled,id)
        assert.equal(c.spell.srd.castAbility,"wis")
        assert.equal(c.spell.saveDC,15)
        if(count===2){
            assert.equal(c.spell.costs.length,1)
            assert.equal(c.slot.costs.length,0)
            assert.equal(c.slot.spellLevel,c.spell.spellLevel)
        }
    }
})
test("Без метки источника, после отключения основной активности или подмены паспорта действие не подставляется",()=>{
    for(const change of [i=>delete i.flags["rebreya-gen"],i=>Object.values(i.system.activities)[0].disabled=true,
        i=>i.system.identifier="x",i=>i.system.source.rules="2024"]){
        assert.equal(magic("gust",{change}).spells.length,0)
    }
})
test("Луч болезни: атака заклинанием, отдельный спасбросок и отравление до конца следующего хода",()=>{
    const c=magic("ray-of-sickness")
    c.target.position.x=5
    assert.ok(c.cast())
    assert.equal(c.target.currentHP,110)
    assert.ok(has(c.target,"poisoned"))
    assert.equal(c.actor.pools[c.spell.costs[0].key],0)
    assert.equal(c.actor.spellSlots[1].value,2)
    c.step(c.actor,"end")
    assert.ok(has(c.target,"poisoned"))
    c.step()
    c.step(c.actor,"end")
    assert.ok(!has(c.target,"poisoned"))
})
test("Шквал отталкивает только на провале, Вызов страха игнорирует конструктов и требует концентрации",()=>{
    const c=magic("gust")
    assert.ok(c.cast())
    assert.equal(c.target.position.x,3)
    const f=magic("cause-fear")
    f.target.srd.kind="construct"
    assert.ok(!f.cast())
    f.target.srd.kind="humanoid"
    assert.ok(f.cast())
    assert.ok(f.actor.concentration && has(f.target,"frightened"))
    f.end()
    assert.ok(!has(f.target,"frightened"))
})

test("Психическая плеть не усиливает урон повышенной ячейкой, добавляет цель и запрещает реакцию",()=>{
    const c=magic("tashas-mind-whip")
    const t=c.enemy("second",{position:{x:3,y:1},saveBonuses:{int:-20}})
    c.actor.spellSlots[2].value=0
    assert.ok(c.cast(c.slot))
    assert.equal(t.currentHP,108)
    assert.equal(c.target.currentHP,108)
    c.target.reactionAvailable=true
    assert.ok(!canReact(c.target))
    c.step(c.target)
    c.sim.consumeAction(c.target,c.target.actions[0])
    assert.equal(c.target.bonusSpent,true)
    assert.equal(c.sim.availableMovement(c.target),0)
    c.step(c.target,"end")
    assert.ok(canReact(c.target))
})
test("Пронзание разума держит концентрацию только после провала, а Приливная волна сбивает с ног",()=>{
    const c=magic("mind-spike")
    assert.ok(c.cast())
    assert.ok(c.actor.concentration && effect(c.target,"mind-spike"))
    c.end()
    assert.ok(!effect(c.target,"mind-spike"))
    c.step()
    c.target.saveBonuses.wis=30
    assert.ok(c.cast(c.slot))
    assert.ok(!c.actor.concentration)
    const t=magic("tidal-wave")
    assert.ok(t.cast())
    assert.ok(has(t.target,"prone"))
})
test("Земляная хватка: успешный спасбросок полностью предотвращает сжатие",()=>{
    const c=magic("maximilians-earthen-grasp")
    c.target.saveBonuses.str=20
    assert.ok(c.cast())
    assert.equal(c.target.currentHP,120)
    c.step()
    c.target.saveBonuses.str=-12
    assert.ok(c.cast(c.slot))
    assert.ok(has(c.target,"restrained"))
    assert.equal(c.target.currentHP,112)
    c.end()
    assert.ok(!has(c.target,"restrained"))
})

import {canSee} from "../../scripts/srd/core.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"

test("После Плети выбравший движение продолжает идти, но не атакует и не добирает бонусное действие",()=>{
    for(const map of [false,true]){
        const c=magic("tashas-mind-whip")
        c.target.position.x=5
        if(map){
            c.state.roller=c.roller
            c.target.start=true
            startEncounter(c.sim,c.state,captureScene({id:"whip",width:1200,height:500,grid:{size:100,distance:5,units:"ft",type:1},
                environment:{globalLight:{enabled:true,bright:true}}}))
        }
        assert.ok(c.cast())
        c.step(c.target)
        c.sim.prepareMovementForAction(c.state,c.target,c.target.actions[0],c.roller,c.roundStats)
        assert.equal(c.target.position.x,2)
        assert.equal(c.target.actionSlotsRemaining,0)
        assert.equal(c.target.bonusSpent,true)
        assert.ok(c.sim.availableMovement(c.target)>0)
    }
})
test("Пронзание разума обходит невидимость только для наложившего заклинание",()=>{
    const c=magic("mind-spike")
    const ally=c.ally("other")
    assert.ok(c.cast())
    c.target.invisible=true
    assert.equal(canSee(c,c.actor,c.target),true)
    assert.equal(canSee(c,ally,c.target),false)
    c.end()
    assert.equal(canSee(c,c.actor,c.target),false)
})
test("Увядание и цветение исключает союзника из урона и вычитает его собственную Кость Хитов",()=>{
    const c=magic("wither-and-bloom")
    c.target.position.x=6
    const ally=c.ally("ally",{position:{x:6,y:2},currentHP:50})
    ally.pools["hd:d8"]=1
    assert.ok(c.cast())
    assert.equal(c.target.currentHP,112)
    assert.equal(ally.currentHP,59)
    assert.equal(ally.pools["hd:d8"],0)
    c.step()
    assert.ok(c.cast(c.slot))
    assert.equal(ally.currentHP,59)
})
test("Дварфийская стойкость при Уклонении лечит только при доступной кости, Стойкий повышает минимум",()=>{
    for(const durable of [false,true]){
        const c=magic("gust",{rules:[rule("dwarven-fortitude"),...durable?[rule("hit-die-floor")]:[]]})
        c.actor.currentHP=40
        c.actor.pools["hd:d10"]=1
        c.roll(0)
        c.state.turn={...c}
        assert.ok(c.sim.tryDodge(c.state,c.actor))
        assert.equal(c.actor.currentHP,durable?44:43)
        assert.equal(c.actor.pools["hd:d10"],0)
        c.step()
        assert.ok(c.sim.tryDodge(c.state,c.actor))
        assert.equal(c.actor.currentHP,durable?44:43)
    }
})

test("Слово сияния на 5-м уровне выбирает только видимых противников у заклинателя и не наносит урон при успехе",()=>{
    const c=magic("word-of-radiance")
    const safe=c.enemy("safe",{saveBonuses:{con:30}}),other=c.enemy("other",{saveBonuses:{con:-30}})
    const friend=c.ally("friend")
    const far=c.enemy("far",{position:{x:6,y:1}})
    assert.equal(c.spell.spellLevel,0)
    c.cast()
    for(const t of [c.target,other])assert.equal(t.currentHP,112)
    for(const t of [safe,friend,far])assert.equal(t.currentHP,120)
})
