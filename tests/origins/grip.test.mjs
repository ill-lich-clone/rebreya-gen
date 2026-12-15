import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {has,srdAllowed,detach} from "../../scripts/srd/core.mjs"
import {srdTargets} from "../../scripts/srd/effects.mjs"
import {originTargets} from "../../scripts/origins/actions.mjs"
import {checkAdvantage} from "../../scripts/origins/rolls.mjs"
import {shoveMargin} from "../../scripts/srd/checks.mjs"

const fists=()=>[rule("natural-attack",{die:4,type:"bludgeoning",brawl:true}),rule("brawler")]
const two=strike({tags:["mwak","melee","weaponAttack","twoHanded"]})
function wrestler(...rules){
    const c=battle(...rules)
    c.actor.srd.sizeRank=2
    c.actor.srd.grappleBonus=6
    c.target.srd.escapeBonus=3
    c.roll(.5)
    c.actor.srd.origins.source="rebreya"
    c.allowed=k=>originTargets({...c,action:c.get(k)}).includes(c.target)
    return c
}

test("Драчун растит кость на 12 и 17 уровнях и получает ещё одну ступень при свободной второй руке",()=>{
    for(const [level,shield,die] of [[1,false,6],[11,true,4],[12,false,8],[16,true,6],[17,false,10],[20,true,8]]){
        const c=wrestler(...fists())
        c.actor.actions=[c.action]
        c.actor.level=level
        c.actor.srd.carriesShield=shield
        c.prepare()
        assert.ok(c.get("natural-attack").damageFormula.startsWith("1d"+die),level+" / "+shield)
    }
})
test("Драчуну нужен контакт и попадание кулаком, Однорукому борцу достаточно атаки по той же цели",()=>{
    for(const [key,unarmed,hit,ok] of [["brawler",false,true,false],["brawler",true,false,false],["brawler",true,true,true],["grapple-bonus",false,false,true]]){
        const c=wrestler(...(key==="brawler"?fists():[rule(key)]))
        assert.ok(c.get(key))
        assert.ok(!c.allowed(key))
        c.target.AC=hit?1:30
        c.attempt(c.target,unarmed?c.get("natural-attack"):c.action)
        assert.equal(c.allowed(key),ok)
        if(!ok)continue
        const other=c.enemy("other",{position:{x:1,y:2}})
        assert.ok(!originTargets({...c,action:c.get(key)}).includes(other))
        c.resolve(key)
        assert.ok(c.actor.bonusSpent)
        assert.ok(has(c.target,"grappled"))
        assert.equal(c.actor.srdHold.target,c.target)
        c.next()
        assert.ok(!c.allowed(key))
        assert.equal(srdAllowed(c.actor,two),key==="grapple-bonus")
    }
})
test("Однорукий борец несёт штраф двуручным атакам при захвате и не получает вымышленного преимущества",()=>{
    const c=wrestler(rule("grapple-bonus"))
    assert.ok(!checkAdvantage(c.actor,"str",{skill:"ath",activity:"grapple"}))
    c.attempt()
    c.resolve("grapple-bonus")
    c.target.AC=19
    const hp=c.target.currentHP
    c.attempt(c.target,two)
    assert.equal(c.target.currentHP,hp)
    c.attempt()
    assert.equal(c.target.currentHP,hp-7)
})
test("Борец с титанами и Rules of Nature расширяют именно предел размера и для захвата, и для толчка",()=>{
    for(const [ruleKey,size,ok] of [["",4,false],["grapple-size",4,true],["grapple-size",5,false],["titan",5,true]]){
        const c=wrestler(rule("shove"),rule(ruleKey,{steps:2}))
        c.target.srd.sizeRank=size
        assert.equal(srdTargets({...c,action:strike({srd:{key:"grappler"}})}).includes(c.target),ok)
        assert.equal(c.allowed("shove"),ok)
    }
})
test("Борец в Ребрее прижимает врага, сам теряет только скорость до начала следующего хода",()=>{
    const c=wrestler(rule("grappler"))
    assert.ok(c.get("grappler"))
    c.resolve("grappler")
    assert.ok(has(c.target,"grappled"))
    c.next()
    c.resolve("grappler")
    assert.ok(has(c.target,"restrained"))
    assert.ok(!has(c.actor,"restrained"))
    assert.equal(c.sim.fullMovement(c.actor),0)
    c.event(c,"end")
    c.next()
    assert.ok(c.sim.fullMovement(c.actor)>0)
    assert.ok(has(c.target,"restrained"))
    c.event(c,"end")
    assert.ok(!has(c.target,"restrained"))
})
test("Удушающая хватка наносит урон на старте и в момент освобождения, однократно",()=>{
    const c=wrestler(rule("grapple-bonus"),rule("choke"))
    c.actor.abilityMods.str=3
    c.attempt()
    c.resolve("grapple-bonus")
    const hp=c.target.currentHP
    c.next()
    assert.equal(c.target.currentHP,hp-9)
    const hold=c.actor.srdHold
    detach(c,hold)
    detach(c,hold)
    assert.equal(c.target.currentHP,hp-18)
    c.next()
    assert.equal(c.target.currentHP,hp-18)
})

