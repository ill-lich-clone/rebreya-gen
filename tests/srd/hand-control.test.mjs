import test from "node:test"
import assert from "node:assert/strict"
import {hand} from "./arcane-hand-fixture.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {has} from "../../scripts/srd/core.mjs"

const grab=(opts={})=>hand({mode:"grasp",...opts})
const event=(c,phase)=>srdEvent({...c,actor:c.target},phase)
const move=(c,x)=>{c.target.position={...c.target.position,x};c.sim.moved(c.state,c.target,c.roller,c.roundStats,5)}
const caught=c=>!!c.entry()?.grip && has(c.target,"grappled")

test("grasp and forceful hand use +8, with advantage through Medium only and the actual contest options",()=>{
    for(const mode of ["grasp","push"]) for(const rank of [1,2,3,4,5]) for(const enabled of [true,false]) {
        const c=hand({mode})
        c.state.options.useAdvantage=enabled
        c.target.srd.sizeRank=rank
        c.target.srd.escapeBonus=c.target.srd.grappleBonus=7
        const rolls=[]
        c.roller.d20=opts=>{rolls.push(!!opts?.advantage);return 10}
        if(mode==="grasp" && rank===5){
            assert.equal(c.cast(),false)
            assert.equal(c.slot(),1)
            assert.deepEqual(rolls,[])
            continue
        }
        assert.ok(c.cast())
        assert.deepEqual(rolls,[rank<=2 && enabled,false])
        assert.equal(c.target.currentHP,300)
        if(mode==="grasp") {
            assert.ok(caught(c))
            assert.ok(!has(c.target,"restrained") && !has(c.target,"paralyzed"))
        } else assert.equal(c.target.position.x,13)
    }
})

test("tie favors the defender, Acrobatics defends a grasp but cannot resist a push",()=>{
    for(const mode of ["grasp","push"]) for(const str of [1,8]){
        const c=hand({mode})
        c.target.srd.grappleBonus=str
        c.target.srd.escapeBonus=8
        c.target.srd.skills={acr:{total:8,ability:"dex"}}
        assert.ok(c.cast())
        assert.ok(!caught(c))
        assert.equal(c.target.position.x,mode==="push" && str===1?13:7)
        assert.equal(c.slot(),0)
    }
})

test("squeeze uses one bonus on a held target, does not check again or silently restrain, and scales 5–9",()=>{
    for(let slot=5;slot<=9;slot++){
        const c=grab({slot})
        assert.ok(c.cast() && caught(c))
        const initial=c.entry().grip
        assert.equal(c.command("grasp"),false)
        c.next()
        c.roller.d20=()=>assert.fail("squeeze has no second check")
        assert.ok(c.command("grasp"))
        assert.equal(c.target.currentHP,300-2-2*(slot-5)-5)
        assert.ok(c.actor.bonusSpent && c.entry().grip===initial)
        assert.equal(c.command("grasp"),false)
        assert.equal(c.slot(),0)
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
})

test("escaping costs the action and checks against the hand, losing a tie",()=>{
    for(const bonus of [8,9]){
        const c=grab()
        assert.ok(c.cast() && caught(c))
        c.target.srd.escapeBonus=bonus
        const rolls=[]
        c.roller.d20=opts=>{rolls.push(!!opts?.advantage);return 11}
        c.sim.takeTurn(c.state,c.target,c.roller,c.roundStats)
        assert.deepEqual(rolls.slice(0,2),[false,true])
        assert.equal(c.target.actionUses.Escape,1)
        assert.equal(c.target.actionSlotsRemaining,0)
        assert.equal(caught(c),bonus===8)
        if(bonus===8) assert.equal(c.target.position.x,7)
        assert.ok(c.entry() && c.actor.concentration)
    }
})

test("leaving 5 ft, death, lost concentration or switching releases only this hand's grapple",()=>{
    for(const end of ["move","death","concentration","switch"]){
        const c=grab()
        const own={id:"grappled",sourceCombatantId:"other",sourceActionId:"hold"}
        c.target.conditions.push(own)
        assert.ok(c.cast() && caught(c))
        assert.equal(c.target.conditions.length,2)
        move(c,7)
        assert.ok(caught(c))
        if(end==="move")move(c,8)
        if(end==="death"){c.target.dead=true;c.target.currentHP=0;event(c,"drop")}
        if(end==="concentration")c.sim.endConcentration(c.state,c.actor)
        if(end==="switch"){c.next();assert.ok(c.command("fist"));assert.equal(c.target.currentHP,296)}
        assert.ok(!caught(c))
        assert.deepEqual(c.target.conditions,[own])
        assert.equal(!!c.actor.concentration,end!=="concentration")
    }
})

test("immunity to grappling and freedom of movement prevent the hold",()=>{
    for(const immune of [true,false]){
        const c=grab()
        if(immune)c.target.conditionImmunities.push("grappled")
        else c.target.srdEffects=[{key:"freedom-of-movement"}]
        c.cast()
        assert.ok(!caught(c) && !has(c.target,"grappled"))
    }
})

test("a push carries the hand, stops at a closed door, and can aim in a different direction",()=>{
    for(const door of [0,1]){
        const c=hand({mode:"push",scene:{walls:[{id:"door",door:1,ds:door,c:[1000,0,1000,1500],move:20,sight:20}]}})
        assert.ok(c.cast())
        assert.equal(c.target.position.x,door?13:9)
        assert.equal(c.object().position.x,c.target.position.x-2)
        c.next()
        assert.ok(c.command("push","s"))
        assert.equal(c.target.position.y,8)
        assert.equal(c.object().position.y,8)
        assert.equal(c.object().position.x,c.target.position.x-2)
        assert.equal(c.target.currentHP,300)
    }
})

test("invalid commands and directions decline without spending",()=>{
    for(const opts of [{mode:"grapple"},{mode:"push",direction:"somewhere"}]){
        const c=hand(opts)
        assert.equal(c.cast(),false)
        assert.equal(c.slot(),1)
        assert.ok(!c.entry() && !c.actor.concentration)
    }
})
