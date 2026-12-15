import assert from "node:assert/strict"
import {check,item,encounter,user} from "./magic-weapon-fixture.mjs"
import {opponent} from "../../tools/combat-origin-context.mjs"
import {attach,canRegainHP,effect,heal} from "../../scripts/srd/core.mjs"
import {regenerate} from "../../scripts/srd/monster-traits.mjs"
import {importChecks} from "../../scripts/srd/checks.mjs"

const keys="greatsword-of-wounding rapier-of-wounding scimitar-of-wounding shortsword-of-wounding longsword-of-wounding".split(" ")
async function fight(patch={},key=keys.at(-1)) {
    const doc=await item(key,patch)
    return encounter([doc])
}
const tick=c=>c.event({...c,actor:c.target},"start")

check("each of the five wounding swords requires a hit and has no free wound damage or Close Wound attack",async()=>{
    for (const key of keys) {
        const c=await fight({},key)
        const weapon=c.actor.actions.filter(a=>a.sourceId===c.a.sourceId && a.executable && !a.disabled)
        assert.deepEqual(weapon.map(a=>a.type),["attack"],key)
        assert.ok(c.sim.chooseAction(c.state,c.actor)===c.a)
        c.hit(1)
        assert.equal(c.state.srdWounded?.size||0,0)
        const loss=c.hit(14)
        assert.ok(loss>0)
        assert.equal(c.target.srdIncurable,loss)
        const before=c.target.currentHP
        c.roller.d20=()=>2
        tick(c)
        assert.equal(c.target.currentHP,before-3,key)
        assert.equal(c.target.srdIncurable,loss+3)
    }
})

check("once per turn across targets, reactions on another turn can add a second wound, one Constitution save clears all",async()=>{
    const c=await fight(), other=opponent("other",2,3)
    c.state.combatants.push(other)
    c.hit(14)
    c.hit(14,other)
    c.hit(14)
    assert.equal(c.target.srdWounds.length,1)
    assert.equal(c.target.srdIncurable,10)
    assert.equal(other.srdIncurable,5)
    assert.ok(!other.srdWounds)
    c.state.srdTurn++
    c.sim.resolveAttackDamage(c.state,c.actor,c.target,c.a,c.roller,c.roundStats,{...c.a.attacks[0],opportunity:true})
    assert.equal(c.target.srdWounds.length,2)
    let rolls=0
    c.roller.d20=()=>{rolls++;return 14}
    tick(c)
    assert.equal(c.target.currentHP,150-15-6)
    assert.equal(rolls,1)
    c.roller.d20=()=>{rolls++;return 15}
    tick(c)
    assert.equal(rolls,2)
    assert.equal(c.target.currentHP,150-15-12)
    assert.ok(!c.target.srdWounds)
    assert.equal(c.state.srdWounded.size,0)
    tick(c)
    assert.equal(c.target.currentHP,123)
    heal(c,c.target,90)
    assert.equal(c.target.currentHP,123)
})

check("only HP genuinely lost to the sword and its bleed is barred from healing, regeneration or potions",async()=>{
    const c=await fight(),t=c.target
    t.tempHP=3
    t.currentHP-=11
    assert.equal(c.hit(14),2)
    assert.equal(t.srdIncurable,2)
    assert.ok(canRegainHP(t))
    heal(c,t,100)
    assert.equal(t.maxHP,150)
    assert.equal(t.currentHP,148)
    assert.equal(c.actor.healingDone,11)
    assert.equal(canRegainHP(t),false)
    t.currentHP-=3
    t.srd={...t.srd,monster:{regeneration:12}}
    regenerate({...c,actor:t})
    assert.equal(t.currentHP,148)
    t.currentHP-=1
    t.team="party"
    c.sim.resolveHealing(c.state,t,{name:"Зелье",type:"heal",tags:["potion"],targetMode:"self",healingFormula:"5d4"},c.roller,c.roundStats,true,[t])
    assert.equal(t.currentHP,148)
    assert.equal(t.healingDone,4)
})

