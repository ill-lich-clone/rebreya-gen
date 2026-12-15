import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {resolveSrdAction,srdActionScore,srdEvent} from "../../scripts/srd/effects.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {takeTurnSight} from "../../scripts/combat/scene-combat.mjs"
import {check,item,owner} from "./device-fixture.mjs"

const key="thaumaturgy",voice="thaumaturgy-voice"
const position=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const gate={id:"gate",c:[200,0,200,1200],move:20,sight:20,sound:20,light:20,door:1,ds:0}
const flame=id=>({id,x:350,y:250,config:{bright:5,dim:15,animation:{type:"torch"}}})
const summon={manifestation:"voice",warnAllies:true}

function scene({x=19,walls=[],lights=[],spells=[],enemy=[],real=false}={}){
    const reserve=fighter("reserve","enemy",[],{position:position(x,3)})
    reserve.conditions.push({id:"blinded"})
    const c=verticalScene([key,...spells],{extra:[reserve],x:3,walls,lights,enemy})
    const {state,actor,target,sim}=c
    state.options.showDebugRun=true
    actor.team="enemy"
    target.team="party"
    reserve.engaged=reserve.participated=false
    if(real){
        const doc=item(key,"spells")
        const data=owner([doc],"cleric")
        c.action=data.actions.find(a=>a.srd?.key===key)
        actor.actions=[c.action]
    }
    const prev={...c.action.srd}
    const cast=(args={},a=c.action)=>{
        if (a===c.action) a.srd={...prev,...args}
        return sim.resolveTurnAction(state,actor,a,c.roller,c.roundStats)
    }
    const next=()=>{
        ++state.srdTurn
        ++state.round
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=actor.bonusSpent=false
        actor.turnSpellCast={}
        srdEvent(c,"start")
    }
    return {...c,reserve,cast,next,events:type=>(state.events??[]).filter(e=>e.type===type)}
}

check("a 2014 Thaumaturgy rally reaches the reserve beyond 60 feet, without broadcasting the foe's position",()=>{
    const c=scene({real:true})
    const {state,actor,reserve,events,sim}=c
    const original=structuredClone(state.scene)
    takeTurnSight(sim,state,actor)
    assert.equal(events("alert").length,1)
    assert.ok(!reserve.engaged && actor.alerted)
    assert.ok(c.cast(summon))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent && !actor.resourcesUsed)
    assert.equal(effect(actor,voice)?.remaining,10)
    assert.ok(reserve.engaged && reserve.rally?.alert && !reserve.memory.size)
    assert.equal(reserve.rally.remaining,165)
    assert.equal(events("join").length,1)
    assert.equal(events("alert").at(-1).feet,180)
    c.next()
    takeTurnSight(sim,state,actor)
    assert.equal(events("alert").length,2)
    assert.deepEqual(state.scene,original)
})

check("only the caster's voice is amplified, never a remote noise or an explicitly quiet spell",()=>{
    const c=scene()
    const {actor,reserve,state,sim}=c
    assert.ok(c.cast({manifestation:"voice"}))
    assert.ok(!reserve.engaged)
    sim.spellSound(state,actor,c.action,position(2),60)
    sim.observeSpell(state,actor,{type:"srd",srd:{vocal:false}})
    assert.ok(!reserve.engaged)
    sim.observeSpell(state,actor,{type:"srd",srd:{vocal:true}})
    assert.ok(reserve.engaged && !reserve.rally.alert)
    reserve.engaged=false
    for(let n=0;n<9;n++) c.next()
    assert.equal(effect(actor,voice).remaining,1)
    c.next()
    sim.observeSpell(state,actor,{type:"srd",srd:{vocal:true}})
    assert.ok(!reserve.engaged && !effect(actor,voice))
})

check("voices cannot cross a closed sound wall, a different level, deafness or 180 feet",()=>{
    for(const reason of ["wall","level","deaf","far","edge"]){
        const c=scene({walls:reason==="wall"?[{...gate,c:[900,0,900,1200],door:0,move:0,sight:0}]:[]})
        if (reason==="level") c.reserve.position.levelId="other"
        if (reason==="deaf") c.reserve.conditions.push({id:"deafened"})
        if (reason==="far" || reason==="edge") c.reserve.position=position(reason==="far"?38:37)
        assert.ok(c.cast(summon))
        assert.equal(c.reserve.engaged,reason==="edge",reason)
    }
    const c=scene({real:true})
    c.actor.srdSilenced=true
    assert.ok(!c.cast(summon) && !c.reserve.engaged)
    assert.equal(c.actor.actionSlotsRemaining,1)
})

