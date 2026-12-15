import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {encounter,decide} from "./party-fixture.mjs"
import {makeVariant} from "../tools/party-progression.mjs"

function camp({iq=10,omit=false,x=3,change=()=>{},only=false}={}){
    const raw=JSON.parse(readFileSync(new URL("../docs/combat-five/goblins.json",import.meta.url)))
    const preset=makeVariant(raw,iq,omit?{id:"wizard",key:"light"}:null)
    const wizard=preset.combatants.find(a=>a.id==="wizard")
    wizard.initiativeBonus=100
    if(only)wizard.actions=wizard.actions.filter(a=>a.srd?.key==="light")
    change(preset,wizard)
    return encounter(preset,{wizard:[x,9],fighter:[6,7],cleric:[5,10],npc0:[15,7]},
        {partyTacticalIntelligence:iq,maxRounds:1})
}

function inspect(options,edit=()=>{}){
    const q=decide(camp(options),"wizard")
    const {state,actor,sim}=q
    const planning={}
    edit(q)
    const before=JSON.stringify([actor.position,actor.movementSpent,actor.spellSlots,actor.actionUses,state.srdZones])
    const chosen=sim.chooseAction(state,actor,{slot:"action",planning})
    assert.equal(JSON.stringify([actor.position,actor.movementSpent,actor.spellSlots,actor.actionUses,state.srdZones]),before)
    return {...q,chosen,planning}
}
function play(options={}){
    const sim=camp(options)
    const {resolveTurnAction}=sim
    const steps=[]
    sim.resolveTurnAction=function(state,a,action,...args){
        if(a.baseId!=="wizard")return resolveTurnAction.call(this,state,a,action,...args)
        const enemy=state.combatants.find(c=>c.baseId==="npc0")
        const seen=()=>state.combatants.filter(c=>["fighter","cleric"].includes(c.baseId) &&
            state.world.previewSight(c,enemy)).map(c=>c.baseId)
        const initial=seen()
        const value=resolveTurnAction.call(this,state,a,action,...args)
        steps.push({key:action.srd?.key,initial,after:seen(),spent:a.movementSpent??0,
            slot:a.spellSlots[1].value,bonus:a.bonusSpent,main:a.turnActionSpent})
        return value
    }
    const result=sim.runOnce(0)
    return {steps,result,wizard:result.party.find(a=>a.baseId==="wizard")}
}

test("a wizard who can see a goblin can step forward and light it for two allies without scouting in the preview",()=>{
    const {state,actor,chosen,npc0,fighter,cleric}=inspect()
    assert.equal(state.world.illumination(npc0),"dark")
    assert.equal(state.world.previewSight(actor,npc0),true)
    for(const hero of [fighter,cleric])assert.equal(state.world.previewSight(hero,npc0),false)
    assert.equal(chosen.srd.key,"light")
    const {steps,wizard,result}=play()
    assert.equal(steps.length,1)
    const [cast]=steps
    assert.equal(cast.key,"light")
    assert.deepEqual(cast.initial,[])
    assert.deepEqual(cast.after.sort(),["cleric","fighter"])
    assert.ok(cast.spent>0 && cast.spent<=25)
    assert.equal(cast.slot,2)
    assert.equal(cast.main,true)
    assert.notEqual(cast.bonus,true)
    assert.equal(wizard.actionUses.Light,1)
    assert.equal(wizard.actionUses.Dash,undefined)
    assert.ok(!result.events.some(e=>e.actorId==="wizard-0" && ["dash","door"].includes(e.type)))
})

test("Light already in range stays put. Omitting it and illuminating the scene leave an ordinary attack",()=>{
    const [cast]=play({x:9}).steps
    assert.equal(cast.key,"light")
    assert.equal(cast.spent,0)
    assert.deepEqual(cast.after.sort(),["cleric","fighter"])
    assert.equal(inspect({omit:true}).chosen.srd.key,"magic-missile")
    assert.equal(inspect({change:p=>p.scene.globalLight.enabled=true}).chosen.srd.key,"magic-missile")
    assert.notEqual(inspect({iq:5}).chosen?.srd?.key,"light")
})

test("no approach through a light-blocking wall, into a hazard, short on movement or to an unknown target",()=>{
    const barrier=(sight,light)=>({id:"glass",c:[12,0,12,15],levels:[],sight,light,
        sound:0,move:20,door:0,ds:0,dir:0})
    const wall=(s,l)=>p=>p.scene.walls.push(barrier(s,l))
    for(const edit of [
        q=>q.state.world.hazards.push({contains:p=>p.x>4}),
        q=>q.actor.movementSpent=20,
        q=>q.actor.srdHold={target:q.fighter},
        q=>q.state.turn.direction={entry:{}}
    ]){
        assert.notEqual(inspect({},edit).chosen?.srd?.key,"light",String(edit))
    }
    assert.notEqual(inspect({change:wall(0,20)}).chosen?.srd?.key,"light")
    for(const change of [wall(20,20),(_,a)=>a.senses.darkvision=0]){
        const {actor,state,npc0,chosen}=inspect({change})
        assert.equal(state.world.previewSight(actor,npc0),false)
        assert.notEqual(chosen?.srd?.key,"light")
    }
})

test("the forecast never scouts through fog or magical darkness, spends hidden knowledge or recasts on an obscured target",()=>{
    for(const block of ["fog","darkness","hidden","melee","dead","spent","allyBlocked"]){
        const {chosen,planning}=inspect({},({actor,state,fighter,cleric,npc0})=>{
            if(block==="hidden")npc0.hidden=true
            if(block==="dead")fighter.currentHP=cleric.currentHP=0
            if(block==="melee")npc0.position={...actor.position,x:4}
            if(block==="spent")actor.movementSpent=25
            if(block==="allyBlocked"){
                fighter.hidden=true
                cleric.senses.darkvision=60
            }
            if(block==="fog" || block==="darkness")
                state.world.setZones([{id:"obscured",kind:block,position:{...npc0.position},radius:10}])
        })
        assert.notEqual(chosen?.srd?.key,"light",block)
        assert.ok(![...(planning.declarations?.values()??[])].some(e=>e.lightWalk),block)
    }
})

test("an interrupted approach never blindly pays for the original Light plan",()=>{
    const sim=camp()
    const original=sim.chooseAction
    let blocked=0
    sim.chooseAction=function(state,a,o){
        const action=original.call(this,state,a,o)
        if(a.baseId==="wizard" && o?.planning?.declarations?.get(action)?.lightWalk){
            blocked++
            a.movementSpent=25
        }
        return action
    }
    const result=sim.runOnce(0)
    assert.equal(blocked,1)
    const wizard=result.party.find(a=>a.baseId==="wizard")
    assert.equal(wizard.actionUses.Light,undefined)
    assert.equal(wizard.actionUses.Dash,undefined)
    assert.equal(wizard.actionUses["Magic Missile"],1)
})
