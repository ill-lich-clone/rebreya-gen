import test from "node:test"
import assert from "node:assert/strict"
import { fighter,setup } from "./duel.mjs"
import { attach,effect,has,applyCondition } from "../../scripts/srd/core.mjs"
import { resolveSrdAction,srdTargets,srdEvent,srdActionScore } from "../../scripts/srd/effects.mjs"
import { captureScene } from "../../scripts/scene/capture.mjs"
import { createSceneRuntime } from "../../scripts/scene/scene.mjs"
import { FoundryActorAdapter as Adapter } from "../../scripts/foundry-actor-adapter.mjs"
import { observe,join } from "../../scripts/combat/scene-combat.mjs"

function encounter(key="banishment",kind="fiend",homePlane="abyss"){
    const ctx=setup([key])
    const {target,actor,state}=ctx
    target.srd.kind=kind
    target.srd.homePlane=homePlane
    actor.engaged=target.engaged=true
    state.srdTurn=1
    return ctx
}

function time(ctx,turns) {
    for(let i=0;i<turns;i++) {
        ctx.state.srdTurn++
        ctx.state.round++
        srdEvent(ctx,"start")
    }
}

test("2014 home plane hints on the scene and Actor survive capture without editing the documents",()=>{
    const actor={id:"spirit",name:"Дух",type:"npc",flags:{"rebreya-gen":{homePlane:" fae "}},
        system:{attributes:{hp:{value:20,max:20}},details:{type:{value:"fey"}}},items:[]}
    const scene={id:"p",width:900,height:900,grid:{type:1,size:100,distance:5,units:"ft"},flags:{"rebreya-gen":{plane:" FaE "}}}
    const before=structuredClone([actor,scene])
    assert.equal(captureScene(scene).plane,"fae")
    assert.equal(Adapter.fromActor(actor,{team:"enemy"}).cloneForRun().srd.homePlane,"fae")
    assert.deepEqual([actor,scene],before)
})

test("banishing a local creature incapacitates it and releases it after ten turns",()=>{
    for(const plane of ["material",""]){
        const ctx=encounter("banishment","fiend",plane)
        assert.ok(resolveSrdAction(ctx))
        assert.ok(has(ctx.target,"incapacitated"))
        assert.equal(ctx.sim.getWinner(ctx.state),null)
        time(ctx,10)
        assert.ok(!ctx.target.srdIsolated && !ctx.target.srdBanished)
        assert.ok(!has(ctx.target,"incapacitated"))
        assert.ok(ctx.target.engaged)
    }
})

test("a visitor returns on early loss of concentration but stays home after a full minute",()=>{
    for(const turns of [0,9,10]) {
        const ctx=encounter()
        const {target,state,sim,actor}=ctx
        target.conditionImmunities=["incapacitated"]
        assert.ok(resolveSrdAction(ctx))
        assert.equal(target.srdIsolated,true)
        assert.ok(!has(target,"incapacitated"))
        time(ctx,turns)
        if(turns<10) sim.endConcentration(state,actor,{reason:"test"})
        assert.equal(!!target.srdIsolated,turns===10)
        assert.equal(!!target.srdBanished,turns===10)
        assert.equal(target.engaged,turns<10)
        assert.equal(sim.getWinner(state),turns===10?"party":null)
        assert.equal(actor.kills,0)
        assert.equal(target.currentHP,120)
    }
})

test("upcast Banishment returns local targets and permanently dismisses only visitors",()=>{
    const ctx=encounter()
    const local=fighter("friend","enemy",[],{position:{x:2,y:2}})
    ctx.state.combatants.push(local)
    ctx.actor.spellSlots[4].value=0
    assert.ok(resolveSrdAction(ctx))
    assert.ok(ctx.target.srdIsolated && local.srdIsolated)
    time(ctx,10)
    assert.equal(ctx.target.srdBanished,true)
    assert.ok(!local.srdIsolated)
    assert.equal(ctx.sim.getWinner(ctx.state),null)
})

test("Divine Word requires sight and hearing, and has no hit point limit on an eligible visitor",()=>{
    for(const [kind,plane,condition,ok] of [
        ["elemental","fire","",true],["celestial","sky","",true],["fiend","hell","",true],["fey","fae","",true],
        ["aberration","abyss","",false],["undead","shadow","",false],["fiend","material","",false],
        ["fiend","hell","deafened",false],["fiend","hell","blinded",false]
    ]){
        const ctx=encounter("divine-word",kind,plane)
        const {actor,target}=ctx
        if (condition) (condition==="blinded"?actor:target).conditions=[{id:condition}]
        assert.equal(resolveSrdAction(ctx),ok,kind+" "+plane+" "+condition)
        assert.equal(!!target.srdBanished,ok)
        assert.equal(!!target.srdIsolated,ok)
        assert.equal(actor.spellSlots[7].value,ok?1:2)
    }
})

