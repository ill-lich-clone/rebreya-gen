import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel,DiceRoller } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction,srdEvent } from "../../scripts/srd/effects.mjs"
import { applyCondition,attach,effect,has } from "../../scripts/srd/core.mjs"
import { fighter,setup } from "./duel.mjs"

const blade = new CombatActionModel({name:"Удар",type:"attack",tags:["weaponAttack","melee"],
    range:5,damageFormula:"7",attackBonus:15})
function defended(keys=[],extra=[],guard="sanctuary") {
    const ctx=setup(keys,[guard],extra)
    const {target}=ctx
    if (guard==="sanctuary") assert.ok(resolveSrdAction({...ctx,actor:target,action:target.actions[0]}))
    return ctx
}
const alternative=(x=2)=>fighter("other","enemy",[],{position:{x,y:2}})
const strike=({sim,state,actor,target,roller,roundStats},opportunity=false)=>
    sim.resolveAttackDamage(state,actor,target,blade,roller,roundStats,{...blade.attacks[0],opportunity})

test("Sanctuary tests Wisdom before a weapon attack and redirects once to a legal opponent",()=>{
    for(const [x,opportunity,expected] of [[2,false,113],[3,false,120],[2,true,120]]) {
        const other=alternative(x)
        const ctx=defended([],[other])
        const rolls=[]
        const roll=ctx.roller.d20Result.bind(ctx.roller)
        ctx.roller.d20Result=mode=>{rolls.push(1);return roll(mode)}
        strike(ctx,opportunity)
        assert.equal(ctx.target.currentHP,120)
        assert.equal(other.currentHP,expected)
        assert.equal(rolls.length,expected===113?2:1)
    }
})
test("Sanctuary redirects the complete spell including the attached effect, with one slot even if no substitute exists",()=>{
    for(const key of ["guiding-bolt","magic-missile","hold-person"]) for (const allowed of [true,false]) {
        const other=alternative(allowed?2:70)
        const ctx=defended([key],[other])
        ctx.target.currentHP=50
        ctx.target.srd.kind=other.srd.kind="humanoid"
        assert.ok(resolveSrdAction(ctx),key)
        assert.equal(ctx.actor.spellSlots[ctx.action.spellLevel].value,1)
        assert.equal(ctx.target.currentHP,50)
        assert.ok(!effect(ctx.target,key))
        if (key!=="hold-person") assert.equal(other.currentHP<120,allowed,key)
        if (key!=="magic-missile") assert.equal(!!effect(other,key),allowed,key)
    }
})
test("Sanctuary does not prevent area damage and ends when its owner casts a harmful spell",()=>{
    const ctx=defended(["fireball"])
    assert.ok(resolveSrdAction(ctx))
    assert.ok(ctx.target.currentHP<120)
    const caster=setup(["sanctuary","magic-missile"])
    assert.ok(resolveSrdAction(caster))
    assert.ok(effect(caster.actor,"sanctuary"))
    caster.actor.bonusSpent=false
    caster.actor.turnSpellCast=null
    assert.ok(resolveSrdAction({...caster,action:caster.actor.actions.find(a=>a.srd.key==="magic-missile")}))
    assert.ok(!effect(caster.actor,"sanctuary"))
})
test("Nature's Sanctuary redirects beasts, and a successful save protects that attacker against the same druid",()=>{
    const other=alternative()
    const ctx=defended([],[other],"natures-sanctuary")
    ctx.actor.srd.kind="beast"
    strike(ctx)
    assert.equal(other.currentHP,113)
    assert.equal(ctx.target.currentHP,120)
    ctx.roller=new DiceRoller(()=>.85)
    strike(ctx)
    ctx.roller=new DiceRoller(()=>.2)
    strike(ctx)
    assert.equal(other.currentHP,113)
    assert.equal(ctx.target.currentHP,106)
})
test("a monk's Tranquility works before the first attack and never renews mid-battle",()=>{
    const other=alternative()
    const ctx=defended([],[other],"tranquility")
    strike(ctx)
    assert.equal(other.currentHP,113)
    strike({...ctx,actor:ctx.target,target:ctx.actor})
    assert.ok(!effect(ctx.target,"sanctuary"))
    srdEvent({...ctx,actor:ctx.target},"start")
    assert.ok(!effect(ctx.target,"sanctuary"))
})
test("a successful Sanctuary save applies only to that attack, with the next attacker still challenged",()=>{
    const ctx=defended()
    strike({...ctx,roller:new DiceRoller(()=>.89)})
    assert.equal(ctx.target.currentHP,113)
    strike(ctx)
    assert.equal(ctx.target.currentHP,113)
    assert.ok(effect(ctx.target,"sanctuary"))
})
test("a miss rider never applies to a shielded victim when its attack is canceled",()=>{
    const ctx=defended(["acid-arrow"])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,120)
    assert.equal(ctx.actor.spellSlots[2].value,1)
})
test("aura suppresses incapacitation caused by a hypnotic pattern but keeps independent sources",()=>{
    const paladin=fighter("paladin","enemy",["aura-of-devotion"],{position:{x:27,y:1}})
    const ctx=setup(["hypnotic-pattern"],[],[paladin])
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!ctx.sim.canAct(ctx.target))
    paladin.position.x=4
    assert.ok(ctx.sim.canAct(ctx.target))
    ctx.target.conditions.push({id:"incapacitated",sourceActionId:"another-action",sourceCombatantId:"another-source"})
    assert.ok(!ctx.sim.canAct(ctx.target))
})

