import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {projectOrigins} from "../../scripts/origins/projection.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {bardDie,knows,effect} from "../../scripts/srd/core.mjs"
import {eligibleForm,beastOptions} from "../../scripts/srd/beast-forms.mjs"
import {maximumUses} from "../../scripts/origins/documents.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"

function trained(level,...grants){
    const c=battle(...grants)
    const a=c.actor
    a.level=level
    a.proficiencyBonus=2+Math.floor((level-1)/4)
    a.srd.classes={wizard:level}
    a.actions=[c.action]
    projectOrigins({},a,null,[],CombatActionModel)
    c.roll(.5)
    return c
}

test("Бард из черт сохраняет к6, тратит свой ресурс за бонусное действие и слышит ограничения цели",()=>{
    const c=trained(17,rule("bardic-inspiration",{die:6,uses:1}),rule("countercharm"))
    const ally=c.ally("a")
    assert.equal(bardDie(c.actor),6)
    assert.equal(c.get("bardic-inspiration")?.actionSlot,"bonus")
    c.resolve("bardic-inspiration")
    assert.equal(c.actor.bonusSpent,true)
    assert.ok(effect(ally,"bardic-inspiration"))
    assert.equal(c.actor.pools["origin:bardic-inspiration"],0)
    assert.equal(c.get("countercharm")?.actionSlot,"action")
    assert.deepEqual(c.actor.srd.classes,{wizard:17})
})
test("Плутовская подготовка растёт от уровня взятия, Мастер плут добавляет 1к6, даже волшебнику",()=>{
    const damage=(at,extra=false)=>{
        const c=trained(16,rule("sneak-attack",{taken:at,interval:4}),...(extra?[rule("sneak-plus")]:[]))
        c.ally("support")
        const a=strike({tags:["mwak","weaponAttack","melee","fin"]})
        c.attempt(c.target,a)
        c.attempt(c.target,a)
        return 120-c.target.currentHP
    }
    assert.equal(damage(16),18)
    assert.equal(damage(4),30)
    assert.equal(damage(4,true),34)
})
test("Уклонение, здоровье, надёжный талант и улучшенная кара подключаются к штатным правилам",()=>{
    const c=trained(12,...["uncanny-dodge","evasion","divine-health","reliable-talent","improved-divine-smite"].map(k=>rule(k)))
    assert.ok(c.actor.srd.evasion)
    for(const k of ["uncanny-dodge","divine-health","reliable-talent","radiant-strikes"])assert.ok(knows(c.actor,k),k)
    c.attempt()
    assert.equal(c.target.currentHP,108)
})
test("Заимствованная аура имеет собственные предел и радиус даже на 20-м уровне",()=>{
    for(const [extended,expected] of [[false,[3,0,0]],[true,[5,5,0]]]){
        const c=trained(20,rule("aura-of-protection",{max:"half-pb",range:10}),
            ...(extended?[rule("aura-of-protection",{max:"pb",range:30})]:[]))
        c.actor.abilityMods.cha=5
        c.actor.passiveEffects=[]
        projectOrigins({},c.actor,null,[],CombatActionModel)
        const a=c.ally("a")
        const result=[2,6,7].map(x=>{
            a.position.x=x+1
            return c.sim.rollActiveSaveBonus(c.state,a,"wis",c.roller).total
        })
        assert.deepEqual(result,expected)
    }
})
test("Наложение рук не создаёт уровни паладина и тратит по единице за каждый хит",()=>{
    const c=trained(12,rule("lay-on-hands",{uses:20}),rule("divine-smite"))
    const a=c.ally("a",{currentHP:116})
    assert.ok(c.get("lay-on-hands"))
    c.resolve("lay-on-hands")
    assert.equal(a.currentHP,120)
    assert.equal(c.actor.pools["origin:lay-on-hands"],16)
    assert.equal(c.actor.srd.classes.paladin,undefined)
    assert.equal(c.actor.riders.filter(r=>r.kind==="divine-smite").length,1)
})
test("Дикая форма из черты меняет пределы на 12 и 16 уровнях и использует один заряд",()=>{
    const bear=beastOptions.find(p=>p.key==="brown-bear")
    const wolf=beastOptions.find(p=>p.key==="wolf")
    const shark=beastOptions.find(p=>p.key==="reef-shark")
    for(const l of [5,11,12,15,16]){
        const c=trained(l,rule("wild-shape",{uses:1}))
        const can=p=>eligibleForm("wild-shape",c.actor,p)
        assert.equal(can(wolf),true)
        assert.equal(can(shark),l>=12)
        assert.equal(can(bear),l>=16)
        assert.ok(c.get("wild-shape"))
        c.resolve("wild-shape")
        assert.equal(c.actor.srd.kind,"beast")
        assert.equal(c.actor.pools["origin:wild-shape"],0)
    }
})
test("У Безрассудства 2/3/5 зарядов, восстановление через 10 раундов после последнего",()=>{
    const trait=featByHeading.get(2004).effects[0]
    assert.deepEqual([5,6,13,14].map(l=>maximumUses(trait,l,{})),[2,3,3,5])
    const c=trained(5,rule("reckless-attack",{uses:2}))
    const attack=()=>c.sim.activateRecklessAttack(c.state,c.actor,c.action,c.action)
    const next=n=>{
        c.state.round=n
        c.state.turn={actor:c.actor}
        c.sim.refreshStartOfTurnDefenses(c.actor)
        c.turn(c.actor)
    }
    assert.ok(attack())
    next(3)
    assert.ok(attack())
    next(12)
    assert.ok(!attack())
    next(13)
    assert.ok(attack())
})