test("Divine Word uses the exact hit point bands and one saving throw per target",()=>{
    for(const [hp,duration,ids] of [[50,10,["deafened"]],[40,100,["deafened","blinded"]],[30,600,["deafened","blinded","stunned"]],[20,0,[]]]) {
        const ctx=encounter("divine-word","humanoid","material")
        ctx.target.currentHP=hp
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.target.dead,hp===20)
        assert.equal(effect(ctx.target,"divine-word")?.remaining ?? 0,duration)
        for(const id of ids) assert.ok(has(ctx.target,id),id)
    }
    const ctx=encounter("divine-word")
    ctx.target.currentHP=15
    ctx.target.saveBonuses.cha=30
    assert.ok(resolveSrdAction(ctx))
    assert.ok(ctx.target.engaged && !ctx.target.dead)
})

test("a creature sent away cannot join as a reinforcement, emit light or block the map",()=>{
    const ctx=encounter("plane-shift")
    const {actor,target,state,sim}=ctx
    target.AC=5
    state.scene=captureScene({id:"g",width:1200,height:900,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true}}})
    state.world=createSceneRuntime(state.scene)
    state.world.setTokens(state.combatants)
    assert.ok(resolveSrdAction(ctx))
    assert.ok(target.srdBanished && target.srdIsolated)
    observe(sim,state,actor,100,true)
    join(sim,state,target,"сигнал")
    assert.equal(target.engaged,false)
    assert.equal(state.world.canSee(actor,target),false)
    assert.equal(sim.getWinner(state),"party")
    sim.applyDamage(state,actor,target,{name:"тест"},20,ctx.roundStats,{roller:ctx.roller})
    assert.equal(target.currentHP,120)
})

function dismissal(kind,plane){
    const ctx=encounter("dispel-evil-and-good",kind,plane)
    assert.ok(resolveSrdAction(ctx))
    ctx.actor.actionSlotsRemaining=1
    ctx.state.srdTurn++
    return {...ctx,action:ctx.actor.actions.find(a=>a.srd?.follow)}
}

test("Dispel Evil and Good dismissal requires a melee hit, a failed save and a different home plane",()=>{
    for(const [ac,bonus,expected] of [[10,0,true],[30,0,false],[10,30,false]]){
        const ctx=dismissal("undead","shadow")
        assert.ok(ctx.action)
        ctx.target.AC=ac
        ctx.target.saveBonuses.cha=bonus
        assert.ok(resolveSrdAction(ctx))
        assert.equal(!!ctx.target.srdBanished,expected)
        assert.equal(ctx.actor.spellSlots[5].value,1)
        assert.equal(ctx.actor.actionSlotsRemaining,0)
        assert.equal(ctx.actor.concentration,null)
        assert.ok(!ctx.actor.actions.includes(ctx.action))
    }
    for(const [kind,plane] of [["aberration","beyond"],["fiend","material"]]){
        const ctx=dismissal(kind,plane)
        assert.deepEqual(srdTargets(ctx),[])
    }
})

test("breaking enchantment frees a dominated ally by touch and leaves unrelated conditions intact",()=>{
    const ctx=dismissal("fiend","material")
    const ally=fighter("ally","party",[],{position:{x:2,y:2}})
    ctx.state.combatants.push(ally)
    const captor={...ctx,actor:ctx.target,action:{id:"dom",tags:["spell"],srd:{key:"dominate-person"}}}
    assert.ok(applyCondition(captor,ally,"charmed"))
    attach(captor,ally,{condition:"charmed",team:"party"})
    ally.team="enemy"
    ally.conditions.push({id:"prone"})
    assert.ok(ctx.action && resolveSrdAction(ctx))
    assert.equal(ally.team,"party")
    assert.ok(has(ally,"prone") && !has(ally,"charmed"))
    assert.ok(!effect(ally,"dominate-person"))
    assert.equal(ctx.actor.spellSlots[5].value,1)
})

