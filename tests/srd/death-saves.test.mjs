import test from "node:test"
import assert from "node:assert/strict"
import {setup,fighter} from "./duel.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {attach,detach,effect,save} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"

function trial({hp=5,temp=0,death=true,hero=[],extra=[]}={}) {
    const ctx=setup(hero,[],extra)
    const {actor,sim,target,state,roundStats,roller}=ctx
    state.options.useDeathSaves=death
    Object.assign(actor,{currentHP:hp,tempHP:temp,maxHP:20,baseMaxHP:20,lifeState:hp?"active":"unstable"})
    if(!hp) actor.conditions=[{id:"unconscious",sourceCombatantId:"",sourceActionId:""}]
    const action={type:"damage",id:"check",name:"Damage",tags:[]}
    ctx.hit=(n,opts={})=>sim.applyDamage(state,target,actor,action,n,roundStats,{roller,...opts})
    ctx.buff=(key,t=actor)=>attach({...ctx,action:{...action,id:key,srd:{key},tags:["spell"]}},t)
    return ctx
}
test("massive damage threshold accounts for prior HP, temp HP and the mortality switch",()=>{
    for(const [hp,temp,amount,dead] of [[5,0,25,true],[5,0,24,false],[5,2,26,false],[5,2,27,true],
        [0,0,20,true],[0,0,19,false],[0,2,22,true],[0,2,21,false]]) {
        const {hit,actor,target,state,roundStats}=trial({hp,temp})
        hit(amount)
        assert.equal(actor.dead,dead,[hp,temp,amount].join("/"))
        assert.equal(actor.lifeState,dead?"dead":"unstable")
        assert.equal(target.kills,Number(dead))
        if (dead) {
            assert.equal(actor.deathRound,state.round)
            hit(25)
            assert.equal(target.kills,1)
        } else if (!hp) assert.equal(actor.deathFailures,1)
        if (hp) assert.ok(actor.fellToZero && roundStats.firstPartyDrop)
    }
    const disabled=trial({death:false})
    disabled.hit(50)
    assert.ok(!disabled.actor.dead)
    assert.equal(disabled.sim.getWinner(disabled.state),"enemy")
})
test("ward, critical failure and already-stable hero use the appropriate drop path",()=>{
    const ctx=trial()
    ctx.buff("death-ward")
    ctx.hit(1000)
    assert.equal(ctx.actor.currentHP,1)
    assert.ok(!effect(ctx.actor,"death-ward") && !ctx.actor.dead)
    ctx.hit(1)
    ctx.actor.lifeState="stable"
    ctx.hit(1,{critical:true})
    assert.equal(ctx.actor.deathFailures,2)
    assert.equal(ctx.actor.lifeState,"unstable")
    ctx.hit(1)
    assert.equal(ctx.actor.lifeState,"dead")
    assert.equal(ctx.target.kills,1)
})
test("massive overflow compares against the restored body and skips a hopeless concentration roll",()=>{
    for(const amount of [34,35]) for (const self of [false,true]) {
        const other=fighter("other","party",["polymorph"],{position:{x:1,y:2}})
        const ctx=trial({hp:5,hero:self?["polymorph"]:[],extra:self?[]:[other]})
        const {actor,sim,state,roller,roundStats}=ctx
        const caster=self?actor:other
        if (!self) actor.concentration={id:"existing"}
        const spell=caster.actions.find(a=>a.srd?.key==="polymorph")
        caster.actionSlotsRemaining=1
        Object.assign(spell.srd,{formTarget:"ally",formProfile:"wolf"})
        assert.ok(sim.resolveTurnAction(state,caster,spell,roller,roundStats))
        assert.equal(actor.srdForm?.profile,"wolf")
        assert.equal(actor.maxHP,11)
        assert.ok(actor.concentration)
        actor.currentHP=10
        let rolls=0
        ctx.roller.d20=()=>{rolls++;return 12}
        ctx.hit(amount)
        assert.ok(!actor.srdForm && !caster.concentration)
        assert.equal(actor.maxHP,20)
        assert.equal(actor.currentHP,0)
        assert.equal(actor.dead,amount===35)
        assert.ok(!actor.concentration)
        assert.equal(rolls,0)
    }
})
function potion(t) {
    const a=new CombatActionModel({type:"heal",id:"p",name:"Potion",healingFormula:"8",range:5,
        tags:["magicItem","potion"],costs:[{key:"qty",cost:1,remaining:1}]})
    t.pools.qty=1
    t.actions=[a]
    t.actionSlotsRemaining=1
    return a
}
test("chill touch prevents potion rescue and self healing without wasting an action or quantity",()=>{
    for(const self of [true,false]) {
        const ally=fighter("ally","party")
        const ctx=trial({hp:self?2:0,extra:[ally]})
        const {actor,sim,state,roller,roundStats}=ctx
        const user=self?actor:ally
        const a=potion(user)
        const block=ctx.buff("chill-touch")
        const before=actor.currentHP
        assert.equal(sim.chooseAction(state,user),null)
        assert.equal(sim.resolveTurnAction(state,user,a,roller,roundStats),false)
        assert.deepEqual([actor.currentHP,user.pools.qty,user.actionSlotsRemaining],[before,1,1])
        detach(ctx,block)
        assert.ok(sim.resolveTurnAction(state,user,a,roller,roundStats))
        assert.deepEqual([actor.currentHP,user.pools.qty,user.actionSlotsRemaining],[before+8,0,0])
    }
})

