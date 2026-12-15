import test from "node:test"
import assert from "node:assert/strict"
import {fighter,setup} from "./duel.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"

const fruit=a=>a.actions.find(a=>a.srd?.key==="eat-berry")
function use(c,actor=c.actor,action=fruit(actor)) {
    c.state.srdTurn=(c.state.srdTurn || 0)+1
    actor.actionSlotsRemaining=1
    actor.turnActionSpent=false
    actor.turnSpellCast=null
    return c.sim.resolveTurnAction(c.state,actor,action,c.roller,c.roundStats)
}
function kitchen(keys=[]) {
    const ally=fighter("other","party",[],{position:{x:1,y:2}})
    const c=setup(["goodberry",...keys],[],[ally])
    ally.currentHP=c.actor.currentHP=20
    return {...c,ally}
}
test("an adjacent ally and the caster can each eat from one supply of ten, using one action and no second slot",()=>{
    const c=kitchen(), {state,actor,ally,target,action}=c
    actor.currentHP=actor.maxHP
    assert.ok(use(c,actor,action))
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(actor.actionSlotsRemaining,0)
    actor.currentHP=20
    const item=fruit(actor)
    assert.equal(item.usesRemaining,10)
    assert.ok(fruit(ally))
    assert.ok(!fruit(target))
    assert.equal(srdActionScore(c),0)
    for(let i=0;i<10;i++) {
        const eater=i%2?actor:ally
        const before=eater.currentHP
        assert.ok(use(c,eater))
        assert.equal(eater.currentHP,before+1)
        assert.equal(eater.actionSlotsRemaining,0)
        assert.ok(!eater.bonusSpent)
        if (eater===ally) assert.equal(eater.srdInteractionTurn,state.srdTurn)
        assert.equal(item.usesRemaining,9-i)
        assert.equal(actor.spellSlots[1].value,1)
        assert.equal(ally.spellSlots[1].value,2)
        assert.equal(eater.turnSpellCast,null)
    }
    assert.ok(!use(c,actor,item))
    assert.equal(ally.currentHP,25)
    assert.equal(actor.currentHP,25)
    assert.ok(srdActionScore(c)>0)
})
test("only the creator's Disciple of Life and the actual slot modify a berry, healing is capped",()=>{
    for(const level of [1,2,3]) {
        const c=kitchen(["disciple-of-life"])
        for(let n=1;n<level;n++) c.actor.spellSlots[n].value=0
        assert.ok(use(c,c.actor,c.action))
        assert.ok(use(c,c.ally))
        assert.equal(c.ally.currentHP,20+3+level)
        c.actor.currentHP=c.actor.maxHP-1
        assert.ok(use(c,c.actor))
        assert.equal(c.actor.currentHP,c.actor.maxHP)
    }
})
test("no remote feeding through walls, lost interaction, control, team change or lingering stock beyond 24 hours",()=>{
    for (const kind of ["blocked","distant","interaction","down","held","enemy","expired","full","chilled"]) {
        const c=kitchen(),{state,actor,ally}=c
        assert.ok(use(c,actor,c.action))
        const item=fruit(ally)
        assert.ok(item)
        if (kind==="blocked") state.world={distance:()=>5,lineOfEffect:()=>false,canSee:()=>true}
        if (kind==="distant") ally.position.x+=3
        if (kind==="interaction") ally.srdInteractionTurn=state.srdTurn+1
        if (kind==="down") ally.currentHP=0
        if (kind==="held") actor.conditions.push({id:"incapacitated"})
        if (kind==="enemy") ally.team="enemy"
        if (kind==="expired") state.round+=14400
        if (kind==="full") ally.currentHP=ally.maxHP
        if (kind==="chilled") ally.srdEffects=[{key:"chill-touch"}]
        assert.ok(!use(c,ally,item),kind)
        assert.equal(fruit(actor).usesRemaining,10,kind)
        assert.equal(ally.actionSlotsRemaining,1,kind)
        assert.equal(srdTargets({...c,actor:ally,action:item}).length,0,kind)
    }
})
test("casting, spending and expiration stay local to each batch and each battle",()=>{
    const c=kitchen(),other=kitchen()
    assert.ok(use(c,c.actor,c.action))
    assert.ok(use(other,other.actor,other.action))
    const first=fruit(c.actor)
    c.state.round++
    assert.ok(use(c,c.actor,c.action))
    const second=c.actor.actions.find(a=>a.srd?.key==="eat-berry" && a!==first)
    assert.notEqual(first.id,second.id)
    c.state.round=14401
    assert.ok(!use(c,c.actor,first))
    assert.ok(use(c,c.actor,second))
    assert.equal(second.usesRemaining,9)
    assert.equal(fruit(other.actor).usesRemaining,10)
})