test("AI Banishment preserves a local duel, a direct cast still works",()=>{
    const ctx=encounter("banishment","humanoid","material")
    const {state,target,actor}=ctx
    const other=fighter("other","enemy")
    state.combatants.push(other)
    for(const flag of [{hidden:true},{engaged:false},{dead:true},{currentHP:0},{srdIsolated:true},
        {team:"neutral"},{invisible:true},{excluded:true}]) {
        const copy={...other}
        Object.assign(other,flag)
        assert.equal(srdActionScore(ctx),0,JSON.stringify(flag))
        Object.assign(other,copy)
        for(const k of Object.keys(flag)) if(!(k in copy)) delete other[k]
    }
    state.combatants.pop()
    target.position={x:20,y:1}
    assert.equal(srdTargets(ctx).length,0)
    assert.equal(srdActionScore(ctx),0,"avoid approaching just for a pointless Banishment")
    target.srd.homePlane="abyss"
    assert.ok(srdActionScore(ctx)>0)
    target.srd.homePlane="material"
    target.position={x:2,y:1}
    assert.equal(srdActionScore(ctx),0)
    assert.equal(actor.spellSlots[4].value,2)
    assert.deepEqual(srdTargets(ctx),[target])
    assert.ok(resolveSrdAction(ctx))
    assert.ok(target.srdIsolated)
    assert.equal(actor.spellSlots[4].value,1)
})

test("AI Banishment counts actual upcast targets, known threats and opportunities to help",()=>{
    const ctx=encounter("banishment","humanoid","material")
    const {state,target,actor}=ctx
    const other=fighter("other","enemy",[],{position:{x:3,y:1}})
    state.combatants.push(other)
    assert.ok(srdActionScore(ctx)>0)
    actor.spellSlots[4].value=0
    assert.equal(srdActionScore(ctx),0,"both local targets would return")
    other.position={x:20,y:1}
    assert.ok(srdActionScore(ctx)>0,"the visible distant foe could still fight")
    other.position={x:3,y:1}
    other.srd.homePlane="feywild"
    assert.ok(srdActionScore(ctx)>0)
    state.combatants.pop()
    target.concentration={id:"web"}
    assert.ok(srdActionScore(ctx)>0)
    target.conditionImmunities.push("incapacitated")
    assert.equal(srdActionScore(ctx),0)
    target.concentration=null
    const fallen=fighter("fallen","party")
    Object.assign(fallen,{lifeState:"unstable",currentHP:0,engaged:true})
    state.combatants.push(fallen)
    assert.ok(srdActionScore(ctx)>0)
    fallen.lifeState="stable"
    assert.equal(srdActionScore(ctx),0)
    fallen.lifeState="unstable"
    fallen.hidden=true
    assert.equal(srdActionScore(ctx),0)
    assert.equal(state.srdSerial,undefined)
})

test("caster drops a temporary Banishment when no other known threat or rescue remains, then takes its action",()=>{
    for (const local of ["material",""]) {
        const ctx=encounter("banishment","elemental",local)
        const {actor,target,sim,state,roller,roundStats}=ctx
        const other=fighter("other","enemy",[],{position:{x:4,y:2},engaged:true})
        state.combatants.push(other)
        assert.ok(resolveSrdAction(ctx) && target.srdIsolated)
        actor.actions=fighter("different","party",["magic-missile"]).actions
        state.round++
        sim.runTurn(state,actor,roller,roundStats)
        assert.ok(actor.concentration && target.srdIsolated)
        other.dead=true
        other.currentHP=0
        const unknown=fighter("hidden","enemy",[],{position:{x:6,y:1},engaged:false,hidden:true})
        unknown.engaged=false
        state.combatants.push(unknown)
        state.round++
        const hp=target.currentHP
        sim.runTurn(state,actor,roller,roundStats)
        assert.ok(!actor.concentration && !target.srdIsolated)
        assert.ok(target.currentHP<hp)
        assert.equal(actor.spellSlots[4].value,1)
        assert.equal(unknown.engaged,false)
    }
})
test("a dying ally or a visitor in an upcast Banishment keeps concentration worthwhile",()=>{
    for (const visitor of [false,true]) {
        const ctx=encounter("banishment","fiend",visitor?"abyss":"material")
        const {state,actor,sim,target,roller,roundStats}=ctx
        const other=fighter("second","enemy",[],{position:{x:2,y:2},engaged:true})
        state.combatants.push(other)
        actor.spellSlots[4].value=0
        assert.ok(resolveSrdAction(ctx))
        const ally=fighter("friend","party",[],{position:{x:1,y:2},engaged:true})
        if (!visitor) {
            Object.assign(ally,{currentHP:0,lifeState:"unstable"})
            state.combatants.push(ally)
        }
        actor.actions=[]
        state.round++
        sim.runTurn(state,actor,roller,roundStats)
        assert.ok(actor.concentration && other.srdIsolated && target.srdIsolated)
        if(!visitor) {
            ally.lifeState="stable"
            state.round++
            sim.runTurn(state,actor,roller,roundStats)
            assert.ok(!actor.concentration && !other.srdIsolated && !target.srdIsolated)
        }
    }
})

