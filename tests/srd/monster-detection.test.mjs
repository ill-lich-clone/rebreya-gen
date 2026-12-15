import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {located} from "../../scripts/combat/scene-combat.mjs"

const key="legendary-detect"
const detect=a=>a.actions.find(t=>t.srd?.key===key)
const adapt=d=>FoundryActorAdapter.fromActor(d,{team:"enemy"})
const stock=d=>d.items.find(t=>t.system?.identifier==="detect")
const point=x=>({x,y:2,elevation:0,levelId:"base"})
const after=({sim,state,actor,roller,roundStats})=>sim.resolveLegendaryActions(state,actor,roller,roundStats)
const hidden=async({natural=false,other=false,walls=[],x=6,globalLight=true}={})=>{
    const extra=[]
    if (natural) {
        const blocker=fighter("large","party",[],{position:point(3)})
        blocker.srd.sizeRank=2
        extra.push(blocker)
    }
    const second=other && fighter("other","enemy",[],{position:point(8),start:true})
    if (second) extra.push(second)
    const c=verticalScene(["cunning-action"],{x,extra,walls,globalLight})
    const {actor,target,sim,state,roller}=c
    Object.assign(target,await monster("Aboleth"),{
        id:target.id,position:target.position,memory:target.memory,engaged:true
    })
    state.initiativeOrder=undefined
    target.memory.set(actor.id,{id:actor.id,position:{...actor.position},size:{...actor.size}})
    actor.stealth=15
    if (natural) {
        actor.srd.features["naturally-stealthy"]=true
        actor.srd.sizeRank=1
    } else actor.conditions.push({id:"invisible"})
    roller.d20=()=>10
    assert.ok(sim.tryHide(state,actor,roller))
    assert.equal(actor.bonusSpent,true)
    assert.equal(state.world.canSense(target,actor),false)
    state.options.showDebugRun=true
    roller.d20=()=>16
    return {...c,second}
}

check("Detect adapts the exact legendary Perception checks on the 21 SRD creatures once each",async()=>{
    const {monsters}=await readPacks(["monsters"])
    const names=monsters.filter(stock).map(d=>d.name)
    assert.equal(names.length,21)
    for(const name of names) {
        const d=await rawMonster(name), item=stock(d)
        item.name="Локальное название"
        const a=adapt(d), [action,...rest]=a.actions.filter(t=>t.sourceId===item.id)
        assert.equal(action?.srd?.key,key,name)
        assert.equal(rest.length,0)
        assert.equal(action.name,item.name)
        assert.equal(action.actionSlot,"legendary")
        assert.equal(action.legendaryCost,1)
        assert.equal(action.executable,true)
        assert.ok(a.srd.skills.prc.total>=10)
    }
})

check("Detect rejects substituted owners, foreign sources, switches, consumption and check changes",async()=>{
    const original=await rawMonster("Aboleth")
    const alter=[
        d=>d._stats.compendiumSource="Compendium.homebrew.monsters.Actor."+d._id,
        d=>d.system.source.rules="2024", (d,i)=>i.system.source.rules="2024",
        (d,i)=>i.id=i._id="xxxxxxxxxxxxxxxx", (d,i)=>i._stats.compendiumSource="Compendium.fake",
        (d,i)=>i.system.uses.max="2", (d,i,a)=>a.disabled=true, (d,i,a)=>a._id="other",
        (d,i,a)=>a.activation.type="action", (d,i,a)=>a.activation.value=2,
        (d,i,a)=>a.check.associated=["inv"], (d,i,a)=>a.check.bonus="2",
        (d,i,a)=>a.consumption.targets.push({type:"itemUses",value:"1"}),
        (d,i,a)=>a.uses.max="1"
    ]
    for(const change of alter) {
        const d=structuredClone(original), i=stock(d)
        change(d,i,Object.values(i.system.activities)[0])
        assert.ok(!detect(adapt(d)),String(change))
    }
    const i=stock(original)
    Object.values(i.system.activities)[0].check.associated=new Set(["prc"])
    assert.ok(detect(adapt(original)))
})

check("Detect pays for a tie and a miss, never leaks the hider to the observer, only success updates hearing",async()=>{
    const c=await hidden({other:true})
    const {actor,target,sim,state,roller,second}=c, w=state.world
    const action=detect(target)
    assert.equal(sim.chooseLegendaryAction(state,target)?.srd?.key,key)
    const last=target.memory.get(actor.id)
    actor.position=point(2)
    const before=[target.actionSlotsRemaining,target.bonusSpent,target.reactionSpent]
    const points=[14,15,16]
    roller.d20=()=>points.shift()
    for(const total of [24,25,26]) {
        after(c)
        assert.equal(target.legendaryActionsRemaining,26-total)
        assert.deepEqual([target.actionSlotsRemaining,target.bonusSpent,target.reactionSpent],before)
        assert.equal(target.actionUses[action.name],total-23)
        const ev=state.events.at(-1)
        assert.equal(ev.type,"check")
        assert.equal(ev.total,total)
        assert.equal(ev.success,total>25)
        assert.equal(ev.targetId,undefined)
        assert.equal(state.events.at(-2).actionId,action.id)
        assert.equal(w.canSense(target,actor),total>25)
        assert.equal(w.canSee(target,actor),false)
        assert.equal(w.canSense(second,actor),false)
        assert.equal(actor.sneaking,true)
        assert.deepEqual(target.memory.get(actor.id).position,total>25 ? actor.position : last.position)
    }
    assert.equal(points.length,0)
    assert.equal(located(state,target,actor,attack()),true)
    assert.equal(located(state,target,actor,{...attack(),tags:["spell"]}),false)
    target.legendaryActionsRemaining=3
    assert.notEqual(sim.chooseLegendaryAction(state,target)?.srd?.key,key)
    actor.position=point(1)
    sim.moved(state,actor,roller,c.roundStats,5)
    assert.equal(w.canSense(target,actor),false)
    actor.position=point(2)
    assert.equal(w.canSense(target,actor),false)
})

