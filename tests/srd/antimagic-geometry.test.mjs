import test from "node:test"
import assert from "node:assert/strict"
import {arena} from "./antimagic-fixture.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {inAntimagic} from "../../scripts/scene/space-guards.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"

test("повторные проверки защиты и заклинаний переиспользуют геометрию до смены координат, высоты, фазы или стены",()=>{
    const c=arena({x:3}),{state,sim,hero,roller}=c
    c.buff("bless",{acBonus:2})
    const field=c.field()
    const line=state.world.lineOfEffect
    let rays=0
    state.world.lineOfEffect=(...args)=>{rays++;return line(...args)}
    const check=()=>[getArmorClass(hero),sim.rollActiveAttackBonus(state,hero,roller).total,
        sim.rollActiveSaveBonus(state,hero,"dex",roller).total]
    for(let k=0;k<50;k++)assert.deepEqual(check(),[12,0,0])
    assert.ok(rays<=1,"повторные лучи через те же стены: "+rays)
    hero.position.x=5
    assert.deepEqual(check(),[14,3,3])
    c.actor.position.x=4
    assert.deepEqual(check(),[12,0,0])
    hero.position.elevation=30
    assert.deepEqual(check(),[14,3,3])
    hero.position.elevation=0
    assert.deepEqual(check(),[12,0,0])
    hero.etherealPlane=true
    assert.deepEqual(check(),[14,3,3])
    hero.etherealPlane=false
    assert.deepEqual(check(),[12,0,0])
    field.zone.absent=true
    assert.deepEqual(check(),[14,3,3])
    field.zone.absent=false
    assert.deepEqual(check(),[12,0,0])
    c.remove(field)
    assert.deepEqual(check(),[14,3,3])
})

test("открытие и закрытие двери сразу переключает магию, скорость и спасброски без шага",()=>{
    const walls=[{id:"gate",_id:"gate",c:[400,0,400,1100],door:1,ds:0,move:1,sight:1,light:1}]
    const c=arena({x:4,walls}),{state,sim,hero,roller}=c
    c.buff("bless",{acBonus:2})
    c.spell("longstrider")
    c.field()
    const read=()=>[inAntimagic(hero),hero.speed,getArmorClass(hero),sim.rollActiveSaveBonus(state,hero,"wis",roller).total]
    assert.deepEqual(read(),[false,40,14,3])
    assert.ok(changeDoor(sim,state,hero,"gate",true))
    assert.deepEqual(read(),[true,30,12,0])
    assert.ok(changeDoor(sim,state,hero,"gate",false))
    assert.deepEqual(read(),[false,40,14,3])
    assert.equal(walls[0].ds,0)
})

test("пространственное убежище не запускает рекурсивную проверку видимости при появлении поля",()=>{
    const c=arena({x:3})
    c.buff("bless",{acBonus:2})
    c.field()
    assert.equal(getArmorClass(c.hero),12)
    const pocket=c.spell("rope-trick")
    assert.equal(getArmorClass(c.hero),14)
    c.remove(pocket)
    assert.equal(getArmorClass(c.hero),12)
})
