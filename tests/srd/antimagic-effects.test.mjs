import test from "node:test"
import assert from "node:assert/strict"
import {arena,attack,warder} from "./antimagic-fixture.mjs"
import {fighter} from "./duel.mjs"
import {antimagicAt,spaceAllowed} from "../../scripts/scene/space-guards.mjs"
import {has,effect} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {resistsDamage} from "../../scripts/combat/damage-traits.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"

function bonuses({sim,state,hero,roller}){
    return [sim.rollActiveAttackBonus(state,hero,roller).total,sim.rollActiveSaveBonus(state,hero,"dex",roller).total]
}

test("поле и выход меняют фактический бросок, один слот Благословения и концентрация сохраняются",()=>{
    const c=arena(),{state,sim,hero,actor,roller}=c
    const start=hero.spellSlots[1].value
    c.buff("bless")
    const id=hero.concentration.id
    const field=c.field()
    assert.ok(field)
    assert.deepEqual(bonuses(c),[3,3])
    c.move(actor,5)
    assert.equal(spaceAllowed(hero,actor.actions.find(a=>a.srd?.key==="antimagic-field")),false)
    assert.equal(c.strike(hero,actor,5),0,"11 против КД 13")
    assert.deepEqual(bonuses(c),[0,0])
    sim.expireActiveEffects(hero,state,roller)
    assert.equal(hero.activeEffects[0].remainingRounds,9)
    assert.equal(hero.concentration.id,id)
    c.move(actor,2)
    assert.deepEqual(bonuses(c),[3,3])
    assert.equal(hero.spellSlots[1].value,start-1)
})

test("результат 13 попадает сквозь подавленный Щит веры, и ИИ видит то же изменение КД",()=>{
    const cleric=fighter("cleric","party",[],{position:{x:7,y:3}})
    const c=arena({x:3,extra:[cleric]}),{sim,state,hero,actor}=c
    c.buff("shield-of-faith",{acBonus:2},cleric)
    const ac=[getArmorClass(hero)]
    const chance=()=>sim.estimatedAttackChance(state,actor,hero,attack,false)
    const before=chance()
    assert.equal(c.strike(),0)
    const field=c.field()
    ac.push(getArmorClass(hero))
    assert.ok(chance()>before)
    assert.equal(c.strike(),4)
    c.remove(field)
    ac.push(getArmorClass(hero))
    assert.deepEqual(ac,[14,12,14])
    assert.equal(chance(),before)
})

test("подавление не защищает концентрацию от реального урона в поле",()=>{
    const c=arena({x:3})
    c.buff("shield-of-faith",{acBonus:2})
    const field=c.field()
    assert.ok(c.hero.concentration)
    assert.equal(c.strike(),4) // 7+2 vs DC 10
    assert.ok(!c.hero.concentration)
    c.remove(field)
    assert.equal(getArmorClass(c.hero),12)
})

test("концентрация внутри сферы не гасит чары за её пределом, снятие и истечение не воскрешают их",()=>{
    for(const expire of [true,false]){
        const caster=fighter("cleric","party",[],{position:{x:3,y:3}})
        const c=arena({extra:[caster]})
        c.buff("bless",{durationRounds:1},caster)
        const field=c.field()
        assert.ok(antimagicAt(c.state,caster))
        assert.deepEqual(bonuses(c),[3,3])
        c.move(c.hero,4)
        assert.deepEqual(bonuses(c),[0,0])
        if(expire)c.sim.expireActiveEffects(c.hero,c.state,c.roller)
        else c.sim.endConcentration(c.state,caster,{reason:"damage"})
        c.remove(field)
        assert.deepEqual(bonuses(c),[0,0])
        assert.equal(c.hero.activeEffects.length,0)
    }
})

test("препятствие и наложение двух полей учитываются для каждого носителя",()=>{
    const second=warder("B",9)
    const c=arena({x:4,extra:[second]})
    c.buff("shield-of-faith",{acBonus:2})
    const one=c.field(),two=c.field(second)
    c.move(second,5)
    assert.equal(c.state.srdAntimagic.size,2)
    assert.equal(getArmorClass(c.hero),12)
    c.remove(one)
    assert.equal(getArmorClass(c.hero),12)
    c.remove(two)
    assert.equal(getArmorClass(c.hero),14)
    const w=arena({x:4,walls:[{c:[400,0,400,1100],move:1,sight:1,light:1}]})
    w.buff("shield-of-faith",{acBonus:2})
    w.field()
    assert.equal(!!antimagicAt(w.state,w.hero),false)
    assert.equal(getArmorClass(w.hero),14)
})

