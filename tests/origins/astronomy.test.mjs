import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {check} from "../../scripts/srd/checks.mjs"

test("Знак звёзд помогает только при активной фазе и на неудаче, без реакции",()=>{
    for(const activated of [false,true]){
        const c=battle(rule("astronomy"),...activated?[rule("star-sign",{uses:3})]:[])
        c.roll(.5)
        const a=c.actor,t=c.ally("visitor")
        a.reactionAvailable=false
        rememberDefenders(c.state,a)
        const fail=(actor,dc)=>c.event({...c,actor},"saveFailed",{ability:"cha",mode:{},roll:9,bonus:0,dc})
        const uses=()=>a.pools["origin:star-sign"]
        assert.ok(!fail(c.target,10))
        assert.ok(!fail(t,14))
        const score=check(c,t,"wis",1)
        if(activated)assert.equal(uses(),3)
        assert.equal(!!fail(t,12),activated)
        assert.equal(!!fail(a,10),activated)
        assert.equal(check(c,t,"wis",score+2),score+(activated?3:0))
        assert.equal(a.reactionAvailable,false)
        if(activated)assert.equal(uses(),0)
        assert.ok(!fail(a,10))
        assert.equal(check(c,t,"wis",score+1),score)
    }
})
test("Два помощника не тратят два Знака на один спасбросок, когда первого к4 не хватило",()=>{
    const c=battle(rule("star-sign",{uses:3})),a=c.actor,b=add(c.ally("helper"),rule("star-sign",{uses:3}))
    c.roll(.1)
    for(const h of [a,b])rememberDefenders(c.state,h)
    assert.ok(!c.event(c,"saveFailed",{ability:"dex",mode:{},roll:8,bonus:1,dc:13}))
    assert.equal(a.pools["origin:star-sign"]+b.pools["origin:star-sign"],5)
})