test("Protection from Evil and Good and Purity of Spirit stop new control only from the listed creature types",()=>{
    for(const spell of ["protection-from-evil-and-good","purity-of-spirit"]) {
        const ctx=setup(["fear"],[spell])
        if (spell.startsWith("protection")) assert.ok(resolveSrdAction({...ctx,actor:ctx.target,action:ctx.target.actions[0]}))
        for(const kind of ["fey","fiend","elemental","celestial","undead","aberration","beast"]) {
            ctx.actor.srd.kind=kind
            for (const id of ["charmed","frightened"]) assert.equal(applyCondition(ctx,ctx.target,id),kind==="beast")
        }
    }
})
test("existing fear gains advantage on another save against a fiend under protection",()=>{
    const ctx=setup(["fear"],["purity-of-spirit"])
    ctx.target.conditions=[{id:"frightened",sourceCombatantId:ctx.actor.id}]
    ctx.actor.srd.kind="fiend"
    const mode={}
    srdEvent({...ctx,actor:ctx.target},"saveMode",{mode,caster:ctx.actor,action:ctx.action,ability:"wis"})
    assert.ok(mode.advantage)
    const other={}
    srdEvent({...ctx,actor:ctx.target},"saveMode",{mode:other,caster:ctx.actor,action:{id:"fireball"},ability:"dex"})
    assert.ok(!other.advantage)
})
test("a paladin can temporarily return control of a dominated ally without dispelling the spell",()=>{
    const paladin=fighter("paladin","enemy",["aura-of-devotion"],{position:{x:8,y:1}})
    const ctx=setup(["dominate-person"],[],[paladin])
    ctx.target.srd.kind="humanoid"
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.team,"party")
    paladin.position.x=4
    srdEvent({...ctx,actor:paladin},"move")
    assert.equal(ctx.target.team,"enemy")
    assert.ok(effect(ctx.target,"dominate-person"))
    paladin.position.x=8
    srdEvent({...ctx,actor:paladin},"move")
    assert.equal(ctx.target.team,"party")
    ctx.sim.endConcentration(ctx.state,ctx.actor)
    assert.equal(ctx.target.team,"enemy")
})
test("walking into an aura suppresses an existing condition only while a conscious source is close enough",()=>{
    for (const [key,id] of [["aura-of-courage","frightened"],["aura-of-devotion","charmed"]]) {
        const paladin=fighter("paladin","enemy",[key],{position:{x:6,y:1}})
        const ctx=setup(["fear"],[],[paladin])
        assert.ok(applyCondition(ctx,ctx.target,id))
        const old=attach(ctx,ctx.target,{condition:id,remaining:2})
        assert.ok(has(ctx.target,id))
        paladin.position.x=4
        srdEvent({...ctx,actor:paladin},"move")
        assert.ok(!has(ctx.target,id))
        assert.ok(!old.removed)
        paladin.currentHP=0
        assert.ok(has(ctx.target,id))
        paladin.currentHP=100
        paladin.position.x=6
        assert.ok(has(ctx.target,id))
        paladin.srd.classes.paladin=18
        assert.ok(!has(ctx.target,id))
    }
})

test("Sanctuary on an attacking caster waits until after the attack, extra attacks and victory",()=>{
    for(const [count,finish] of [[1,false],[2,false],[1,true]]) {
        const c=setup(["sanctuary"])
        const {sim,state,actor,target,roller,roundStats}=c
        const attacks=count===1 ? blade : new CombatActionModel({...blade,id:"two",attacks:[...blade.attacks,...blade.attacks]})
        actor.actions.push(attacks)
        if(finish) target.currentHP=1
        state.options.showDebugRun=true
        state.options.useTacticalVariance=false
        const slots=actor.spellSlots[1].value
        assert.ok(sim.playTurn(state,actor,roller,roundStats))
        assert.equal(actor.spellSlots[1].value,slots-(finish?0:1))
        assert.equal(!!effect(actor,"sanctuary"),!finish)
        if(!finish) {
            assert.equal(target.currentHP,120-7*count)
            assert.equal(actor.actionUses[c.action.name],1)
            assert.ok(actor.bonusSpent)
        }
    }
})

test("an allied recipient and a caster with no offensive action can still receive early Sanctuary",()=>{
    const ally=fighter("friend","party")
    const c=setup(["sanctuary"],[],[ally])
    const {sim,actor,state,action}=c
    const before=()=>sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})
    assert.equal(before(),action)
    actor.actions.push(blade)
    assert.equal(before(),null)
    state.combatants.unshift(state.combatants.pop())
    assert.equal(before(),action)
    assert.ok(resolveSrdAction(c))
    assert.ok(effect(ally,"sanctuary"))
    strike(c)
    assert.ok(effect(ally,"sanctuary"))
})