test("антимагия не снимает немагическое состояние с тем же id и не чинит обычный урон",()=>{
    const c=arena({x:3}),t=c.hero
    t.conditions=[{id:"paralyzed",magical:true},{id:"paralyzed",sourceActionId:"venom"},
        {id:"blinded",magical:true},{id:"frightened",magical:true},{id:"prone"}]
    const field=c.field()
    assert.equal(has(t,"paralyzed"),true)
    assert.equal(has(t,"prone"),true)
    assert.equal(has(t,"blinded"),false)
    assert.equal(has(t,"frightened"),false)
    t.conditions=t.conditions.filter(e=>e.sourceActionId!=="venom")
    assert.equal(has(t,"paralyzed"),false)
    assert.equal(c.sim.saveRollMode(t,"dex",c.state).autoFail,false)
    c.remove(field)
    assert.equal(has(t,"paralyzed"),true)
    assert.equal(has(t,"blinded"),true)
})

test("явный тег убирает сопротивление, бонус атаки и защиту. Физические и исключённые источники остаются",()=>{
    const c=arena({x:3}),t=c.hero
    t.activeEffects.push({kind:"unknown",magical:true,acBonus:3,attackDamageParts:[{formula:"1d6",type:"acid"}],resistances:["fire"]},
        {kind:"training",acBonus:1,resistances:["poison"]},
        {kind:"artifact",magical:true,antimagicImmune:true,acBonus:2})
    const dice=()=>c.sim.collectActiveDamageParts(t,attack,attack.attacks[0],c.actor)
    assert.equal(getArmorClass(t),18)
    assert.ok(resistsDamage(t,"fire"))
    assert.equal(dice().length,1)
    const field=c.field()
    assert.equal(getArmorClass(t),15)
    assert.ok(!resistsDamage(t,"fire")&&resistsDamage(t,"poison"))
    assert.equal(dice().length,0)
    c.remove(field)
    assert.equal(getArmorClass(t),18)
    assert.equal(dice().length,1)
})

test("Ускорение не даёт скорости, КД и преимущества в поле, выход не вызывает вялости",()=>{
    const c=arena({x:3}),t=c.hero
    const read=()=>[c.sim.availableMovement(t),getArmorClass(t),!!c.sim.saveRollMode(t,"dex",c.state).advantage]
    const normal=read()
    c.buff("haste",{hastedWeaponAttack:true,acBonus:2,dexSaveAdvantage:true,skipTurnOnEnd:true})
    const boosted=read()
    assert.deepEqual(boosted,[normal[0]*2,normal[1]+2,true])
    const field=c.field()
    assert.deepEqual(read(),normal)
    c.remove(field)
    assert.deepEqual(read(),boosted)
    assert.deepEqual(t.activeEffects.map(e=>e.kind),["haste"])
})

test("магические пассивные и периодические дары учитывают положение источника и получателя",()=>{
    const friend=fighter("friend","party",[],{position:{x:5,y:3}})
    friend.passiveEffects.push({kind:"aura-of-protection",saveBonusFormula:"2",magical:true,auraRadius:30})
    friend.activeEffects.push({kind:"example",magical:true,endOfTurnTempHpFormula:"5",auraRadius:30})
    const c=arena({x:6,extra:[friend]})
    assert.equal(bonuses(c)[1],2)
    c.field()
    c.move(c.actor,3)
    assert.equal(bonuses(c)[1],0)
    c.sim.grantEndOfTurnEffects(c.state,c.hero,c.roller)
    assert.equal(c.hero.tempHP,0)
    c.move(friend,9)
    c.move(c.hero,4)
    assert.equal(bonuses(c)[1],0)
    c.move(c.actor,1)
    assert.equal(bonuses(c)[1],2)
    c.sim.grantEndOfTurnEffects(c.state,c.hero,c.roller)
    assert.equal(c.hero.tempHP,5)
})

test("свойства Доспехов мага и длительных чар подавлены, отсчёт времени продолжается",()=>{
    const c=arena({x:3})
    const armor=c.spell("mage-armor")
    const ward=c.spell("heroism",{remaining:3})
    assert.equal(getArmorClass(c.hero),15)
    const field=c.field()
    assert.equal(getArmorClass(c.hero),12)
    assert.equal(!!effect(c.hero,"heroism"),false)
    c.state.srdTurn++
    srdEvent({...c,actor:c.hero},"start")
    assert.equal(c.hero.tempHP,0)
    assert.equal(ward.remaining,2)
    c.remove(field)
    assert.equal(effect(c.hero,"mage-armor"),armor)
    assert.equal(getArmorClass(c.hero),15)
    assert.equal(effect(c.hero,"heroism"),ward)
})