check("temp HP, a second unrelated damage part, death ward, and immunity cannot inflate blocked healing",async()=>{
    const c=await fight(),t=c.target
    t.tempHP=8
    assert.equal(c.hit(14),0)
    assert.ok(!t.srdIncurable)
    t.immunities=["necrotic"]
    tick(c)
    assert.equal(t.currentHP,150)
    t.tempHP=0
    const p=c.a.attacks[0]
    c.sim.resolveAttackDamage(c.state,c.actor,t,c.a,c.roller,c.roundStats,{...p,damageParts:[
        {type:"slashing",formula:"1d8+2"},{type:"fire",formula:"2d6"}]})
    assert.equal(t.currentHP,139)
    assert.equal(t.srdIncurable,5)
    heal(c,t,100)
    assert.equal(t.currentHP,145)
    t.currentHP=3
    attach({...c,actor:t,action:{srd:{key:"death-ward"}}},t)
    c.hit(14)
    assert.equal(t.currentHP,1)
    assert.ok(!effect(t,"death-ward"))
    assert.equal(t.srdIncurable,7)
})

check("unattuned or inactive magic leaves normal attacks and custom activities independent",async()=>{
    for (const patch of [{attuned:false},{identified:false},{magicAvailable:false}]) {
        const c=await fight(patch)
        assert.equal(c.hit(14),5)
        assert.ok(!c.target.srdIncurable && !c.target.srdWounds)
        assert.ok(c.actor.actions.every(a=>a.type==="attack" || a.disabled))
    }
    const doc=await item(keys.at(-1)),acts=doc.system.activities
    const damage=Object.values(acts).find(a=>a.type==="damage")
    acts.extra={...structuredClone(damage),_id:"extra",name:"Extra"}
    damage.damage.parts[0].number=2
    const c=encounter([doc])
    assert.equal(c.actor.actions.filter(a=>a.type==="damage").length,1)
    c.hit(17)
    tick(c)
    assert.equal(c.target.currentHP,139)
    damage.disabled=true
    const off=encounter([doc])
    off.hit(17)
    assert.ok(!off.target.srdWounds)
    assert.equal(off.target.srdIncurable,5)
})

check("Medicine is an action with its own proficiency and a five foot reach through open space, never HP restoration",async()=>{
    const c=await fight(),t=c.target
    const helper=user([])
    helper.id="healer"
    helper.position={...helper.position,x:4,y:2}
    helper.team="enemy"
    helper.engaged=true
    c.state.combatants.push(helper)
    importChecks(helper,{skills:{med:{ability:"wis",total:5,value:1}}})
    c.hit(16)
    t.currentHP=2
    const world=c.start()
    c.roller.d20=()=>10
    const line=world.lineOfEffect
    world.lineOfEffect=()=>false
    c.sim.runTurn(c.state,helper,c.roller,c.roundStats)
    assert.ok(t.srdWounds)
    world.lineOfEffect=line
    helper.position.x=4
    c.sim.runTurn(c.state,helper,c.roller,c.roundStats)
    assert.ok(!t.srdWounds)
    assert.equal(helper.actionSlotsRemaining,0)
    assert.equal(t.srdIncurable,5)
    assert.equal(t.currentHP,2)
})

check("a threatened victim can spend an action to close its own wounds after failing the save",async()=>{
    const c=await fight(),t=c.target
    c.hit(14)
    t.currentHP=6
    const rolls=[1,15]
    c.roller.d20=()=>rolls.shift()||1
    c.sim.runTurn(c.state,t,c.roller,c.roundStats)
    assert.equal(t.currentHP,3)
    assert.ok(!t.srdWounds)
    assert.equal(t.actionSlotsRemaining,0)
    assert.equal(t.srdIncurable,8)
})

check("a successful 2014 Relentless Rage save really preserves a recoverable last hit",async()=>{
    const c=await fight(),t=c.target
    t.srd={...t.srd,features:{"relentless-rage":true}}
    t.activeEffects.push({kind:"rage"})
    t.passiveEffects.push({kind:"relentless-rage",barbarianLevel:11,dc:10})
    c.roller.d20=()=>14
    t.currentHP=2
    t.maxHP=10
    c.hit(15)
    assert.equal(t.currentHP,1)
    heal(c,t,100)
    assert.equal(t.currentHP,9)
})

check("lost HP is scoped to the form that actually took the damage, including only overflow into the original",async()=>{
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const c=await fight(), t=c.target
    c.hit(16)
    const form={...c,key:"polymorph",actor:t,action:{id:"shape",name:"Shape",spellLevel:4,tags:["spell"],srd:{key:"polymorph"}},rule:{rounds:10}}
    assert.ok(transform(form,t))
    assert.ok(!t.srdIncurable)
    t.AC=10
    t.currentHP=8
    c.hit(16)
    assert.equal(t.srdIncurable,5)
    c.hit(16)
    assert.ok(!t.srdForm)
    assert.equal(t.currentHP,143)
    assert.equal(t.srdIncurable,7)
    assert.ok(!canRegainHP(t))
})