check("A fresh Hide or reveal cancels the previous detection, including when standing still",async()=>{
    const c=await hidden()
    const {sim,state,actor,target,roller}=c, w=state.world
    after(c)
    assert.equal(w.canSense(target,actor),true)
    actor.bonusSpent=false
    assert.ok(sim.tryHide(state,actor,roller))
    assert.equal(w.canSense(target,actor),false)
    sim.reveal(state,actor)
    assert.equal(sim.chooseLegendaryAction(state,target),null)
})

check("Detect respects sight, sound walls, 60 ft, unusable senses, encounter and legendary gates",async()=>{
    const wall=[{c:[400,0,400,700],sight:20,sound:20,move:20}]
    for(const props of [{walls:wall},{x:16},{globalLight:false}]) {
        const c=await hidden(props)
        if (props.globalLight===false) {
            c.target.senses={}
            c.target.conditions.push({id:"deafened"})
        }
        after(c)
        assert.equal(c.target.legendaryActionsRemaining,3)
    }
    for(const change of [
        c=>c.target.memory.clear(), c=>c.actor.hidden=true, c=>c.actor.engaged=false,
        c=>c.target.srdSilenced=true, c=>c.target.conditions.push({id:"deafened"}),
        c=>c.target.conditions.push({id:"stunned"}), c=>c.target.legendaryActionsRemaining=0,
        c=>c.actor.srdIsolated=true, c=>detect(c.target).disabled=true,
        c=>c.state.world.setZones([{kind:"silence",position:point(1),radius:5}])
    ]) {
        const c=await hidden()
        change(c)
        const left=c.target.legendaryActionsRemaining
        after(c)
        assert.equal(c.target.legendaryActionsRemaining,left,String(change))
    }
    const c=await encounter("Aboleth","Detect")
    c.actor.actions=[c.action]
    assert.equal(c.sim.chooseLegendaryAction(c.state,c.actor),null)
})

check("Search uses memory only to decide, then spends even if the hider moved beyond hearing",async()=>{
    const c=await hidden()
    const {actor,target,state,sim,roller}=c
    const old=target.memory.get(actor.id)
    actor.position=point(22)
    roller.d20=()=>assert.fail("no perception channel reaches the target")
    assert.equal(sim.chooseLegendaryAction(state,target)?.srd?.key,key)
    after(c)
    assert.equal(target.legendaryActionsRemaining,2)
    assert.deepEqual(target.memory.get(actor.id).position,old.position)
    assert.equal(state.world.canSense(target,actor),false)
    assert.equal(state.events.at(-1).type,"action")
})

check("Visual search overcomes natural hiding for this observer only, a viable attack still wins",async()=>{
    const c=await hidden({natural:true,other:true})
    const {state,target,actor,second,sim}=c
    const blocker=state.combatants.find(t=>t.id==="large")
    target.actions=[detect(target),Object.assign(attack(),{actionSlot:"legendary",legendaryCost:1})]
    assert.equal(sim.chooseLegendaryAction(state,target)?.type,"attack")
    target.actions=target.actions.slice(0,1)
    target.conditions.push({id:"deafened"})
    assert.equal(state.world.canSee(target,blocker),true)
    assert.equal(state.world.canSee(second,actor),false)
    after(c)
    assert.equal(target.legendaryActionsRemaining,2)
    assert.equal(state.world.canSee(target,actor),true)
    assert.equal(state.world.canSee(second,actor),false)
    assert.equal(actor.sneaking,true)
})

check("Silent steps, personal silence and an unseen move into Silence cannot inform the choice in advance",async()=>{
    for(const change of [c=>c.actor.conditions.push({id:"silenced"}),
        c=>{c.actor.srdQuietStep=true;c.actor.srd.wards={silentSteps:true}},
        c=>{
            c.actor.position=point(11)
            c.actor.srdSilenced=true
            c.state.world.setZones([{kind:"silence",position:point(11),radius:5}])
        }]) {
        const c=await hidden()
        change(c)
        c.roller.d20=()=>assert.fail("no hearing")
        after(c)
        assert.equal(c.target.legendaryActionsRemaining,2,String(change))
        assert.equal(c.state.world.canSense(c.target,c.actor),false)
        assert.equal(c.state.events.at(-1).type,"action")
    }
})

check("The end of invisibility prevents a search only for an observer who can see the hider",async()=>{
    const c=await hidden({other:true,walls:[{c:[800,0,800,900],sight:20,move:20}]})
    const {actor,target,second,sim,state}=c
    target.actions=[detect(target)]
    assert.equal(second.engaged,true)
    second.position=point(12)
    actor.conditions=actor.conditions.filter(t=>t.id!=="invisible")
    assert.equal(state.world.canSee(target,actor),true)
    assert.equal(state.world.canSee(second,actor),false)
    assert.equal(sim.chooseLegendaryAction(state,target)?.srd?.key,undefined)
    after(c)
    assert.equal(target.legendaryActionsRemaining,3)
    assert.equal(actor.sneaking,true)
    assert.deepEqual([...actor.sneakingFrom],[second.id])
})
