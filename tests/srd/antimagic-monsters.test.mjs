import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {power} from "./monster-powers-fixture.mjs"
import {has,detach} from "../../scripts/srd/core.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {spaceCanTarget} from "../../scripts/scene/space-guards.mjs"

function setup(kind,key,x) {
    const mage=fighter("abjurer","enemy",["antimagic-field"],{engaged:true,position:{x,y:3,elevation:0,levelId:"base"}})
    const c=power(kind,key,{x:4,extra:[mage]})
    const action=mage.actions.find(a=>a.srd?.key==="antimagic-field")
    assert.ok(resolveSrdAction({...c,actor:mage,action}))
    const done=()=>detach(c,[...c.state.srdAntimagic][0])
    return {...c,done}
}

test("магические умения спрайта и зелёной карги в сфере недоступны, обычное дыхание мефита работает",()=>{
    for (const [kind,key] of [["sprite","sprite-invisibility"],["green-hag","invisible-passage"]]){
        const c=setup(kind,key,2)
        assert.equal(c.action.srd.magical,true)
        assert.equal(c.available(),false)
        assert.equal(c.use(),false)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(!has(c.actor,"invisible"))
        c.done()
        assert.ok(c.use() && has(c.actor,"invisible"))
    }
    const dust=setup("dust-mephit","blinding-breath",3)
    assert.ok(dust.available() && dust.use(.01))
    assert.ok(has(dust.target,"blinded"))
    assert.ok(has(dust.state.combatants.find(t=>t.id==="abjurer"),"blinded"))
})

test("магическое умение чудовища не достаёт цель в поле, немагическое действует при той же геометрии",()=>{
    const c=setup("sprite","sprite-invisibility",5)
    const gaze={type:"srd",srd:{key:"frightening-gaze",magical:true},tags:["monster"]}
    const reaches=action=>spaceCanTarget(c.actor,c.target,action)
    assert.equal(reaches(gaze),false)
    assert.equal(reaches({...gaze,srd:{key:"blinding-gaze"}}),true)
    c.done()
    assert.equal(reaches(gaze),true)
})