test("Ци платится один раз за шквал из двух атак и делит запас с Поступью ветра",async()=>{
    const {martialArtsDie}=await import("../../scripts/srd/core.mjs")
    const ki=()=>rule("ki",{points:2,uses:2})
    const martial=()=>rule("martial-arts")
    assert.deepEqual([5,6,9,10,13,14,16,17].map(n=>martialArtsDie(trained(n,martial()).actor)),[4,6,6,8,8,10,10,12])
    const c=trained(10,ki(),martial(),rule("monk-defense"),rule("ki-empowered-strikes"))
    assert.equal(c.actor.AC,16)
    assert.ok(knows(c.actor,"empowered-strikes"))
    assert.ok(c.get("ki","flurry-of-blows"))
    assert.ok(c.get("ki","patient-defense"))
    assert.ok(!c.resolve("ki","flurry-of-blows"))
    c.attempt()
    const hp=c.target.currentHP
    c.resolve("ki","flurry-of-blows")
    assert.equal(hp-c.target.currentHP,14)
    assert.equal(c.actor.pools["origin:ki"],1)
    c.next()
    assert.ok(c.sim.bonusMovement(c.actor,true))
    assert.equal(c.actor.pools["origin:ki"],0)
    c.next()
    assert.ok(!c.sim.bonusMovement(c.actor,true))
})
test("Медленное падение от черты использует 5 × БМ, отражение получает базовую версию",async()=>{
    const {deflect}=await import("../../scripts/srd/monk.mjs")
    const {impact}=await import("../../scripts/srd/falling.mjs")
    const c=trained(12,rule("slow-fall"),rule("deflect-missiles"))
    impact(c,c.actor,80)
    assert.equal(c.actor.currentHP,108)
    assert.ok(knows(c.actor,"deflect-attacks"))
    const d=trained(12,rule("deflect-missiles"))
    assert.equal(deflect(d,d.actor,strike(),18),9)
})
test("Железная воля активирует Второе дыхание без расхода действия при половине хитов",()=>{
    const c=trained(9,rule("iron-will"),rule("reb-second-wind",{uses:4}))
    c.actor.currentHP=60
    c.next()
    assert.equal(c.actor.currentHP,68)
    assert.equal(c.actor.pools["origin:reb-second-wind"],2)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.bonusSpent,false)
    assert.ok(!c.resolve("reb-second-wind","bonus"))
    c.next()
    assert.ok(c.resolve("reb-second-wind","bonus"))
    assert.equal(c.actor.currentHP,76)
    assert.equal(c.actor.pools["origin:reb-second-wind"],0)
    assert.equal(c.actor.bonusSpent,true)
})
test("Стальное сердце спасает на недостающие хиты только ментальный спасбросок, расходуя кость",()=>{
    const c=trained(12,rule("steel-heart"),rule("reb-second-wind",{uses:6}))
    const save=(ability,missing)=>c.event(c,"saveFailed",{mode:{},ability,roll:10,dc:10+missing,bonus:0})
    assert.ok(!save("wis",3))
    c.actor.currentHP=49
    assert.ok(!save("con",2))
    assert.ok(!save("int",9))
    assert.ok(save("cha",3))
    assert.equal(c.actor.pools["origin:reb-second-wind"],5)
})
test("Воинская решимость срабатывает против испуга и даёт преимущество на Запугивание",async()=>{
    const {checkMode}=await import("../../scripts/srd/checks.mjs")
    const c=trained(7,rule("fighter-resolve"))
    assert.equal(checkMode(c,c.actor,"cha",{skill:"itm"}).advantage,true)
    const reroll=id=>c.event(c,"saveFailed",{mode:{},ability:"wis",roll:2,dc:10,bonus:0,action:{conditionPayload:{id}}})
    assert.ok(!reroll("poisoned"))
    assert.ok(reroll("frightened"))
})

