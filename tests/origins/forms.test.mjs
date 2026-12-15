import test from "node:test"
import assert from "node:assert/strict"


import {battle} from "./battle.mjs"
import {add,rule,strike} from "./fixture.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {effect,has,detach} from "../../scripts/srd/core.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {srdActionScore} from "../../scripts/srd/effects.mjs"

const shift=(mode,modern=true)=>rule("shifting",{mode,modern,uses:modern?"pb":1})
const reveal=(mode,extra={})=>rule("revelation",{mode,uses:1,amount:"pb",slot:"bonus",...extra})
function expire(c,turns=10){
    for(let n=0;n<turns;n++){
        c.event(c,"end")
        c.next()
    }
}
test("shifter temporary HP follows book, does not stack, and +1 AC expires after 10 turns",()=>{
    for(const modern of [true,false]){
        const c=battle(shift("bear",modern))
        const base=getArmorClass(c.actor)
        c.roll(0)
        assert.ok(c.resolve("shifting"))
        assert.equal(c.actor.tempHP,modern?7:8)
        assert.equal(getArmorClass(c.actor),base+1)
        c.next()
        assert.equal(c.resolve("shifting"),false)
        expire(c,9)
        assert.equal(getArmorClass(c.actor),base)
        assert.equal(c.actor.tempHP,modern?7:8)
    }
})
test("swift and wild forms affect movement, Wisdom checks and incoming advantage then restore them",()=>{
    const c=battle(shift("swift"))
    const old=c.actor.speed
    c.resolve("shifting")
    assert.equal(c.actor.speed,old+10)
    expire(c)
    assert.equal(c.actor.speed,old)
    const h=battle(shift("wild"))
    h.resolve("shifting")
    assert.ok(checkMode(h,h.actor,"wis").advantage)
    const attempts=[]
    const d20=h.roller.d20Result.bind(h.roller)
    h.roller.d20Result=m=>{attempts.push(m.advantage);return d20(m)}
    h.target.advantage=true
    const attack=()=>h.sim.resolveAttackDamage(h.state,h.target,h.actor,h.action,h.roller,h.roundStats)
    attack()
    h.target.position.x=9
    attack()
    assert.deepEqual(attempts,[false,true])
})
test("a shifted longtooth can bite on subsequent bonus actions and only the modern variant attacks on transformation",()=>{
    for(const modern of [true,false]){
        const c=battle(shift("fang",modern))
        const hp=c.target.currentHP
        c.roll(.81)
        assert.ok(c.resolve("shifting"))
        assert.equal(c.target.currentHP<hp,modern)
        c.next()
        assert.ok(c.resolve("shifting","bite"))
        assert.equal(c.actor.pools["origin:shifting"],modern?2:0)
        expire(c,9)
        assert.equal(c.resolve("shifting","bite"),false)
    }
})
test("Rebreya Kirisan may awaken on initiative, without spending its bonus, while the official options keep their costs",()=>{
    const c=battle(reveal("wings",{reb:true,initiative:true,flight:10,amount:"level"}))
    c.sim.rollInitiative(c.state,c.roller)
    assert.equal(c.actor.pools["origin:revelation"],0)
    assert.ok(!c.actor.bonusSpent)
    assert.equal(c.actor.movement.fly,10)
    const hp=c.target.currentHP
    c.hit(8)
    c.hit(8)
    assert.equal(hp-c.target.currentHP,21)
    c.next()
    c.hit(8)
    assert.equal(hp-c.target.currentHP,34)
    expire(c,9)
    assert.ok(!c.actor.movement.fly)
    for(const [amount,slot,expect] of [["level","action",5],["pb","bonus",3]]){
        const b=battle(reveal("wings",{amount,slot}))
        b.sim.rollInitiative(b.state,b.roller)
        assert.equal(b.actor.pools["origin:revelation"],1)
        assert.ok(b.resolve("revelation"))
        assert.equal(b.actor.bonusSpent,slot==="bonus")
        assert.equal(b.actor.movement.fly,30)
        b.hit(8)
        assert.equal(b.target.currentHP,b.target.maxHP-8-expect)
    }
})
test("radiance creates a real following light and ends; classic scourge includes self and ally, modern excludes self",()=>{
    for(const classic of [true,false]){
        const c=battle(reveal("radiance",classic?{amount:"level",slot:"action"}:{}))
        const friend=c.ally("friend")
        const foe=c.enemy("outside",{position:{x:5,y:1}})
        assert.ok(c.resolve("revelation"))
        const light=c.state.srdZones.find(e=>e.zone.kind==="light")
        assert.deepEqual([light.zone.radius,light.zone.dimRadius,light.follows],[10,20,true])
        c.event(c,"end")
        assert.equal(c.actor.maxHP-c.actor.currentHP,classic?3:0)
        assert.equal(friend.maxHP-friend.currentHP,3)
        assert.equal(foe.maxHP-foe.currentHP,0)
        detach(c,light)
        assert.ok(!c.state.srdZones?.length)
    }
})
test("shroud frightens visible non-allies and Necrotic resistance applies to the extra damage separately",()=>{
    const c=battle(reveal("shroud"))
    const ally=c.ally("untouched")
    c.roll(0)
    assert.ok(c.resolve("revelation"))
    assert.ok(!has(ally,"frightened") && has(c.target,"frightened"))
    c.target.resistances=["necrotic"]
    const hp=c.target.currentHP
    c.hit(6)
    assert.equal(hp-c.target.currentHP,7)
})
test("Gem Flight and Chromatic Warding apply and expire on an already prepared creature",()=>{
    const c=battle(rule("gem-flight",{uses:1}),rule("chromatic-ward",{uses:1,damage:"fire"}))
    c.target.actions=[strike({damageType:"fire"})]
    assert.ok(c.resolve("gem-flight"))
    assert.equal(c.actor.movement.fly,c.actor.speed)
    assert.ok(c.actor.srd.hover)
    assert.ok(srdActionScore({...c,action:c.get("chromatic-ward")})>0)
    assert.ok(c.resolve("chromatic-ward"))
    c.hurt(8,c.target.actions[0])
    assert.equal(c.actor.currentHP,c.actor.maxHP)
    expire(c)
    assert.ok(!c.actor.movement.fly && !c.actor.srd.hover)
    c.hurt(8,c.target.actions[0])
    assert.equal(c.actor.currentHP,c.actor.maxHP-8)
})
