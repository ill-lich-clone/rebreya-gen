import test from "node:test"
import assert from "node:assert/strict"
import { verticalScene } from "./vertical-scene.mjs"
import { fighter } from "./duel.mjs"
import { attach } from "../../scripts/srd/core.mjs"
import { resolveSrdAction, srdActionScore } from "../../scripts/srd/effects.mjs"

const at=x=>({x,y:2,elevation:0,levelId:"base"})

for (const key of ["darkness","fog-cloud"]) {
    test(key+" does not block the only contact for an unaided caster but remains legal",()=>{
        const ctx=verticalScene([key,"fire-bolt"],{x:8})
        assert.equal(srdActionScore(ctx),0)
        assert.equal(ctx.sim.chooseAction(ctx.state,ctx.actor).srd.key,"fire-bolt")
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.state.world.canSee(ctx.actor,ctx.target),false)
    })
    test(key+" preserves an advantage from blindsight and avoids harming a blind party",()=>{
        const c=verticalScene([key],{x:4})
        c.actor.senses.blindsight=30
        assert.ok(srdActionScore(c)>0)
        c.target.senses.blindsight=30
        assert.equal(srdActionScore(c),0)
        c.actor.senses.blindsight=0
        c.target.senses.blindsight=0
        c.actor.srd.features["devils-sight"]=true
        assert.equal(srdActionScore(c)>0,key==="darkness")
    })
    test(key+" can divide a visible group without closing the entire party's sight",()=>{
        const other=fighter("other","enemy",[],{position:{...at(1),y:9},start:true})
        const c=verticalScene([key],{x:9,extra:[other]})
        other.engaged=true
        assert.ok(srdActionScore(c)>0)
        other.position.x=9
        other.position.y=3
        assert.equal(srdActionScore(c),0)
    })
    test(key+" can be dropped for free when the party has lost the only contact inside its own screen",()=>{
        const c=verticalScene(["fire-bolt"],{x:7})
        const {actor,target,state,sim,roller,roundStats}=c
        actor.memory.set(target.id,{id:target.id,position:at(7),size:{...target.size}})
        actor.concentration={id:"smoke"}
        attach({...c,key,concentrationId:"smoke"},actor,{key,zone:{
            kind:key==="fog-cloud"?"fog":key,position:at(7),radius:15}})
        assert.equal(state.world.canSee(actor,target),false)
        sim.runTurn(state,actor,roller,roundStats)
        assert.equal(actor.concentration,null)
        assert.equal(actor.actionUses["Локализация fire-bolt"],1)
        assert.equal(actor.actionUses.Dodge,undefined)
    })
}

test("the caster never drops allied concentration or a damaging field because a hidden opponent vanished",()=>{
    for(const [key,owned] of [["cloudkill",true],["fog-cloud",false],["darkness",false]]) {
        const c=verticalScene(["fire-bolt"],{x:8})
        const {sim,state,actor,target,roller,roundStats}=c
        const source=owned?actor:target
        actor.memory.set(target.id,{position:at(8),size:{...target.size}})
        source.concentration={id:"opaque"}
        attach({...c,actor:source,key,concentrationId:"opaque"},source,{key,zone:{
            kind:key==="darkness"?"darkness":"fog",position:at(8),radius:15}})
        sim.runTurn(state,actor,roller,roundStats)
        assert.equal(source.concentration?.id,"opaque")
    }
})

test("Distant Spell costs are only considered when there is an actual range benefit",()=>{
    const c=verticalScene(["inflict-wounds","distant-spell","font-of-magic"],{x:2})
    const distant=c.actor.actions.find(a=>a.srd?.metamagic==="distant-spell")
    assert.ok(distant)
    assert.ok(srdActionScore(c)>0)
    assert.equal(srdActionScore({...c,action:distant}),0)
    c.target.position.x=3
    assert.ok(srdActionScore({...c,action:distant})>0)
})
