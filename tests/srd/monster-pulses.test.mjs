import assert from "node:assert/strict"
import {check} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {has,canRegainHP,heal,detach,effect,attach} from "../../scripts/srd/core.mjs"
import {srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {CombatantModel} from "../../scripts/combat-simulator.mjs"
import {profileFor,instantiate} from "../../scripts/srd/summon-catalog.mjs"

const screech="stunning-screech",moan="moan",word="blasphemous-word",dust="blinding-dust",channel="channel-negative-energy"
const defs=[[screech,"Vrock",20,14,0,"stunned"],[moan,"Cloaker",60,13,0,"frightened"],
    [dust,"Mummy Lord",5,16,1,"blinded"],[word,"Mummy Lord",10,16,2,"stunned"],[channel,"Mummy Lord",60,0,2,null]]
const pos=(x,y=2)=>({x,y,elevation:0,levelId:"base"})
const wall={id:"door",c:[300,0,300,1500],door:1,ds:0,move:20,sight:20,sound:20}
const friend=(id,x,y,team="party")=>fighter(id,team,[],{position:pos(x,y),engaged:true})
const attempt=async(key,options={})=>{
    const [,name]=defs.find(d=>d[0]===key)
    const c=power(await monster(name),key,{x:key===dust?2:key===word?3:4,...options})
    assert.ok(c.action,key)
    c.actor.legendaryActionsRemaining=3
    for(const t of c.state.combatants)t.engaged=true
    c.target.currentHP=50
    return c
}
const phase=(c,actor,p="end")=>srdEvent({...c,actor},p)
const end=(c,actor)=>{c.state.srdTurn++;phase(c,actor)}
const mutate=(d,k,fn)=>{
    const copy=structuredClone(d)
    const item=copy.items.find(i=>i.system.identifier===k)
    fn(item,Object.values(item.system.activities)[0],copy)
    return FoundryActorAdapter.fromActor(copy,{team:"party"})
}

for(const [key,name,radius,dc,cost,condition] of defs) {
    check(name+" "+key+" preserves its price, target and exact expiration",async()=>{
        const c=await attempt(key)
        const {actor,target,action}=c
        const original=structuredClone(c.state.scene)
        assert.equal(action.actionSlot,cost?"legendary":"action")
        if(cost)assert.equal(action.legendaryCost,cost)
        assert.equal(action.range,radius)
        if (dc) assert.equal(action.saveDC,dc)
        assert.equal(action.tags.includes("spell"),false)
        assert.ok(c.candidates().includes(target))
        assert.ok(c.score()>0)
        if(cost){
            actor.legendaryActionsRemaining=cost-1
            assert.ok(!c.use(0))
            actor.legendaryActionsRemaining=3
        }
        assert.ok(c.use(0))
        assert.equal(actor.actionSlotsRemaining,cost?1:0)
        assert.equal(actor.legendaryActionsRemaining,3-cost)
        assert.equal(actor.resourcesUsed,key===screech?1:0)
        const present=()=>condition ? !!has(target,condition) : !canRegainHP(target)
        assert.ok(present())
        phase(c,actor)
        assert.ok(present())
        end(c,key===dust?actor:target)
        assert.ok(present())
        end(c,key===dust?target:actor)
        assert.ok(!present())
        assert.deepEqual(c.state.scene,original)
        if(key===screech){c.next();assert.ok(!c.available())}
    })
    check(name+" "+key+" must have a matching 2014 source and enabled activity",async()=>{
        const d=await rawMonster(name)
        const saved=JSON.stringify(d)
        for(const patch of [
            i=>i._stats.compendiumSource="Compendium.foreign.monsterfeatures.Xwj2GPqTxngS0j2L",
            i=>i.system.source.rules="2024",
            (i,a)=>a._id="notTheSame",
            (i,a)=>a.disabled=true,
            (i,a)=>a.activation.type="bonus",
            (i,a)=>a.activation.value=3,
            (i,a,o)=>o._stats={compendiumSource:"Compendium.dnd5e.monsters.Actor.G9PENY6nw0xRxCJW"}
        ])assert.ok(!mutate(d,key,patch).actions.some(t=>t.srd?.key===key))
        const a=mutate(d,key,(i,a)=>{
            i.name="Перевод"
            a.target.template.size="35"
            if(dc)a.save.dc={calculation:"",formula:"18"}
        }).actions.find(t=>t.srd?.key===key)
        assert.ok(a)
        assert.equal(a.range,35)
        if(dc)assert.equal(a.saveDC,18)
        assert.equal(JSON.stringify(d),saved)
    })
}

check("screech distinguishes demons, an imp, a summoned nightmare, deafness and the source of silence",async()=>{
    const allies=["Dretch","Imp","Nightmare"].map((name,i)=>friend(name,3+i,4))
    const deaf=friend("deaf",2,1,"enemy"),immune=friend("immune",4,1,"enemy")
    const c=await attempt(screech,{extra:[...allies,deaf,immune]})
    Object.assign(allies[0],await monster("Dretch"),{id:"dretch",position:pos(3,4),team:"party",engaged:true})
    Object.assign(allies[1],await monster("Imp"),{id:"imp",position:pos(4,4),team:"party",engaged:true})
    Object.assign(allies[2],instantiate(CombatantModel,profileFor("nightmare"),"horse","party"),{position:pos(5,4),engaged:true})
    deaf.conditions.push({id:"deafened"})
    immune.conditionImmunities.push("stunned")
    c.actor.srdSilenced=true
    assert.ok(!c.use(0))
    assert.equal(c.actor.resourcesUsed,0)
    c.actor.srdSilenced=false
    assert.ok(c.use(0))
    assert.ok(has(c.target,"stunned") && has(allies[1],"stunned") && has(allies[2],"stunned"))
    for(const t of [allies[0],deaf,immune,c.actor])assert.ok(!has(t,"stunned"))
})

check("moan only protects a successful listener against the same cloaker for a day",async()=>{
    const aberration=friend("ab",4,3,"enemy")
    const c=await attempt(moan,{extra:[aberration]})
    aberration.srd.kind="aberration"
    assert.ok(c.use(0))
    assert.ok(!has(aberration,"frightened"))
    end(c,c.actor)
    c.next()
    assert.ok(c.use(.99))
    c.next()
    assert.ok(!c.candidates().length)
    assert.equal(c.score(),0)
    c.state.round+=14400
    assert.ok(c.candidates().includes(c.target))
})

check("two cloakers maintain independent conditions when the first expires",async()=>{
    const other=friend("other",7,2)
    const c=await attempt(moan,{extra:[other]})
    const {actor,target,state,sim,roundStats}=c
    Object.assign(other,await monster("Cloaker"),{id:"other",team:"party",position:pos(7),actionSlotsRemaining:1,engaged:true})
    assert.ok(c.use(0))
    const action=other.actions.find(a=>a.srd?.key===moan)
    assert.ok(sim.resolveTurnAction(state,other,action,dice(0),roundStats))
    assert.equal(target.conditions.filter(v=>v.id==="frightened").length,2)
    end(c,actor)
    assert.ok(has(target,"frightened"))
    end(c,other)
    assert.ok(!has(target,"frightened"))
})

check("sound crosses a blind doorway only when Foundry lets it through",async()=>{
    const open=await attempt(screech,{walls:[{...wall,sound:0}]})
    open.actor.memory.set(open.target.id,{position:open.target.position})
    assert.ok(open.use(0))
    assert.ok(has(open.target,"stunned"))
    const quiet=await attempt(screech,{walls:[{...wall,sight:0}]})
    assert.ok(!quiet.use(0))
    assert.equal(quiet.actor.resourcesUsed,0)
    const c=await attempt(dust,{walls:[{...wall,c:[200,0,200,1500],sight:0}]})
    assert.ok(!c.use(0))
    assert.equal(c.actor.legendaryActionsRemaining,3)
})

check("hidden collateral cannot influence commitment, and friendly fire lowers the AI's score",async()=>{
    const hidden=friend("hidden",4,3,"enemy")
    const c=await attempt(screech,{extra:[hidden]})
    hidden.hidden=true
    const baseline=await attempt(screech)
    assert.equal(c.score(),baseline.score())
    assert.ok(!c.candidates().includes(hidden))
    c.target.hidden=true
    assert.equal(c.score(),0)
    assert.ok(!c.candidates().length)
    c.target.hidden=false
    assert.ok(c.use(0))
    assert.ok(has(hidden,"stunned"))
    const ally=friend("cost",3,4)
    const wary=await attempt(screech,{extra:[ally]})
    assert.ok(wary.score()<baseline.score())
})

check("negative energy affects fallen creatures behind walls and leaves independent effects and temp HP alone",async()=>{
    const down=friend("down",5,4,"enemy"),healthy=friend("far",19,6)
    const c=await attempt(channel,{extra:[down,healthy],walls:[wall]})
    down.currentHP=0
    down.conditions.push({id:"unconscious"})
    c.actor.memory.set(c.target.id,{position:c.target.position})
    c.target.tempHP=14
    assert.ok(c.use())
    assert.ok(!canRegainHP(down))
    heal(c,down,20)
    assert.equal(down.currentHP,0)
    assert.ok(!canRegainHP(c.target))
    healthy.position=pos(4,5)
    assert.ok(canRegainHP(healthy))
    assert.equal(c.target.tempHP,14)
    attach({...c,action:{id:"x",srd:{key:"chill-touch"}}},c.target,{remaining:3})
    end(c,c.actor)
    assert.ok(!canRegainHP(c.target) && canRegainHP(down))
    detach(c,effect(c.target,"chill-touch"))
    assert.ok(canRegainHP(c.target))
})

for(const key of [screech,word])check(key+" is chosen in an ordinary fight and evaluates each listener once",async()=>{
    const extra=key===word ? [friend("b",1,4,"enemy"),friend("c",2,3,"enemy")] :
        [friend("b",3,4,"enemy"),friend("c",1,5,"enemy")]
    const c=await attempt(key,{extra})
    const {actor,action,state,sim,target}=c
    const listen=state.world.canHear
    let calls=0
    state.world.canHear=(...args)=>{if(args[2]===action.range)calls++;return listen(...args)}
    if(key===screech)sim.playTurn(state,actor,dice(0),c.roundStats)
    else sim.resolveLegendaryActions(state,target,dice(0),c.roundStats)
    assert.equal(actor.actionUses[action.name],1)
    assert.equal(calls,3)
    assert.ok([target,...extra].every(t=>has(t,"stunned")))
    if(key===word){
        assert.equal(actor.legendaryActionsRemaining,1)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.ok(!c.use())
    } else assert.equal(actor.actionSlotsRemaining,0)
})

check("a damaged ally and an uninjured enemy are reasons to skip negative energy",async()=>{
    const wounded=friend("wounded",2,3)
    wounded.currentHP=1
    const c=await attempt(channel,{extra:[wounded]})
    c.target.currentHP=c.target.maxHP
    assert.equal(c.score(),0)
    c.actor.actions=[c.action]
    assert.ok(!c.sim.chooseLegendaryAction(c.state,c.actor))
    wounded.position=pos(20)
    c.target.currentHP=1
    assert.equal(c.sim.chooseLegendaryAction(c.state,c.actor),c.action)
})

check("a mummy ignores another undead with its word, and magic resistance benefits other targets",async()=>{
    const undead=friend("shade",2,3,"enemy")
    const c=await attempt(word,{extra:[undead]})
    undead.srd.kind="undead"
    const score=c.score()
    c.target.srd.monster={magicResistance:true}
    assert.ok(c.score()<score)
    const roller=dice(0),roll=roller.d20.bind(roller)
    const modes=[]
    roller.d20=mode=>{modes.push(mode);return roll(mode)}
    assert.ok(c.use(roller))
    assert.ok(!has(undead,"stunned") && has(c.target,"stunned"))
    assert.equal(modes.length,1)
    assert.ok(modes[0].advantage)
})

check("antimagic prevents magical pulses at source or recipient but allows screech and moan",async()=>{
    for(const key of [word,channel,dust,moan,screech]) {
        const mage=fighter("mage","party",["antimagic-field"],{position:pos(key===dust?4:5),engaged:true})
        const c=await attempt(key,{extra:[mage]})
        mage.srd.kind="undead"
        mage.conditionImmunities.push("stunned","frightened")
        const action=mage.actions.find(a=>a.srd?.key==="antimagic-field")
        assert.ok(resolveSrdAction({...c,actor:mage,action}))
        if(key===moan || key===screech){
            assert.ok(c.use(0))
            assert.ok(has(c.target,key===moan?"frightened":"stunned"))
        }else{
            assert.ok(!c.use(0))
            mage.position=pos(2,3)
            c.sim.moved(c.state,mage,c.roller,c.roundStats,5)
            assert.ok(!c.available())
            assert.equal(c.actor.legendaryActionsRemaining,3)
        }
    }
})

check("a missing screech charge cannot become free, and a changed source cannot disguise a spell",async()=>{
    const d=await rawMonster("Vrock")
    const unpriced=mutate(d,screech,(i,a)=>a.consumption.targets=[])
    const c=power(unpriced,screech)
    assert.ok(c.use(0))
    assert.equal(c.actor.resourcesUsed,1)
    c.next()
    assert.ok(!c.available())
    for(const patch of [
        i=>i.system.uses.max="",
        (i,a)=>a.save.ability=["dex"],
        (i,a)=>a.consumption.targets.push({type:"spellSlots",value:"1"}),
        (i,a)=>a.target.template.size="0"
    ])assert.ok(!mutate(d,screech,patch).actions.some(t=>t.srd?.key===screech))
})

for(const key of [screech,moan,word,channel])check(key+" expires on its dead owner's initiative without a turn",async()=>{
    const survivor=friend("survivor",15,3)
    const c=await attempt(key,{extra:[survivor]})
    const {sim,state,actor,target,roller,roundStats}=c
    assert.ok(c.use(0))
    assert.ok(effect(target,key))
    state.options.useDeathSaves=true
    sim.applyDamage(state,target,actor,{name:"hit",type:"damage",damageType:"force",tags:[]},800,roundStats,{roller})
    assert.ok(actor.dead)
    assert.ok(!sim.getWinner(state))
    assert.ok(effect(target,key))
    end(c,survivor)
    assert.ok(effect(target,key))
    state.round++
    assert.ok(sim.getTurnOrder(state,true).includes(actor))
    const actions={...actor.actionUses}
    assert.equal(sim.runTurn(state,actor,roller,roundStats),false)
    assert.deepEqual(actor.actionUses,actions)
    assert.ok(!effect(target,key))
    assert.ok(!actor.srdDeferredTimers?.size)
})

check("remembered squares do not reveal whether a hidden enemy moved after taking Hide",async()=>{
    const c=await attempt(screech,{walls:[{...wall,sound:0}]})
    const {actor,target}=c
    actor.memory.set(target.id,{position:{...target.position}})
    target.sneaking=true
    target.sneakingFrom=new Set([actor.id])
    for (const x of [4,5]) {
        target.position=pos(x)
        assert.ok(!c.state.world.canSense(actor,target))
        assert.equal(c.score(),0)
        assert.ok(!c.candidates().length)
        assert.ok(target.sneakingFrom.has(actor.id))
    }
})

check("a crowd outside the radius causes no additional sight or sound checks when scoring",async()=>{
    const extra=Array.from({length:160},(_,i)=>friend("b"+i,8+i%14,Math.floor(i/14),"enemy"))
    const c=await attempt(screech,{extra})
    let hear=0,sense=0
    const {world}=c.state
    const h=world.canHear,s=world.canSense
    world.canHear=(...args)=>{hear++;return h(...args)}
    world.canSense=(...args)=>{sense++;return s(...args)}
    assert.equal(c.score(),(await attempt(screech)).score())
    assert.deepEqual([sense,hear],[1,1])
})