test("Удушающая хватка может обернуть узкий проигрыш в успех за истощение, без траты при безнадёжной проверке",()=>{
    for(const [defense,converted] of [[10,true],[16,false],[4,false]]){
        const c=wrestler(rule("choke"))
        c.target.srd.escapeBonus=defense
        assert.equal(shoveMargin(c,c.actor,c.target),6-defense+(converted?10:0))
        assert.equal(has(c.actor,"exhaustion"),converted)
        if(converted)assert.equal(c.actor.conditions.find(x=>x.id==="exhaustion").sourceActionId,"choke")
    }
})

import {grapple} from "../../scripts/srd/equipment.mjs"
function arena(strength=18,rank=1){
    const c=wrestler(rule("gladiator"),rule("brawler"))
    const {actor:a,target:t}=c
    a.srd.strength=strength
    a.abilityMods.str=Math.floor((strength-10)/2)
    t.srd.sizeRank=rank
    const other=c.enemy("second")
    other.position={...t.position}
    other.AC=11
    c.opponent=other
    grapple(c,t)
    assert.equal(a.srdHold?.target,t)
    c.receives=(bonus=20)=>c.sim.resolveAttackDamage(c.state,other,a,strike({attackBonus:bonus,damageFormula:"10"}),c.roller,c.roundStats)
    return c
}
test("Гладиатор использует реальный размер захваченного противника, при промахе урон получает только он",()=>{
    for(const [rank,str,loss] of [[0,18,0],[1,18,8],[2,18,0],[2,20,10],[3,20,0]]){
        const c=arena(str,rank),{target,opponent}=c
        assert.equal(!!c.resolve("gladiator"),loss>0,rank+" "+str)
        assert.equal(target.currentHP,120-loss)
        assert.equal(opponent.currentHP,120-loss)
    }
    const miss=arena()
    miss.roll(.01)
    assert.ok(miss.resolve("gladiator"))
    assert.equal(miss.target.currentHP,115)
    assert.equal(miss.opponent.currentHP,120)
})
test("Живой щит срабатывает только после попадания. Повторный захват переносит цель либо делит урон до сопротивлений",()=>{
    for(const success of [true,false]){
        const c=arena()
        if(!success){
            c.target.srd.escapeBonus=18
            c.target.resistances=["bludgeoning"]
        }
        assert.equal(c.receives(-10),false)
        assert.ok(c.actor.reactionAvailable)
        assert.ok(c.receives())
        assert.ok(!c.actor.reactionAvailable)
        assert.equal(c.target.currentHP,success?110:118)
        assert.equal(c.actor.currentHP,success?120:115)
        assert.ok(c.receives())
        assert.equal(c.actor.currentHP,success?110:105)
    }
})