test("with death saves off an old unconscious ally cannot stall the last enemy when nobody can heal",()=>{
    for (const spell of ["","healing-word","aid","existing-aid"]) {
        const aid=spell==="healing-word" || spell==="aid"
        const ctx=encounter("banishment","undead","")
        const {state,actor,sim,target,roller,roundStats}=ctx
        const down=fighter("down","party",[],{position:{x:1,y:3}})
        Object.assign(down,{currentHP:0,engaged:true,lifeState:"unstable",firstDropRound:1})
        state.options.useDeathSaves=false
        state.combatants.push(down)
        if (spell) {
            const helper=fighter("helper","party",[spell==="existing-aid"?"aid":spell],{position:{x:3,y:2}})
            state.combatants.push(helper)
            if (spell==="existing-aid") {
                const cast={...ctx,actor:helper,action:helper.actions.find(a=>a.srd?.key==="aid"),key:"aid"}
                attach(cast,down,{key:"aid",remaining:60})
                assert.ok(effect(down,"aid") && !srdTargets(cast,{ignoreRange:true}).includes(down))
            }
        }
        assert.ok(resolveSrdAction(ctx))
        actor.actions=[]
        state.round++
        sim.runTurn(state,actor,roller,roundStats)
        assert.equal(!!target.srdIsolated,aid,spell)
        if (!aid) {
            actor.actionSlotsRemaining=1
            actor.actions=[ctx.action]
            assert.equal(srdActionScore(ctx),0,"do not cast the same pointless spell immediately after releasing it")
        }
        assert.equal(down.lifeState,"unstable")
        assert.equal(down.currentHP,0)
    }
})

test("an ally already at zero in the input has no recovery clock when death saves are off",()=>{
    const ctx=encounter("banishment","undead","")
    const {actor,state,target,sim,roller,roundStats}=ctx
    state.options.useDeathSaves=false
    const fallen=fighter("ally","party",[],{currentHP:0,position:{x:1,y:2}}).cloneForRun()
    fallen.engaged=true
    state.combatants.push(fallen)
    assert.equal(fallen.firstDropRound,0)
    assert.ok(fallen.fellToZero && fallen.lifeState==="unstable")
    assert.equal(srdActionScore(ctx),0)
    assert.ok(resolveSrdAction(ctx))
    actor.actions=[]
    state.round++
    sim.runTurn(state,actor,roller,roundStats)
    assert.ok(!actor.concentration && !target.srdIsolated)
})

for (const mode of ["exhausted","clear","glass","spent","empty"]) {
    test("Banishment checks a real next-turn rescue without spending the healer's turn: "+mode,()=>{
        const ctx=encounter("banishment","undead","")
        const {state,sim}=ctx
        state.round=2
        state.options.useDeathSaves=false
        const fallen=fighter("down","party",[],{currentHP:0,engaged:true,firstDropRound:1,position:{x:1,y:4}})
        const bonus=mode==="spent" || mode==="empty"
        const helper=fighter("medic","party",[bonus?"healing-word":"cure-wounds"],{position:{x:4,y:4},engaged:true,speed:30})
        if (mode==="exhausted") helper.conditions.push({id:"exhaustion",level:5})
        if (bonus) helper.bonusSpent=true
        if (mode==="empty") for (const slot of Object.values(helper.spellSlots)) slot.value=0
        state.combatants.push(fallen,helper)
        const walls=mode==="glass" ? [{id:"glass",c:[300,0,300,900],door:0,move:1,sight:0,light:0}] : []
        state.scene=captureScene({id:"rescue",width:1200,height:900,grid:{type:1,size:100,distance:5,units:"ft"},
            walls,environment:{globalLight:{enabled:true,bright:true}}})
        state.world=createSceneRuntime(state.scene)
        state.world.setTokens(state.combatants)
        assert.ok(state.world.canSee(helper,fallen))
        assert.ok(state.world.canSee(ctx.actor,helper))
        const before=JSON.stringify(helper)
        const expected=mode==="clear" || mode==="spent"
        assert.equal(sim.helpAvailable(ctx,fallen),expected)
        assert.equal(srdActionScore(ctx)>0,expected)
        assert.equal(JSON.stringify(helper),before)
    })
}
