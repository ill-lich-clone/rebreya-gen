import test from "node:test"
import assert from "node:assert/strict"

import {battle,breath} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {srdTargets,srdActionScore} from "../../scripts/srd/effects.mjs"
import {has} from "../../scripts/srd/core.mjs"

test("Healing Hands chooses a downed adjacent ally and spends its actual slot and one charge",()=>{
    for(const [amount,slot,restored] of [["level","action",5],["pbd4","bonus",9],["pb","action",3]]){
        const c=battle(rule("healing-hands",{amount,slot,uses:1}))
        const ally=c.ally("fallen",{currentHP:0,lifeState:"unstable",conditions:[{id:"unconscious"}]})
        c.roll(.5)
        assert.ok(c.get("healing-hands"))
        assert.equal(c.sim.chooseAction(c.state,c.actor,{slot,phase:slot==="bonus"?"preAction":"main"}),c.get("healing-hands"))
        assert.ok(c.resolve("healing-hands"))
        assert.deepEqual([ally.currentHP,ally.lifeState,has(ally,"unconscious")],[restored,"active",false])
        assert.equal(c.actor.bonusSpent,slot==="bonus")
        assert.equal(c.actor.actionSlotsRemaining,slot==="bonus"?1:0)
        assert.equal(c.actor.pools["origin:healing-hands"],0)
        c.next()
        assert.equal(c.resolve("healing-hands"),false)
    }
})
test("healing cannot spend on an intact ally, a dead body or through a wall",()=>{
    const c=battle(rule("healing-hands",{amount:"level",uses:1}))
    c.ally("dead",{dead:true,currentHP:0})
    assert.equal(c.resolve("healing-hands"),false)
    const ally=c.ally("hurt",{currentHP:9,position:{x:4,y:1}})
    assert.equal(c.resolve("healing-hands"),false)
    ally.position={x:2,y:1}
    c.state.world={lineOfEffect:()=>false,canSee:()=>true}
    assert.deepEqual(srdTargets({...c,action:c.get("healing-hands")}),[])
    assert.equal(c.actor.pools["origin:healing-hands"],1)
})
test("breath follows original, Fizban and Rebreya scaling and shares one roll per area",()=>{
    const samples=[[breath(),"2d6",13],[breath({slot:"attack",modern:true,uses:"pb"}),"2d10",13],
        [breath({slot:"attack",scaling:"pb-con",uses:"pb",ability:"class"}),"3d10+2",17]]
    for(const [trait,formula,dc] of samples){
        const c=battle(trait)
        const action=c.get("breath")
        assert.equal(action.damageFormula,formula)
        assert.deepEqual([action.saveDC,action.saveAbility,action.areaSize,action.aoeShape],[dc,"dex",15,"cone"])
        const ally=c.ally("behind",{position:{x:0,y:1}})
        const enemy=c.enemy("further",{position:{x:3,y:1}})
        assert.ok(srdActionScore({...c,action})>0)
        c.roll(0.12)
        assert.ok(c.resolve("breath"))
        assert.ok(enemy.currentHP<enemy.maxHP)
        assert.equal(enemy.currentHP,c.target.currentHP)
        assert.equal(ally.currentHP,ally.maxHP)
        assert.equal(c.actor.actionSlotsRemaining,0)
        assert.equal(c.actor.pools["origin:breath"],trait.uses==="pb"?2:0)
        assert.equal(c.resolve("breath"),false)
    }
})
test("a modern breath replaces one attack, classic breath costs an entire action",()=>{
    for(const modern of [true,false]){
        const c=battle(breath({slot:modern?"attack":"action",modern}))
        const extra=strike({tags:["weaponAttack","melee","str","mwak","extraAttack"],attacks:[c.action.attacks[0],c.action.attacks[0]]})
        c.actor.actions.unshift(extra)
        let swings=0
        const resolve=c.sim.resolveAttackDamage.bind(c.sim)
        c.sim.resolveAttackDamage=(...args)=>{swings++;return resolve(...args)}
        assert.ok(c.resolve("breath"))
        assert.equal(swings,modern?1:0)
    }
})
test("metallic variants share a single pool, acid spit deals no half damage on a save",()=>{
    const c=battle(rule("metallic-breath",{uses:1,slot:"attack"}),rule("acid-spit",{uses:2,save:"dex",range:30,ability:"con"}))
    c.roll(.01)
    assert.ok(c.resolve("metallic-breath","weaken"))
    assert.ok(has(c.target,"incapacitated"))
    c.next()
    assert.ok(!has(c.target,"incapacitated"))
    assert.equal(c.resolve("metallic-breath","repel"),false)
    c.roll(.99)
    assert.ok(c.resolve("acid-spit"))
    assert.equal(c.target.currentHP,c.target.maxHP)
    c.next()
    c.roll(.01)
    assert.ok(c.resolve("acid-spit"))
    assert.equal(c.target.currentHP,c.target.maxHP-2)
})
test("jaws grant temporary HP on a hit only. Ordinary bite stays available when they are exhausted",()=>{
    const c=battle(rule("natural-attack",{die:6,type:"piercing"}),rule("hungry-jaws",{amount:"pb",uses:2}))
    const basic=c.get("natural-attack")
    assert.equal(basic.attackBonus,4)
    assert.equal(basic.damageFormula,"1d6+1")
    assert.equal(basic.type,"attack")
    c.roll(.01)
    assert.ok(c.resolve("hungry-jaws"))
    assert.equal(c.actor.tempHP,0)
    c.next()
    c.roll(.75)
    assert.ok(c.resolve("hungry-jaws"))
    assert.equal(c.actor.tempHP,3)
    assert.equal(c.actor.actionSlotsRemaining,1)
    c.next()
    assert.equal(c.resolve("hungry-jaws"),false)
    assert.equal(c.sim.isActionAvailable(basic,c.state.options,c.actor),true)
    const count=c.actor.actions.length
    c.prepare()
    assert.equal(c.actor.actions.length,count)
})