test("a voluntary Sanctuary is legal before attacking and a miss still ends it",()=>{
    const c=setup(["sanctuary"])
    assert.ok(resolveSrdAction(c))
    c.roller=new DiceRoller(()=>0)
    strike(c)
    assert.equal(c.target.currentHP,120)
    assert.ok(!effect(c.actor,"sanctuary"))
})

test("the bonus slot stays unavailable after a leveled spell, even when a ward was postponed",()=>{
    const c=setup(["sanctuary","magic-missile"])
    const {sim,state,actor,roller,roundStats}=c
    const blast=actor.actions.find(a=>a.srd?.key==="magic-missile")
    state.options.useTacticalVariance=false
    assert.ok(sim.playTurn(state,actor,roller,roundStats))
    assert.equal(actor.actionUses[blast.name],1)
    assert.ok(!actor.actionUses[c.action.name])
    assert.equal(actor.spellSlots[1].value,1)
    assert.ok(!effect(actor,"sanctuary"))
})

test("an ongoing damaging zone breaks the source's Sanctuary only upon actual damage to another creature",()=>{
    const c=setup(["spirit-guardians","sanctuary"])
    const {state,actor,sim,target,roller,roundStats}=c
    assert.ok(resolveSrdAction(c))
    state.round++
    srdEvent(c,"start")
    actor.actionSlotsRemaining=1
    actor.turnSpellCast=null
    const ward=actor.actions.find(a=>a.srd?.key==="sanctuary")
    assert.ok(resolveSrdAction({...c,action:ward}))
    const entry=effect(actor,"sanctuary")
    assert.ok(entry)
    const tick={id:"ongoing",name:"Эффект",tags:[],damageType:"fire"}
    sim.applyDamage(state,actor,target,tick,0,roundStats,{roller})
    sim.applyDamage(state,actor,target,{...tick,environmental:true},1,roundStats,{roller})
    sim.applyDamage(state,actor,actor,tick,1,roundStats,{roller:new DiceRoller(()=>.95)})
    assert.equal(effect(actor,"sanctuary"),entry)
    const hp=target.currentHP
    srdEvent({...c,actor:target},"start")
    assert.ok(target.currentHP<hp)
    assert.ok(!effect(actor,"sanctuary"))
    assert.ok(actor.concentration)
})

test("a deferred Sanctuary remains available when the attack turns into Dodge or Dash",()=>{
    for(const speed of [0,15]) {
        const c=setup(["sanctuary"])
        const {actor,state,target,sim,roller,roundStats}=c
        actor.actions.push(blade)
        actor.speed=speed
        actor.movement={walk:speed}
        target.position={x:7,y:1}
        state.options.useTacticalVariance=false
        assert.ok(sim.playTurn(state,actor,roller,roundStats))
        assert.equal(target.currentHP,120)
        assert.ok(effect(actor,"sanctuary"),String(speed))
        assert.equal(actor.spellSlots[1].value,1)
    }
})

test("a grapple attempt breaks the attacker's ward on success and failure, pinning is a separate action",()=>{
    for(const bonus of [40,-40]){
        const c=setup(["grappler","sanctuary"])
        const {actor,target}=c
        actor.srd.grappleBonus=bonus
        const ward=actor.actions.find(a=>a.srd?.key==="sanctuary")
        const protect=()=>attach({...c,action:ward},actor)
        protect()
        assert.ok(resolveSrdAction(c))
        assert.equal(has(target,"grappled"),bonus>0)
        assert.ok(!effect(actor,"sanctuary"))
        if(bonus>0) {
            actor.actionSlotsRemaining=1
            const saved=protect()
            assert.ok(resolveSrdAction(c))
            assert.ok(has(target,"restrained"))
            assert.equal(effect(actor,"sanctuary"),saved)
        }
    }
})

test("a grapple checks the defender's ward and can switch only to an eligible creature",()=>{
    for(const alternativeTarget of [true,false]){
        const other=alternative()
        const c=defended(["grappler"],alternativeTarget?[other]:[])
        c.actor.srd.grappleBonus=40
        assert.ok(resolveSrdAction(c))
        assert.ok(!has(c.target,"grappled"))
        assert.equal(!!has(other,"grappled"),alternativeTarget)
        assert.equal(c.actor.actionSlotsRemaining,0)
    }
})

test("a successful Counterspell ends the responding caster's ward, a countered reaction leaves it in place",()=>{
    for(const answer of [false,true]){
        const c=setup(answer?["magic-missile","counterspell"]:["magic-missile"],["counterspell","sanctuary"])
        const {target}=c
        const action=target.actions.find(a=>a.srd?.key==="sanctuary")
        attach({...c,actor:target,action},target)
        assert.ok(resolveSrdAction(c))
        assert.equal(target.spellSlots[3].value,1)
        assert.equal(!!effect(target,"sanctuary"),answer)
    }
})
