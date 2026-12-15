import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {attach,detach,effect,has,sizeRank,srdAllowed} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {adjustDamageForTraits} from "../../scripts/combat/damage-traits.mjs"
import {resize} from "../../scripts/srd/size-change.mjs"

function giant(mode,level=5){
    const key=mode?"stone-form":"demon-form"
    const c=battle(rule(key,{uses:1,mode}))
    c.actor.level=level
    c.actor.actions=[c.action]
    c.prepare()
    c.actor.srd.sizeRank=2
    c.actor.position={x:5,y:4}
    c.target.position={x:8,y:4}
    c.target.saveBonuses={str:-20,wis:-20,con:-20}
    c.roll(.5)
    c.use=v=>c.resolve(key,v)
    c.form=()=>effect(c.actor,"origin-"+key)
    c.again=()=>{
        c.event(c,"end")
        c.state.srdTurn++
        c.next()
    }
    return c
}
test("Демоническая форма: увеличение размера, пар, бонус огня один раз за ход и рык лишь один раз",()=>{
    const c=giant()
    assert.ok(c.use("enter"))
    assert.equal(sizeRank(c.actor),3)
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.target.currentHP,120-9-3)
    c.hit(3)
    assert.equal(c.target.currentHP,105)
    c.again()
    assert.ok(!c.use("steam"))
    c.hit(3)
    assert.equal(c.target.currentHP,99)
    assert.ok(c.use("roar"))
    assert.ok(has(c.target,"frightened"))
    c.again()
    assert.ok(!c.use("roar"))
    assert.ok(c.use("leave"))
    assert.equal(sizeRank(c.actor),2)
    assert.equal(c.actor.pools["origin:demon-form"],0)
})
test("Пар повторяется только после обнуления хитов, кровь лечит за гуманоида один раз",()=>{
    const c=giant(null,3)
    c.actor.currentHP=60
    assert.ok(c.use("enter"))
    assert.equal(c.get("demon-form","roar"),undefined)
    c.again()
    const extra=c.enemy("extra",{position:{x:9,y:4}})
    c.target.srd.kind="humanoid"
    c.hit(160)
    assert.ok(c.target.dead)
    assert.equal(c.actor.currentHP,61)
    assert.ok(c.use("steam"))
    assert.ok(extra.currentHP<120)
    c.again()
    assert.ok(!c.use("steam"))
})
test("Голем: увеличение на одну или две категории, сопротивление огню и урон ауры в начале хода соседа",()=>{
    for(const [l,rank] of [[3,3],[13,4]]){
        const c=giant("lava",l)
        c.target.position.x=9
        assert.ok(c.use("enter"))
        assert.equal(sizeRank(c.actor),rank)
        assert.equal(adjustDamageForTraits(11,"fire",c.actor),5)
        c.target.position.x=5+c.actor.size.width
        c.turn(c.target)
        assert.equal(c.target.currentHP,115)
        detach(c,c.form())
        c.turn(c.target)
        assert.equal(c.target.currentHP,115)
        assert.equal(sizeRank(c.actor),2)
        assert.equal(adjustDamageForTraits(11,"fire",c.actor),11)
    }
})
test("Местность мастера не выдаёт автоматический бонус, а лесные корни не повторяются",()=>{
    assert.equal(giant("gm").get("stone-form"),undefined)
    const c=giant("forest")
    assert.ok(c.use("enter"))
    assert.equal(adjustDamageForTraits(14,"poison",c.actor),0)
    assert.ok(c.use("roots"))
    assert.ok(has(c.target,"restrained"))
    c.again()
    assert.ok(!c.use("roots"))
    assert.ok(has(c.target,"restrained"))
    c.event(c,"end")
    assert.ok(!has(c.target,"restrained"))
})
test("Пустынный голем ослепляет в пределах 10 футов, даже при промахе, один раз за ход",()=>{
    const c=giant("desert")
    assert.ok(c.use("enter"))
    c.target.AC=40
    c.attempt()
    assert.ok(has(c.target,"blinded"))
    const extra=c.enemy("extra",{position:{x:7,y:5},saveBonuses:{con:-10}})
    c.attempt(extra)
    assert.ok(!has(extra,"blinded"))
})
test("Каменный щит не складывается с надетым щитом, а сопротивление относится лишь к немагическим ударам",()=>{
    const c=giant("mountain")
    assert.ok(c.use("enter"))
    assert.equal(adjustDamageForTraits(13,"physical",c.actor,false),13)
    assert.equal(adjustDamageForTraits(13,"piercing",c.actor,false),6)
    assert.equal(adjustDamageForTraits(13,"piercing",c.actor,true),13)
    c.again()
    c.actor.srd.carriesShield=true
    assert.ok(!c.use("shield"))
    c.actor.srd.carriesShield=false
    assert.ok(c.use("shield"))
    assert.equal(getArmorClass(c.actor),15)
    assert.ok(!srdAllowed(c.actor,strike({tags:["weapon","twoHanded"]})))
    detach(c,c.form())
    assert.equal(getArmorClass(c.actor),13)
})
test("Болотная гидра действует из своей точки, один раз за ход и только до конца формы",()=>{
    const c=giant("swamp")
    assert.ok(c.use("enter"))
    const origin=c.form().hydra
    assert.ok(origin)
    assert.ok(c.sim.distance(c.state,origin,c.actor)<=30)
    c.again()
    c.target.AC=6
    c.target.position={...origin.position,x:origin.position.x+1}
    assert.ok(c.use("bite"))
    assert.equal(c.target.currentHP,109)
    assert.ok(!c.use("acid-attack"))
    c.again()
    c.target.position.x+=3
    assert.ok(!c.use("bite"))
    assert.ok(c.use("acid-attack"))
    assert.equal(c.target.currentHP,102)
    c.again()
    detach(c,c.form())
    assert.ok(!c.use("acid"))
})
test("Магическое увеличение и расовая форма могут завершаться в разном порядке",()=>{
    for(const spellFirst of [false,true])for(const spellEnds of [true,false]){
        const c=giant("ice")
        c.target.position.x=14
        const magic=()=>{
            const e=attach(c,c.actor,{key:"enlarge-reduce",remaining:10})
            resize(c,e)
            return e
        }
        const spell=spellFirst?magic():null
        assert.ok(c.use("enter"))
        assert.equal(adjustDamageForTraits(13,"cold",c.actor),6)
        const mode=c.form(),other=spell||magic()
        assert.equal(sizeRank(c.actor),4)
        detach(c,spellEnds?other:mode)
        assert.equal(sizeRank(c.actor),3)
        detach(c,spellEnds?mode:other)
        assert.equal(sizeRank(c.actor),2)
        assert.equal(c.actor.size.width,1)
    }
})

import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
test("Арктическая дымка замедляет соседей на настоящем маршруте, оставляя голема свободным",()=>{
    const c=giant("ice")
    c.actor.position={x:4,y:2}
    c.target.position={x:7,y:2}
    c.target.start=true
    c.state.roller=c.roller
    const grid={type:1,size:100,distance:5,units:"ft",diagonals:0}
    startEncounter(c.sim,c.state,captureScene({id:"Tundra",width:1300,height:700,grid,
        environment:{globalLight:{enabled:true,bright:true}}}))
    const w=c.state.world
    assert.ok(c.use("enter"))
    assert.ok(w.lightlyObscured(c.actor,c.target))
    assert.ok(!w.lightlyObscured(c.target,c.actor))
    c.target.strength=c.actor.strength=1
    const cost=(a,t)=>w.path(a,t,5,c.state.combatants)[0]?.cost
    assert.equal(cost(c.target,c.actor),10)
    assert.equal(cost(c.actor,c.target),5)
    detach(c,c.form())
    assert.equal(cost(c.target,c.actor),5)
})