check("the same voice controls are paid, cancellable and limited together with all ongoing flames",()=>{
    const c=scene({lights:["a","b","c"].map(flame)})
    const brightness=id=>({lightId:id,flameMode:"dim"})
    for(const plan of [brightness("a"),{manifestation:"voice"},brightness("b")]){
        assert.ok(c.cast(plan))
        c.next()
    }
    assert.ok(!c.cast(brightness("c")) && !c.cast(summon))
    assert.ok(c.cast({soundPoint:position(3),soundFeet:15}))
    c.next()
    const stop=effect(c.actor,voice).follow
    assert.equal(srdActionScore({...c,action:stop}),0)
    assert.ok(c.cast({},stop) && !effect(c.actor,voice))
    assert.equal(c.actor.actionSlotsRemaining,0)
    c.next()
    assert.ok(!c.cast({},stop) && c.cast(brightness("c")))
    c.next()
    assert.ok(!c.cast(summon))
    assert.equal(c.actor.actionSlotsRemaining,1)
})

check("explicit adjacent shutters are legal, invalid combinations cannot fall back to an available door",()=>{
    const c=scene({walls:[gate]})
    assert.ok(!c.cast())
    assert.ok(c.cast({doorId:"gate",open:true}))
    c.next()
    assert.ok(c.cast({doorId:"gate",open:false}))
    const distant=scene({walls:[{...gate,c:[500,0,500,1200]}]})
    distant.target.position=position(7)
    for (const plan of [{...summon,soundPoint:position(1)},{...summon,doorId:"gate"},
        {...summon,lightId:"unknown"},{...summon,open:false},{manifestation:"unsupported"},
        {doorId:"gate",open:"false"},{doorId:"gate",open:0},{doorId:"gate",open:1},
        {warnAllies:true},{manifestation:"voice",warnAllies:1}]){
        assert.ok(!distant.cast(plan),JSON.stringify(plan))
        assert.ok(!distant.state.world.doors.get("gate") && !distant.reserve.engaged)
        assert.equal(distant.actor.actionSlotsRemaining,1)
    }
    for(const restrictions of [{ds:2},{door:2}]){
        const b=scene({walls:[{...gate,...restrictions}]})
        assert.ok(!b.cast({doorId:"gate",open:true}))
    }
})

check("a real AI turn calls a visible reserve only when the signal gains a listener",()=>{
    for(const reason of ["heard","hidden","unseen","deaf","close","ally","no-contact","paid"]){
        const c=scene({real:true})
        const {actor,sim,state,reserve}=c
        if (reason==="hidden") reserve.hidden=true
        if (reason==="unseen") reserve.invisible=true
        if (reason==="deaf") reserve.conditions.push({id:"deafened"})
        if (reason==="close") reserve.position=position(12,3)
        if (reason==="ally") reserve.team="party"
        if (reason==="no-contact") c.target.hidden=true
        if (reason==="paid") reserve.engaged=true
        assert.equal(srdActionScore(c)>0,reason==="heard",reason)
        if (reason!=="heard") continue
        assert.ok(!reserve.engaged)
        assert.ok(sim.playTurn(state,actor,c.roller,c.roundStats))
        assert.ok(reserve.engaged && effect(actor,voice))
        assert.equal(actor.actionSlotsRemaining,0)
        c.next()
        assert.equal(srdActionScore(c),0)
    }
})

check("an active voice extends an ordinary warning once, and is suppressed then restored at the caster",()=>{
    const c=scene()
    const {sim,state,actor,reserve}=c
    assert.ok(c.cast({manifestation:"voice"}))
    const mage=fighter("mage","enemy",["antimagic-field"],{position:position(2),engaged:true})
    state.combatants.push(mage)
    state.world.setTokens(state.combatants)
    assert.ok(resolveSrdAction({...c,actor:mage,action:mage.actions.find(a=>a.srd?.key==="antimagic-field")}))
    sim.observeSpell(state,actor,{type:"srd",srd:{vocal:true}})
    assert.ok(!reserve.engaged && actor.srdVoice)
    sim.endConcentration(state,mage,{reason:"test"})
    actor.srdSilenced=true
    takeTurnSight(sim,state,actor)
    assert.ok(!reserve.engaged && !actor.alerted)
    actor.srdSilenced=false
    takeTurnSight(sim,state,actor)
    assert.ok(reserve.engaged && reserve.rally?.alert && actor.alerted)
    takeTurnSight(sim,state,actor)
    assert.equal(c.events("alert").length,1)
})

check("countering the cast prevents its rally and dispelling an active voice removes its control",()=>{
    const c=scene({enemy:["counterspell"],real:true})
    assert.ok(c.cast(summon))
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.ok(!c.actor.srdVoice && !c.reserve.engaged && !c.events("voice").length)
    assert.equal(c.target.spellSlots[3].value,1)
    const b=scene({spells:["dispel-magic"]})
    assert.ok(b.cast({manifestation:"voice"}))
    b.next()
    const e=b.actor.srdVoice
    const dispel=b.actor.actions.find(a=>a.srd?.key==="dispel-magic")
    dispel.srd.effectId=e.id
    assert.ok(b.cast({},dispel))
    assert.ok(!b.actor.srdVoice && !b.actor.actions.includes(e.follow))
    assert.equal(b.events("voice").length,2)
})