check("Lay on Hands prices only recoverable losses and never consumes excess points on old wounds",async()=>{
    const {priceLayOnHands}=await import("../../scripts/srd/restoration.mjs")
    const c=await fight()
    c.hit(15)
    c.target.currentHP-=2
    c.actor.pools.touch=15
    const q=priceLayOnHands({...c,action:{costs:[{key:"touch"}]}},[c.target])
    assert.equal(q.cost,2)
})

check("suppression, revival limits and a failed Medicine check leave independent state",async()=>{
    const c=await fight(),t=c.target
    c.hit(14)
    t.currentHP=6
    c.roller.d20=()=>1
    c.sim.runTurn(c.state,t,c.roller,c.roundStats)
    assert.ok(t.srdWounds)
    assert.equal(t.actionSlotsRemaining,0)
    tick(c)
    assert.ok(t.dead)
    assert.equal(c.state.srdWounded.size,0)
    const other=await fight()
    assert.equal(other.state.srdWounded,undefined)
    assert.ok(!other.target.srdIncurable)
})

check("Main origin and suppression work independently of translated activity names",async()=>{
    const {main}=await import("./reaction-fixture.mjs")
    const {suppress}=await import("./mobility-fixture.mjs")
    const doc=await item(keys[0])
    main(doc)
    for (const a of Object.values(doc.system.activities)) a.name="Перевод"
    const c=encounter([doc])
    c.start()
    c.hit(14)
    assert.equal(c.target.srdWounds.length,1)
    const field=suppress(c)
    const prior=c.target.srdIncurable
    tick(c)
    c.hit(14)
    assert.equal(c.target.srdIncurable,prior)
    assert.equal(c.target.srdWounds.length,1)
    field.removed=true
    c.roller.d20=()=>15
    tick(c)
    assert.equal(c.target.srdIncurable,prior+3)
    assert.ok(!c.target.srdWounds)
})

check("wounds from different owners credit the right damage and death without an extra save",async()=>{
    const c=await fight(),second=await fight()
    second.actor.id="other"
    second.actor.position={x:4,y:2}
    c.state.combatants.push(second.actor)
    c.hit(14)
    c.sim.resolveAttackDamage(c.state,second.actor,c.target,second.a,c.roller,c.roundStats,second.a.attacks[0])
    assert.equal(c.target.srdWounds.length,2)
    c.target.currentHP=5
    const first=c.actor.damageDealt, other=second.actor.damageDealt
    tick(c)
    assert.equal(c.actor.damageDealt-first,3)
    assert.equal(second.actor.damageDealt-other,3)
    assert.equal(c.actor.kills,0)
    assert.equal(second.actor.kills,1)
})

check("Preserve Life redistributes every unused HP instead of spending it on a blocked wound",async()=>{
    const {setup,fighter}=await import("./duel.mjs")
    const down=(id,maxHP)=>fighter(id,"party",[],{currentHP:0,maxHP,lifeState:"unstable",position:{x:1,y:2}})
    const first=down("one",40),second=down("two",60)
    first.srdIncurable=38
    const c=setup(["channel-divinity-preserve-life","channel-divinity"],[],[first,second])
    c.actor.srd.classes.cleric=5
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
    assert.equal(first.currentHP,2)
    assert.equal(second.currentHP,23)
    assert.equal(c.actor.healingDone,25)
})

check("Revivify cannot pay for an impossible recovery or leave a live corpse with zero HP",async()=>{
    const {setup,fighter}=await import("./duel.mjs")
    const {srdTargets}=await import("../../scripts/srd/effects.mjs")
    const t=fighter("one","party",[],{currentHP:0,maxHP:30,lifeState:"dead",position:{x:1,y:2}})
    Object.assign(t,{dead:true,deathRound:1,srdIncurable:30})
    const c=setup(["revivify"],[],[t])
    c.actor.pools["materials:revivify"]=1
    assert.ok(!srdTargets(c).includes(t))
    assert.ok(!c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
    assert.ok(t.dead)
    assert.equal(c.actor.pools["materials:revivify"],1)
    t.srdIncurable=29
    assert.ok(srdTargets(c).includes(t))
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
    assert.equal(t.currentHP,1)
    assert.equal(t.lifeState,"active")
})