function throws(ctx,...dice) {
    let calls=0
    const roller=new DiceRoller(()=>((dice[calls++] ?? 10)-.5)/20)
    ctx.roller=roller
    ctx.events=()=>calls
    return roller
}
test("Foresight protects concentration and death saves, Beacon of Hope protects dying allies, roll modes can be switched off",()=>{
    for(const key of ["foresight","beacon-of-hope"]) for(const enabled of [true,false]) {
        const ctx=trial({hp:0})
        ctx.buff(key)
        ctx.state.options.useAdvantage=enabled
        ctx.sim.rollDeathSave(ctx.state,ctx.actor,throws(ctx,4,16))
        assert.equal(ctx.actor.deathSuccesses,Number(enabled),key)
        assert.equal(ctx.events(),enabled?2:1)
    }
    const ctx=trial()
    ctx.buff("foresight")
    ctx.actor.concentration={id:"focus"}
    assert.ok(ctx.sim.rollConcentration(ctx.state,ctx.actor,12,throws(ctx,4,16)))
    assert.ok(ctx.actor.concentration)
})
test("death save keeps the raw die separate, includes bless and active auras, and does not add Constitution",()=>{
    for (const [roll,bonus,hp,successes,failures] of [[1,10,0,0,2],[7,3,0,1,0],[9,0,0,0,1],[19,1,0,1,0],[20,0,1,0,0]]) {
        const ctx=trial({hp:0})
        ctx.actor.activeEffects.push({kind:"bless",saveBonusFormula:String(bonus)})
        ctx.actor.saveBonuses.con=8
        ctx.sim.rollDeathSave(ctx.state,ctx.actor,throws(ctx,roll))
        assert.deepEqual([ctx.actor.currentHP,ctx.actor.deathSuccesses,ctx.actor.deathFailures],[hp,successes,failures],String(roll))
    }
    const paladin=fighter("paladin","party")
    paladin.passiveEffects.push({kind:"aura-of-protection",saveBonusFormula:"4",auraRadius:10})
    const ctx=trial({hp:0,extra:[paladin]})
    ctx.sim.rollDeathSave(ctx.state,ctx.actor,throws(ctx,6))
    assert.equal(ctx.actor.deathSuccesses,1)
    paladin.engaged=false
    paladin.srdBanished=true
    ctx.sim.rollDeathSave(ctx.state,ctx.actor,throws(ctx,6))
    assert.equal(ctx.actor.deathFailures,1)
})
test("a natural twenty at the start of a turn permits acting unless chill touch still prevents recovery",()=>{
    for (const blocked of [true,false]) {
        const ctx=trial({hp:0})
        const {actor,target,state,sim,roundStats}=ctx
        if (blocked) ctx.buff("chill-touch")
        actor.actions=[new CombatActionModel({id:"save",name:"Effect",type:"damage",range:15,damageFormula:"6"})]
        const hp=target.currentHP
        sim.runTurn(state,actor,throws(ctx,20,12,12),roundStats)
        assert.equal(actor.currentHP,blocked?0:1)
        assert.equal(actor.deathSuccesses,Number(blocked))
        assert.equal(target.currentHP,hp-(blocked?0:6))
    }
})
test("SRD saves share dodge and exhaustion with generic saves, respecting the global advantage switch",()=>{
    for (const [dodge,exhausted,enabled,success] of [[true,false,true,true],[false,true,true,false],
        [true,true,true,true],[true,false,false,false]]) {
        const ctx=trial()
        if(dodge) ctx.actor.activeEffects.push({kind:"patient-defense",dexSaveAdvantage:true})
        if(exhausted) ctx.actor.conditions=[{id:"exhaustion",level:3}]
        ctx.actor.saveBonuses.dex=0
        ctx.state.options.useAdvantage=enabled
        const r=exhausted ? throws(ctx,16,4) : throws(ctx,4,16)
        const result=save({...ctx,actor:ctx.target,event:srdEvent,roller:r,action:{srd:{key:"fireball"}}},ctx.actor,"dex",12)
        assert.equal(result,success,[dodge,exhausted,enabled].join("-"))
        assert.equal(ctx.events(),enabled && dodge!==exhausted?2:1)
    }
})
test("end-of-turn saves obey automatic failures without rolling and use active bonuses",()=>{
    const {actor,sim,state}=trial()
    actor.saveBonuses.str=0
    actor.conditions=[{id:"paralyzed"},{id:"restrained",endSave:{ability:"str",dc:10}}]
    const silent=new DiceRoller(()=>assert.fail("automatic failure should not roll"))
    sim.expireActiveEffects(actor,state,silent)
    assert.ok(actor.conditions.some(c=>c.id==="restrained"))
    actor.conditions=actor.conditions.filter(c=>c.id!=="paralyzed")
    actor.activeEffects.push({kind:"bless",saveBonusFormula:"3",remainingRounds:2})
    sim.expireActiveEffects(actor,state,new DiceRoller(()=>.32))
    assert.ok(!actor.conditions.some(c=>c.id==="restrained"))
})

test("death-saving proficiency and paid rerolls keep the second natural result",()=>{
    const monk=trial({hp:0,hero:["disciplined-survivor"]})
    monk.actor.proficiencyBonus=5
    monk.sim.rollDeathSave(monk.state,monk.actor,throws(monk,5))
    assert.equal(monk.actor.deathSuccesses,1)
    for(const [roll,reroll,hp,failures] of [[1,20,1,0],[5,1,0,2],[5,12,0,0]]) {
        const ctx=trial({hp:0,hero:["indomitable"]})
        ctx.actor.srd.poolKeys.indomitable="indomitable"
        ctx.actor.pools.indomitable=1
        ctx.sim.rollDeathSave(ctx.state,ctx.actor,throws(ctx,roll,reroll))
        assert.deepEqual([ctx.actor.currentHP,ctx.actor.deathFailures,ctx.actor.pools.indomitable,ctx.actor.resourcesUsed],
            [hp,failures,0,1])
    }
})