test("racial teleports check range, visibility and legal placement before paying. A raven step protects to next start",()=>{
    const c=battle(rule("teleport",{effect:"raven",uses:1,range:30}))
    const available=c.get("teleport")
    const go=(x)=>c.sim.teleport(c.state,c.actor,{x,y:1},available)
    assert.ok(available)
    assert.equal(go(9),false)
    c.state.world={canPlace:()=>false,canSee:()=>true,distance:()=>10}
    assert.equal(go(3),false)
    c.state.world={canPlace:()=>true,canSee:()=>false,distance:()=>10}
    assert.equal(go(3),false)
    delete c.state.world
    assert.equal(c.actor.pools["origin:teleport"],1)
    assert.ok(go(5))
    assert.equal(c.actor.position.x,5)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.bonusSpent,true)
    assert.ok(!c.actor.turnSpellCast?.bonusSpell)
    assert.equal(c.actor.pools["origin:teleport"],0)
    const hp=c.actor.currentHP
    c.hurt(12)
    assert.equal(hp-c.actor.currentHP,6)
    c.next()
    c.hurt(12)
    assert.equal(hp-c.actor.currentHP,18)
    assert.equal(go(6),false)
})
test("summer heat affects adjacent foes only after teleport, and only from level three",()=>{
    for(const level of [2,3]){
        const c=battle(rule("teleport",{effect:"summer",uses:1,damage:"pb",range:30}))
        c.actor.level=level
        const ally=c.ally("friend",{position:{x:3,y:2}})
        assert.ok(c.sim.teleport(c.state,c.actor,{x:3,y:1},c.get("teleport")))
        assert.equal(ally.currentHP,ally.maxHP)
        assert.equal(c.target.currentHP,c.target.maxHP-(level===3?3:0))
    }
})
test("rabbit hop cannot jump through a closed wall or at zero speed. It does not provoke",()=>{
    const c=battle(rule("rabbit-hop",{uses:2}))
    const step=c.get("rabbit-hop")
    assert.equal(step.range,15)
    const go=()=>c.sim.teleport(c.state,c.actor,{x:-2,y:1},step)
    c.state.world={canPlace:()=>true,canSee:()=>true,distance:()=>15,forcedMovement:()=>()=>false}
    assert.equal(go(),false)
    delete c.state.world
    c.actor.conditions=[{id:"grappled"}]
    assert.equal(go(),false)
    c.actor.conditions=[]
    assert.ok(go())
    assert.equal(c.target.reactionAvailable,true)
    assert.equal(c.actor.pools["origin:rabbit-hop"],1)
})
test("the ranged AI spends a racial escape before a shot with its normal action available",()=>{
    const c=battle(rule("teleport",{effect:"star",uses:1,range:30}))
    c.actor.actions[0]=strike({tags:["ranged","rwak","weaponAttack","dex"],range:80,reach:0})
    assert.equal(c.sim.tryMistyStepEscape(c.state,c.actor),true)
    assert.equal(c.actor.pools["origin:teleport"],0)
    assert.equal(c.actor.actionSlotsRemaining,1)
})
test("adrenaline preserves the main action and grants temporary HP on Dash, never on Disengage",()=>{
    const c=battle(rule("adrenaline",{uses:1}))
    const dash=()=>c.sim.dashTowardTargetRange(c.state,c.actor,c.target,5,c.roller,c.roundStats,c.action)
    c.target.position.x=20
    assert.equal(c.sim.bonusMovement(c.actor,true),false)
    assert.equal(c.actor.pools["origin:adrenaline"],1)
    assert.ok(dash())
    assert.equal(c.actor.tempHP,3)
    assert.equal(c.actor.pools["origin:adrenaline"],0)
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
    c.next()
    assert.ok(dash())
    assert.equal(c.actor.actionSlotsRemaining,0)
})
test("feline agility preserves both actions but only recovers after an entire stationary turn",()=>{
    const c=battle(rule("feline-agility"))
    c.target.position.x=30
    const dash=()=>c.sim.dashTowardTargetRange(c.state,c.actor,c.target,5,c.roller,c.roundStats,c.action)
    assert.ok(dash())
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.bonusSpent,false)
    c.event(c,"end")
    c.next()
    assert.ok(dash())
    assert.equal(c.actor.actionSlotsRemaining,0)
    c.event(c,"end")
    c.next()
    c.event(c,"end")
    c.next()
    assert.ok(dash())
    assert.equal(c.actor.actionSlotsRemaining,1)
})
