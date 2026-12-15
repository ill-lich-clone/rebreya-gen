import test from "node:test"
import assert from "node:assert/strict"
import {setup,fighter} from "./duel.mjs"
import {attack,verticalScene} from "./vertical-scene.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"

const key="polymorph"
function trial({spell=key,mode="enemy",form,other,scene,spells=[]}={}) {
    const extra=other?[other]:[]
    const c=scene ? verticalScene([spell,...spells],{...scene,extra}) : setup([spell,...spells],[],extra)
    const {state,actor,target,sim,action,roller,roundStats}=c
    if (mode) action.srd.formTarget=mode
    if (form) action.srd.formProfile=form
    actor.actionSlotsRemaining=1
    target.cr=4
    target.saveBonuses.wis=0
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    return {...c,cast}
}

test("an unwilling creature tests Wisdom once and a temporary harmless body returns on lost concentration",()=>{
    for(const pass of [false,true]) {
        const c=trial()
        const {actor,target,roller,sim,state}=c
        const original=target.actions
        let rolls=0
        roller.d20=()=>{rolls++;return pass?19:2}
        assert.ok(srdTargets(c)[0]===target)
        assert.equal(rolls,0)
        assert.ok(c.cast())
        assert.equal(rolls,1)
        assert.equal(actor.spellSlots[4].value,1)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(!!actor.concentration,!pass)
        assert.equal(!!effect(target,key),!pass)
        assert.equal(actor.currentHP,120)
        if (!pass) {
            assert.equal(target.srd.species,"frog")
            assert.equal(target.currentHP,1)
            assert.ok(!target.actions.some(a=>a.type==="attack" && a.executable))
            sim.endConcentration(state,actor)
        }
        assert.ok(target.actions===original)
        assert.equal(target.currentHP,120)
    }
})

test("shapechangers, unconscious at zero, an unseen target, too much CR or a bad side never spend",()=>{
    for(const invalid of ["shapechanger","zero","invisible","cr","mode","wall"]) {
        const c=trial({scene:{x:5,walls:invalid==="wall" ? [{id:"wall",c:[400,0,400,1200],sight:20,move:20}] : []}})
        const {actor,target,action}=c
        if (invalid==="shapechanger") target.srd.shapechanger=true
        if (invalid==="zero") target.currentHP=0
        if (invalid==="invisible") target.conditions.push({id:"invisible"})
        if (invalid==="cr") action.srd.formProfile="giant-ape"
        if (invalid==="mode") action.srd.formTarget="constructor"
        actor.concentration={id:"bless"}
        assert.equal(srdTargets(c).length,0,invalid)
        assert.ok(!c.cast(),invalid)
        assert.equal(actor.concentration.id,"bless")
        assert.equal(actor.spellSlots[4].value,2)
        assert.equal(actor.actionSlotsRemaining,1)
    }
})

test("ally targeting does not ask for a save, including when the caster is the only eligible ally",()=>{
    const c=trial({mode:"ally",form:"wolf"})
    c.roller.d20=()=>{throw Error("no save")}
    assert.ok(c.cast())
    assert.equal(c.actor.srd.species,"wolf")
    assert.ok(!effect(c.target,key))
})

test("the AI rescues an ally first, controls a strong opponent in a group, and avoids breaking the spell",()=>{
    const other=fighter("other","enemy",[],{position:{x:3,y:2},maxHP:25})
    const c=trial({mode:null,other,spells:["fire-bolt"]})
    const {actor,target,sim,state}=c
    target.currentHP=target.maxHP=130
    actor.currentHP=10
    assert.ok(srdTargets(c)[0]===actor)
    actor.currentHP=actor.maxHP
    assert.ok(srdTargets(c)[0]===target)
    assert.ok(srdActionScore(c)>0)
    assert.ok(c.cast())
    assert.equal(target.srd.species,"frog")
    assert.ok(sim.chooseTargets(state,actor,attack())[0]===other)
    const bolt=actor.actions.find(a=>a.srd?.key==="fire-bolt")
    assert.ok(srdTargets({...c,action:bolt})[0]===other)
    other.currentHP=0
    other.dead=true
    assert.ok(sim.chooseTargets(state,actor,attack())[0]===target)
    assert.ok(srdTargets({...c,action:bolt})[0]===target)
    sim.applyDamage(state,actor,target,attack(),6,c.roundStats,{roller:c.roller})
    assert.equal(target.currentHP,125)
    assert.ok(!actor.concentration)
    assert.ok(!effect(target,key))
})