test("Кара из черты Ребреи один раз в ход, без бесплатного усиления против нежити",()=>{
    const c=trained(12,rule("divine-smite"))
    const {actor,target,action,state,sim}=c
    target.srd.kind="undead"
    actor.spellSlots={1:{value:1},5:{value:2}}
    const smite=()=>sim.collectOnHitRiders(state,actor,target,action,action).map(p=>p.formula)
    assert.deepEqual(smite(),["2d8"])
    assert.deepEqual(smite(),[])
    assert.equal(actor.spellSlots[5].value,2)
    state.srdTurn++
    state.turn={actor:target}
    assert.deepEqual(smite(),["5d8"])
    assert.equal(actor.spellSlots[5].value,1)
    const normal=trained(12)
    normal.target.srd.kind="undead"
    normal.actor.spellSlots={1:{value:2}}
    normal.actor.riders=[{...actor.riders[0],id:"paladin"}]
    for(let i=0;i<2;i++)assert.equal(normal.sim.collectOnHitRiders(normal.state,normal.actor,normal.target,
        normal.action,normal.action)[0].formula,"3d8")
})

test("Чувство из черты берёт половину модификатора и расходует один заряд на обнаружение нежити",()=>{
    const e=featByHeading.get(2225).effects[0]
    assert.deepEqual([13,14,18,20].map(value=>maximumUses(e,8,{cha:{value}})),[1,2,3,3])
    const c=trained(8,rule("divine-sense",{uses:2}))
    c.target.srd.kind="undead"
    assert.equal(c.get("divine-sense")?.actionSlot,"action")
    c.resolve("divine-sense")
    assert.equal(c.actor.pools["origin:divine-sense"],1)
    assert.ok(effect(c.actor,"divine-sense")?.expireEnd)
})
test("Божественный канал от черты общий, без вымышленных уровней жреца",()=>{
    const c=trained(8,rule("channel-divinity",{uses:1}))
    const a=c.ally("a",{currentHP:1})
    const heal=c.get("channel-divinity","channel-divinity-preserve-life")
    const turn=c.get("channel-divinity","channel-divinity-turn-undead")
    assert.ok(heal && turn)
    assert.equal(c.actor.srd.classes.cleric,undefined)
    c.resolve("channel-divinity","channel-divinity-preserve-life")
    assert.equal(a.currentHP,11)
    assert.equal(c.actor.pools["origin:channel-divinity"],0)
    c.next()
    assert.equal(c.sim.isActionAvailable(turn,c.sim.options,c.actor),false)
})

test("Поглощение стихий хранит тип и ранг ячейки до первого ближнего попадания только следующего хода",()=>{
    for(const expired of [true,false]){
        const c=trained(7)
        const {actor,sim,state,target}=c
        actor.actions.push(new CombatActionModel({name:"Поглощение стихий",type:"reaction",actionSlot:"reaction",tags:["spell"],
            reaction:{kind:"absorb-elements"},spellLevel:1,consumesSpellSlot:true}))
        actor.spellSlots={3:{value:1}}
        const parts=(a=c.action)=>sim.collectOnHitRiders(state,actor,target,a,a)
        assert.ok(sim.tryAbsorbElements(state,actor,[{type:"acid",amount:4},{type:"fire",amount:9}]))
        assert.equal(actor.spellSlots[3].value,0)
        assert.deepEqual(parts(),[])
        c.turn(target)
        assert.deepEqual(parts(),[])
        sim.refreshStartOfTurnDefenses(actor)
        c.next()
        assert.deepEqual(parts(strike({tags:["rwak"],range:60})),[])
        if(expired)c.event(c,"end")
        assert.deepEqual(parts(),expired?[]:[{formula:"3d6",type:"fire"}])
        assert.deepEqual(parts(),[])
    }
})

test("Эпический монах понимает чужую речь и может повторить провал за одно ци",()=>{
    const c=trained(16,rule("ki",{uses:6,points:6}),rule("monk-movement"))
    c.roll(.9)
    const retry=()=>c.event(c,"saveFailed",{mode:{},ability:"dex",roll:1,bonus:0,dc:15})
    assert.ok(retry())
    assert.equal(c.actor.pools["origin:ki"],5)
    c.actor.pools["origin:ki"]=0
    assert.ok(!retry())
    assert.ok(c.actor.srd.features["tongue-of-the-sun-and-moon"])
})

import {understands} from "../../scripts/srd/monster-support.mjs"
test("Язык Солнца и Луны работает с чужой речью, у существа должен быть хотя бы один язык",()=>{
    const {actor,target}=trained(17,rule("monk-movement"))
    actor.srd.languages=["common"]
    target.srd.languages=["giant"]
    assert.ok(understands(actor,target) && understands(target,actor))
    target.srd.languages=[]
    target.srd.otherLanguages=false
    assert.ok(!understands(actor,target) && !understands(target,actor))
})
