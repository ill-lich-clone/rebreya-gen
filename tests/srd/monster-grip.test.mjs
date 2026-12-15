import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {instantiate,profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {applyCondition,detach,has,srdCanTarget} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {fighter,setup} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"
import {freeFromRestraints} from "../../scripts/srd/movement-effects.mjs"

function grip(key,name,map=false) {
    const actor=instantiate(CombatantModel,profileFor(key),"creature","party")
    const action=actor.actions.find(a=>a.name===name)
    assert.ok(action,name)
    const other=fighter("other","enemy"),third=fighter("third","enemy")
    const extra=[actor,other,third]
    actor.position={x:3,y:1,levelId:"base",elevation:0}
    other.position={x:3,y:0,levelId:"base",elevation:0}
    third.position={x:4,y:0,levelId:"base",elevation:0}
    const c=map?verticalScene([],{x:8,extra}):setup([],[],extra)
    const attack=(target=c.target,roller=new DiceRoller(()=>.7))=>c.sim.resolveAttackDamage(c.state,actor,target,action,roller,c.roundStats)
    return {...c,actor,action,other,third,attack}
}

test("hits bind only legal targets, at the actual reach and escape DC of the profile",()=>{
    for(const [key,name,dc,restrained] of [
        ["octopus","Tentacles",10,false],["giant-octopus","Tentacles",16,true],["couatl","Constrict",15,true],
        ["crocodile","Bite",12,true],["giant-crocodile","Bite",16,true],["salamander","Tail",14,true],
        ["giant-toad","Bite",13,true],["giant-frog","Bite",11,true],["tyrannosaurus-rex","Bite",17,true]
    ]) {
        const c=grip(key,name)
        assert.ok(c.attack(),key)
        assert.equal(c.actor.srdHold?.escapeDC,dc,key)
        assert.equal(c.actor.srdHold.reach,c.action.range,key)
        assert.ok(has(c.target,"grappled"),key)
        assert.equal(has(c.target,"restrained"),restrained,key)
        assert.ok(!srdCanTarget(c.actor,c.other,c.action),key)
        if (key==="giant-crocodile") {
            const tail=c.actor.actions.find(a=>a.name==="Tail")
            assert.ok(!srdCanTarget(c.actor,c.target,tail))
            assert.ok(srdCanTarget(c.actor,c.other,tail))
        }
        freeFromRestraints({...c,actor:c.target},detach)
        assert.equal(c.target.movementSpent,5)
        assert.ok(!c.actor.srdHold && !has(c.target,"grappled") && !has(c.target,"restrained"))
        assert.ok(srdCanTarget(c.actor,c.other,c.action))
    }
})
test("bite can injure a larger creature without holding it while Couatl cannot constrict that creature",()=>{
    for(const [key,name] of [["couatl","Constrict"],["tyrannosaurus-rex","Bite"]]) {
        const c=grip(key,name)
        c.target.srd.sizeRank=3
        const old=c.target.currentHP
        c.attack()
        assert.equal(c.target.currentHP<old,key!=="couatl")
        assert.ok(!c.actor.srdHold)
    }
})
test("the next tail strike of a salamander hits its own captive without rolling, including at high AC",()=>{
    const c=grip("salamander","Tail")
    c.attack()
    c.target.AC=45
    const dice=new DiceRoller(()=>.4)
    dice.d20Result=()=>assert.fail("no d20 for automatic tail strike")
    const before=c.target.currentHP
    assert.ok(c.attack(c.target,dice))
    assert.ok(c.target.currentHP<before)
})
test("two claws hold two distinct targets and release them independently",()=>{
    for (const [key,dc] of [["giant-crab",11],["giant-scorpion",12]]) {
        const c=grip(key,"Claw")
        c.attack()
        c.attack()
        assert.ok(c.actor.srdHold && !c.actor.srdSecondHold)
        assert.ok(srdCanTarget(c.actor,c.other,c.action))
        c.attack(c.other)
        assert.equal(c.actor.srdSecondHold?.escapeDC,dc)
        assert.ok(!srdCanTarget(c.actor,c.third,c.action))
        assert.ok(srdCanTarget(c.actor,c.other,c.action))
        detach(c,c.actor.srdHold)
        assert.ok(c.actor.srdHold.target===c.other)
        assert.ok(!has(c.target,"grappled") && has(c.other,"grappled"))
        c.attack(c.third)
        applyCondition(c,c.actor,"stunned")
        assert.ok(!c.actor.srdHold && !c.actor.srdSecondHold)
        assert.ok(!has(c.other,"grappled") && !has(c.third,"grappled"))
    }
})
test("movement respects the actual reach of tentacles, breaks a separated hold, and drags two captives without overlap",()=>{
    for (const [key,name] of [["giant-octopus","Tentacles"],["giant-crab","Claw"]]) {
        const c=grip(key,name,true)
        const {actor,state,sim,target,other}=c
        if (key==="giant-crab") target.position={...target.position,x:4,y:1}
        else target.position={...target.position,x:7,y:1}
        c.attack()
        if (key==="giant-crab") c.attack(other)
        assert.ok(actor.srdHold)
        const old=target.position,second=other.position
        assert.ok(travelStep(sim,state,actor,{...actor.position,x:2,cost:5},c.roller,c.roundStats,()=>40))
        assert.equal(target.position.x,old.x-1)
        assert.ok(has(target,"grappled"))
        if (key==="giant-crab") {
            assert.equal(other.position.x,second.x-1)
            assert.notDeepEqual(other.position,target.position)
            assert.ok(has(other,"grappled"))
        }
        target.position={...target.position,x:17}
        srdEvent({...c,actor:target},"move")
        assert.ok(!has(target,"grappled"))
    }
})
