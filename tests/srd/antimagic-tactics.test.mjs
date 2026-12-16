import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {arena,attack} from "./antimagic-fixture.mjs"
import {fighter} from "./duel.mjs"
import {imported} from "../../tools/combat-origin-context.mjs"
import {readPacks,packDirectory} from "../heroes/srd-fixture.mjs"
import {existsSync} from "node:fs"
import {resistsDamage} from "../../scripts/combat/damage-traits.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {readOpponent} from "../../scripts/combat/master-tactics.mjs"
import {spaceAllowed} from "../../scripts/scene/space-guards.mjs"

test("шанс попадания учитывает к4 Благословения до и после поля без расхода случайных чисел",()=>{
    const c=arena({x:3})
    const chance=()=>c.sim.estimatedAttackChance(c.state,c.hero,c.actor,attack,false)
    const plain=chance()
    c.buff("bless")
    assert.equal(chance(),plain+.125)
    const field=c.field()
    assert.equal(chance(),plain)
    c.remove(field)
    assert.equal(chance(),plain+.125)
})

test("ИИ не выбирает защищённую полем цель баффа и не платит ячейку в абстрактном бою",()=>{
    for(const scene of [true,false]){
        const c=arena(),{sim,hero,state,roller,roundStats}=c
        if(!scene)state.world=null
        c.field()
        const action=new CombatActionModel({type:"effect",name:"Gift",id:"gift",targetMode:"allies",actionSlot:"action",
            spellLevel:1,tags:["spell"],range:60,effect:{kind:"custom",targetTeam:"allies",acBonus:2}})
        c.move(hero,3)
        assert.equal(sim.resolveTurnAction(state,hero,action,roller,roundStats),false)
        assert.equal(hero.spellSlots[1].value,2)
        c.move(hero,6)
        const ally=fighter("other","party",[],{position:{x:4,y:3}})
        c.state.combatants.push(ally)
        assert.deepEqual(sim.effectRecipients(state,hero,action,[hero,ally],[]).map(t=>t.id),[hero.id])
    }
})

test("истёкшая в поле Метка не переносится, живая сохраняет владельца при очередном отсчёте",()=>{
    const c=arena({x:3}),a=c.hero,t=c.actor
    a.activeEffects.push({kind:"hunters-mark",magical:true,applyToCaster:true,targetId:t.id,
        tags:["expertMark"],remainingRounds:2,durationRounds:2,weaponDamageParts:[{formula:"1d6",type:"piercing"}]})
    a.expertMark={id:"m",mark:{targetId:t.id,range:90}}
    const field=c.field()
    const damage=()=>c.sim.collectActiveDamageParts(a,attack,attack.attacks[0],t)
    assert.equal(damage().length,0)
    c.sim.expireActiveEffects(a,c.state,c.roller)
    assert.equal(a.expertMark?.id,"m")
    c.remove(field)
    assert.equal(damage().length,1)
    c.sim.expireActiveEffects(a,c.state,c.roller)
    assert.ok(!a.expertMark)
})

test("готовое зелье сопротивления временно теряет действие, расход бутылки не повторяется",{skip:!existsSync(packDirectory)},async()=>{
    const item=(await readPacks(["items"])).items.find(i=>i.system.identifier==="potion-of-fire-resistance")
    const dose=structuredClone(item)
    dose.id=dose._id
    dose._stats={compendiumSource:"Compendium.dnd5e.items.Item."+dose.id}
    Object.assign(dose.system,{quantity:2,identified:true,equipped:false})
    const hero=imported({id:"user",name:"hero",type:"character",items:[dose],system:{attributes:{
        hp:{max:50,value:50},movement:{walk:30,units:"ft"}}}})
    const c=arena({hero,x:3}),{sim,state,roller,roundStats}=c
    const action=hero.actions.find(a=>a.sourceId===dose.id)
    hero.actionSlotsRemaining=1
    const qty=()=>hero.pools["quantity:"+dose.id] ?? action.costs[0].remaining
    assert.equal(qty(),2)
    assert.ok(sim.resolveTurnAction(state,hero,action,roller,roundStats))
    assert.ok(resistsDamage(hero,"fire"))
    assert.equal(qty(),1)
    const field=c.field()
    assert.equal(resistsDamage(hero,"fire"),false)
    assert.equal(spaceAllowed(hero,action),false)
    c.remove(field)
    assert.ok(resistsDamage(hero,"fire"))
    assert.equal(qty(),1)
})

test("артефакт и эффект явно указанного божества сохраняют защиту без исключения для обычного жреца",()=>{
    const c=arena({x:3})
    c.buff("head",{tags:["artifact"],acBonus:1,concentration:false})
    c.buff("deity",{tags:["deity"],acBonus:2,concentration:false})
    c.buff("cleric",{tags:["divine"],acBonus:3,concentration:false})
    assert.equal(getArmorClass(c.hero),18)
    c.field()
    assert.equal(getArmorClass(c.hero),15)
})

const bolt=magic=>new CombatActionModel({id:"bolt",name:"Bolt",type:"save",damageFormula:"80",damageType:"fire",
    saveAbility:"dex",saveDC:22,range:90,actionSlot:"action",tags:magic ? ["spell"] : []})

test("оценка следующего хода не возвращает подавленное заклинание, когда уже потрачено бонусное действие",()=>{
    const c=arena({x:3})
    c.hero.actions=[attack,bolt(true)]
    const read=()=>readOpponent(c,c.hero).source
    assert.equal(read(),"Bolt")
    const field=c.field()
    assert.equal(read(),"Strike")
    c.hero.bonusSpent=true
    assert.equal(read(),"Strike")
    c.remove(field)
    assert.equal(read(),"Bolt")
    assert.equal(c.hero.bonusSpent,true)
})

test("при сравнении клеток ИИ может укрыться в поле от заклинания, но не от немагического урона",()=>{
    const enemy=fighter("mage2","enemy",[],{position:{x:12,y:3}})
    const c=arena({x:5,extra:[enemy]})
    c.state.world=null
    enemy.actions=[bolt(true)]
    const choose=()=>c.sim.chooseMovementPosition(c.state,c.hero,enemy,45,1,attack).x
    const normal=choose()
    assert.ok(normal>4)
    const field=c.field()
    assert.equal(choose(),4)
    enemy.actions=[bolt(false)]
    assert.equal(choose(),normal)
    c.remove(field)
    assert.equal(choose(),normal)
    assert.equal(c.hero.position.x,5)
})