test("a hidden or uninvolved second foe does not justify spending a slot on the lone adversary",()=>{
    for(const extra of [{hidden:true},{engaged:false}]) {
        const other=Object.assign(fighter("other","enemy"),extra)
        const c=trial({mode:null,other})
        assert.equal(srdActionScore(c),0)
        assert.ok(!effect(c.target,key))
    }
})

test("Sculptor of Flesh uses one pact slot on the attempt even when the opponent saves",()=>{
    const c=trial({spell:"sculptor-of-flesh"})
    const {actor}=c
    assert.ok(!c.cast())
    actor.spellSlots[5].pact={value:2,max:2}
    c.target.saveBonuses.wis=99
    assert.ok(c.cast())
    assert.equal(actor.spellSlots[4].value,2)
    assert.equal(actor.spellSlots[5].pact.value,1)
    assert.equal(actor.pools["uses:sculptor-of-flesh"],0)
    assert.ok(!actor.concentration)
    actor.turnSpellCast={}
    actor.actionSlotsRemaining=1
    assert.ok(!c.cast())
    assert.equal(actor.spellSlots[5].pact.value,1)
})

const corridor=[2,3].map(y=>({id:"edge"+y,c:[0,y*100,2400,y*100],move:20,sight:20}))
test("a rescue in a one-square corridor picks a smaller real body, never a substitute for a named form",()=>{
    for (const spell of [key,"sculptor-of-flesh"]) for (const forced of [true,false]) {
        const other=fighter("bard","party",[],{position:{x:4,y:2,elevation:0,levelId:"base"},currentHP:1})
        const c=trial({mode:"ally",spell,form:forced?"giant-ape":undefined,other,scene:{x:10,walls:corridor}})
        const pact=spell!==key
        if (pact) c.actor.spellSlots[5].pact={value:1,max:1}
        const paid=()=>pact?c.actor.spellSlots[5].pact.value:c.actor.spellSlots[4].value-1
        assert.equal(c.cast(),!forced,spell)
        assert.equal(paid(),Number(forced))
        assert.equal(c.actor.actionSlotsRemaining,Number(forced))
        if (pact) assert.equal(c.actor.pools["uses:sculptor-of-flesh"],Number(forced))
        if (forced) continue
        assert.ok(profileFor(other.srdForm.profile).canFight)
        assert.equal(other.size.width,1)
        assert.ok(c.state.world.canPlace(other,other.position,c.state.combatants))
        assert.equal(other.position.x,4)
        c.sim.endConcentration(c.state,c.actor,{reason:"test"})
        assert.equal(other.currentHP,1)
        assert.ok(!other.srdForm)
    }
})
test("automatic alternatives respect ceilings, CR and complete immersion",()=>{
    for (const wet of [false,true]) {
        const regions=wet?[{id:"pool",flags:{"rebreya-gen":{water:{depth:20,surface:15}}},
            shapes:[{type:"rectangle",x:0,y:0,width:2400,height:1500}]}]:[]
        const c=trial({mode:"ally",scene:{x:7,regions,ceiling:5}})
        c.actor.cr=2
        c.actor.currentHP=2
        assert.ok(c.cast())
        const p=profileFor(c.actor.srdForm.profile)
        assert.ok(p.cr<=2 && p.depth<=1 && p.canFight)
        assert.ok(wet?p.swim>0:!p.waterOnly)
    }
})

test("a fallback is for a real rescue and cannot drop concentration or make the victim weaker",()=>{
    for (const reason of ["healthy","prior","weak"]) {
        const c=trial({mode:"ally",scene:{ceiling:5}})
        c.actor.currentHP=reason==="healthy"?100:reason==="prior"?1:40
        if (reason==="prior") c.actor.concentration={id:"prior"}
        assert.ok(!c.cast(),reason)
        assert.equal(c.actor.spellSlots[4].value,2)
        assert.equal(c.actor.actionSlotsRemaining,1)
        if (reason==="prior") assert.equal(c.actor.concentration?.id,"prior")
    }
})
