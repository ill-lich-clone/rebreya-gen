import assert from "node:assert/strict"
import { captureScene } from "../../scripts/scene/scene.mjs"
import { startEncounter } from "../../scripts/combat/scene-combat.mjs"
import { item as feature, fighter } from "./duel.mjs"
import { check, item, owner, trial, monster } from "./device-fixture.mjs"

function sorcerer(keys,metas,others=[],extras=[]) {
    const actor=owner([...keys.map(k=>item(k,"spells")),...metas.map(k=>feature(k+"-spell")),
        feature("font-of-magic",{uses:{max:10}}),...extras],"sorcerer")
    const enemy=monster("enemy","humanoid")
    const ctx=trial(actor,enemy,...others)
    actor.spellSlots=Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,{max:2,value:2}]))
    actor.turnSpellCast={}
    actor.actionSlotsRemaining=1
    const find=(key,meta)=>actor.actions.find(a=>a.srd?.key===key && a.srd?.metamagic===(meta && meta+"-spell"))
    const cast=action=>ctx.sim.resolveTurnAction(ctx.state,actor,action,ctx.roller,ctx.roundStats)
    return {...ctx,enemy,find,cast,pool:actor.srd.poolKeys["font-of-magic"]}
}

check("Bless, Quickened Bless and a blessing bead are separate choices with separate prices",()=>{
    const necklace=item("necklace-of-prayer-beads")
    necklace.system.activities.JEZSgGmMUnJjLZnY.uses.max="1"
    const ctx=sorcerer(["bless","sacred-flame","cure-wounds"],["quickened"],[],[necklace,{type:"class",system:{identifier:"cleric",levels:1}}])
    const {actor,find,pool,cast}=ctx
    const ordinary=find("bless"),fast=find("bless","quickened")
    const bead=actor.actions.find(a=>a.srd?.device && a.srd.key==="bless")
    assert.ok(fast)
    assert.equal(ordinary.actionSlot,"action")
    assert.equal(fast.actionSlot,"bonus")
    assert.equal(bead.actionSlot,"bonus")
    assert.ok(!actor.actions.some(a=>a.srd?.device && a.srd?.metamagic==="quickened-spell" && a.srd.key==="bless"))
    assert.equal(cast(fast),true)
    assert.equal(actor.pools[pool],8)
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.ok(actor.bonusSpent)
    assert.equal(actor.pools[bead.costs[0].key] ?? bead.costs[0].remaining,1)
    assert.ok(actor.activeEffects.some(e=>e.kind==="bless"))
    assert.equal(cast(find("cure-wounds")),false)
    assert.equal(cast(find("sacred-flame")),true)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!ordinary.srd.metamagic)
})

check("a countered Quickened engine spell is paid once and forbids Counterspell on that turn",()=>{
    const foe=fighter("counter","enemy",["counterspell"])
    const {find,actor,cast,pool}=sorcerer(["bless","counterspell"],["quickened"],[foe])
    assert.ok(cast(find("bless","quickened")))
    assert.equal(actor.reactionAvailable,true)
    assert.equal(foe.reactionAvailable,false)
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(actor.spellSlots[3].value,2)
    assert.equal(actor.pools[pool],8)
    assert.ok(!actor.activeEffects.some(e=>e.kind==="bless"))
})

check("a Distant touch and an Extended ten-minute effect use their real ranges and durations",()=>{
    const ally=fighter("ally","party",[],{position:{x:5,y:0}})
    const {actor,find,cast,pool,sim,state}=sorcerer(["greater-invisibility","shield-of-faith","misty-step"],["extended","distant","quickened"],[ally])
    const normal=find("greater-invisibility"),far=find("greater-invisibility","distant")
    assert.ok(far)
    assert.equal(far.range,30)
    assert.equal(sim.canTarget(state,actor,ally,normal),false)
    assert.equal(sim.canTarget(state,actor,ally,far),true)
    assert.ok(!find("misty-step","distant"))
    assert.ok(!find("misty-step","quickened"))
    assert.ok(cast(find("shield-of-faith","extended")))
    assert.equal([actor,ally].flatMap(t=>t.activeEffects).find(e=>e.kind==="shield-of-faith").remainingRounds,200)
    assert.equal(actor.pools[pool],9)
})

check("Twinned Haste shares concentration, requires two legal targets and pays the actual upcast level",()=>{
    for (const withAlly of [false,true]) {
        const ally=fighter("ally","party")
        const {actor,pool,find,cast,sim,state}=sorcerer(["haste","bless"],["twinned"],withAlly?[ally]:[])
        const twin=find("haste","twinned")
        assert.ok(twin)
        assert.ok(!find("bless","twinned"))
        actor.spellSlots[3].value=0
        assert.equal(cast(twin),withAlly)
        assert.equal(actor.pools[pool],withAlly?6:10)
        assert.equal(actor.spellSlots[4].value,withAlly?1:2)
        if (!withAlly) continue
        for (const t of [actor,ally]) assert.equal(t.activeEffects.find(e=>e.kind==="haste").concentrationId,actor.concentration.id)
        sim.endConcentration(state,actor,{reason:"test"})
        for (const t of [actor,ally]) assert.ok(!t.activeEffects.some(e=>e.kind==="haste"))
    }
})

check("Subtle Shield in Silence and Subtle Bless with material components keep different counterplay",()=>{
    const foe=fighter("counter","enemy",["counterspell"])
    const {actor,find,cast,sim,state,pool,roller,roundStats}=sorcerer(["bless","shield"],["subtle"],[foe])
    actor.srdSilenced=true
    assert.equal(sim.isActionAvailable(find("bless"),state.options,actor),false)
    assert.ok(sim.tryShieldReaction(state,actor,actor.AC+1,roller,roundStats))
    assert.equal(actor.pools[pool],9)
    assert.equal(foe.reactionAvailable,true)
    assert.ok(cast(find("bless","subtle")))
    assert.equal(actor.pools[pool],8)
    assert.equal(foe.reactionAvailable,false)
    assert.ok(!actor.activeEffects.some(e=>e.kind==="bless"))
})

check("a wizard without metamagic cannot use a quickened engine spell",()=>{
    const actor=owner([item("bless","spells"),feature("quickened-spell")],"wizard")
    assert.deepEqual(actor.actions.filter(a=>a.srd?.key==="bless").map(a=>a.actionSlot),["action"])
})

check("Twin does not duplicate a spell that can target objects. It handles single-creature power and support spells",()=>{
    const other=monster("other","humanoid")
    const {actor,enemy,find,cast,pool}=sorcerer(["disintegrate","enlarge-reduce","fire-bolt","power-word-kill",
        "lesser-restoration","spider-climb","ray-of-enfeeblement","true-polymorph","magic-weapon"],["twinned"],[other])
    for(const key of ["disintegrate","enlarge-reduce","fire-bolt","true-polymorph","magic-weapon"]) assert.ok(!find(key,"twinned"),key)
    for(const key of ["power-word-kill","lesser-restoration","spider-climb","ray-of-enfeeblement"]) assert.ok(find(key,"twinned"),key)
    assert.ok(cast(find("power-word-kill","twinned")))
    assert.ok(enemy.dead && other.dead)
    assert.equal(actor.pools[pool],1)
})

check("Quickened and Empowered casting from a scalable wand retain both activation and metamagic costs",()=>{
    for(const meta of ["quickened","empowered"]) {
        const wand=item("wand-of-fireballs")
        const {actor,pool,enemy,cast,find,roller}=sorcerer([],[meta],[],[wand])
        const choice=find("fireball",meta)
        assert.ok(choice)
        const cost=choice.costs[0]
        enemy.maxHP=enemy.currentHP=enemy.baseMaxHP=35
        enemy.position={x:9,y:0}
        roller.die=()=>1
        assert.ok(cast(choice))
        assert.equal(actor.pools[cost.key],4)
        assert.equal(actor.pools[pool],meta==="quickened"?8:9)
        assert.equal(actor.spellSlots[3].value,2)
        assert.equal(wand.system.uses.spent,0)
        assert.equal(choice.costs[0].cost,1)
    }
})

check("a minute casting keeps its original time and pays Extended only once for the whole spell",()=>{
    const {actor,pool,find,cast,state}=sorcerer(["regenerate"],["extended","quickened"])
    actor.currentHP=5
    assert.ok(!find("regenerate","quickened"))
    const choice=find("regenerate","extended")
    assert.ok(choice)
    for(let round=1;round<=10;round++) {
        state.round=round
        actor.actionSlotsRemaining=1
        actor.turnSpellCast={}
        assert.ok(cast(choice))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.spellSlots[7].value,round<10?2:1)
        assert.equal(actor.pools[pool],round<10?10:9)
    }
    assert.equal(actor.srdEffects.find(e=>e.key==="regenerate").remaining,1200)
})

check("a delayed spell with two linked targets stays one cast, including its recast limit",()=>{
    const ally=fighter("friend","party")
    const {find,actor,pool,cast,state}=sorcerer(["foresight"],["twinned"],[ally])
    const choice=find("foresight","twinned")
    assert.ok(choice)
    for(let round=1;round<=10;round++) {
        state.round=round
        actor.actionSlotsRemaining=1
        actor.turnSpellCast={}
        assert.ok(cast(choice))
    }
    assert.equal(actor.pools[pool],1)
    assert.ok(actor.srdEffects.some(e=>e.key==="foresight"))
    assert.ok(ally.srdEffects.some(e=>e.key==="foresight"))
    assert.equal(actor.spellSlots[9].value,1)
})

check("Subtle requires a real component, and unrelated sources cannot gain extra activation modes",()=>{
    const {find}=sorcerer(["counterspell","feather-fall","hellish-rebuke","flame-blade","gust-of-wind","chain-lightning"],
        ["quickened","distant","subtle","twinned","heightened"])
    for(const k of ["counterspell","feather-fall","hellish-rebuke"]) {
        assert.ok(!find(k,"quickened"))
        assert.ok(find(k,"subtle"),k)
    }
    for(const k of ["counterspell","hellish-rebuke","flame-blade","gust-of-wind"]) assert.ok(!find(k,"distant"),k)
    assert.ok(find("feather-fall","distant"))
    assert.ok(find("hellish-rebuke","heightened"))
    assert.ok(!find("chain-lightning","twinned"))
})

check("a subtle beneficial spell cannot alert a listener by chanting, a loud thunderwave still can",()=>{
    for(const [key,meta,audible] of [["bless","subtle",false],["bless",undefined,true],["thunderwave","subtle",true]]) {
        const listener=monster("watch","humanoid")
        listener.position.x=9
        const {find,cast,state,enemy,actor,sim}=sorcerer([key],["subtle"],[listener])
        enemy.start=true
        listener.start=false
        state.scene=captureScene({width:2400,height:1600,grid:{type:1,size:100,distance:5,units:"ft"},
            walls:[{_id:"partition",c:[700,0,700,1600],move:20,light:20,sight:20,sound:0}]})
        startEncounter(sim,state,state.scene)
        assert.equal(listener.engaged,false)
        assert.equal(state.world.canSee(listener,actor),false)
        assert.equal(state.world.canHear(listener,actor,60),true)
        const action=find(key,meta)
        assert.ok(cast(action))
        assert.equal(listener.engaged,audible,key+" "+meta)
    }
})

check("innate Bless and Misty Step respect their last daily use across all casting options",()=>{
    for(const key of ["bless","misty-step"]) for (const spent of [1,0]) {
        const spell=item(key,"spells")
        spell.system.method="innate"
        spell.system.uses={max:"1",spent}
        const actor=owner([spell,feature("font-of-magic",{uses:{max:5}}),feature("quickened-spell"),
            feature("subtle-spell")],"sorcerer","npc")
        const {sim,state,roller,roundStats}=trial(actor,monster("foe","humanoid"))
        const list=actor.actions.filter(a=>a.srd?.key===key)
        assert.ok(list.length>=2,key)
        actor.turnSpellCast={}
        const usable=()=>list.filter(a=>sim.isActionAvailable(a,state.options,actor))
        assert.equal(usable().length,spent?0:list.length)
        if(spent) continue
        const choice=list.find(a=>a.srd.metamagic===(key==="bless"?"quickened-spell":"subtle-spell"))
        assert.equal(choice.consumesSpellSlot,false)
        assert.ok(sim.resolveTurnAction(state,actor,choice,roller,roundStats))
        actor.turnSpellCast={}
        actor.bonusSpent=false
        assert.equal(usable().length,0)
        assert.equal(actor.pools["uses:"+key],0)
        assert.equal(spell.system.uses.spent,0)
    }
})

check("the AI evaluates reachable recipients before choosing an effect and spends nothing with no legal target",()=>{
    for(const withWall of [true,false]) {
        const ally=fighter("ally","party",[],{position:{x:withWall?4:40,y:0}})
        const {sim,state,cast,actor,find,enemy,pool}=sorcerer(["haste"],["twinned"],[ally])
        if (withWall) {
            const scene=captureScene({width:2400,height:1600,grid:{type:1,size:100,distance:5,units:"ft"},
                walls:[{id:"block",c:[300,0,300,1600],move:20,light:20,sight:20,sound:20}]})
            enemy.start=true
            startEncounter(sim,state,scene)
        }
        state.options.effectActionScoreThreshold=0
        state.options.useTacticalVariance=false
        actor.actions=[find("haste","twinned"),find("haste")]
        assert.equal(sim.chooseAction(state,actor)?.id,find("haste").id)
        actor.activeEffects=[{kind:"haste",casterId:"friend",targetId:actor.id}]
        actor.concentration={id:"existing"}
        assert.equal(sim.chooseAction(state,actor)?.srd?.key,undefined)
        assert.equal(cast(find("haste")),false)
        assert.equal(actor.spellSlots[3].value,2)
        assert.equal(actor.pools[pool],10)
        assert.equal(actor.concentration.id,"existing")
    }
})

check("upcast multi-target options cannot be twinned and the ordinary spell takes its extra recipient",()=>{
    for (const key of ["enhance-ability","animal-friendship"]) {
        const ally=fighter("ally","party")
        const animal=monster("animal","beast",{int:2})
        const {actor,enemy,cast,find,sim,state}=sorcerer([key],["twinned"],[ally,animal])
        enemy.srd={...enemy.srd,kind:"beast",intelligence:2}
        enemy.saveBonuses.wis=animal.saveBonuses.wis=-10
        const base=find(key)
        assert.ok(find(key,"twinned"))
        actor.spellSlots[base.spellLevel].value=0
        assert.equal(sim.isActionAvailable(find(key,"twinned"),state.options,actor),false)
        assert.ok(cast(base))
        for (const target of key==="animal-friendship"?[enemy,animal]:[actor,ally]) {
            assert.ok(target.srdEffects?.some(e=>e.key===key),key+" "+target.id)
        }
    }
})

check("twinned forms require two eligible recipients after the Gaseous Form health filter",()=>{
    const ally=fighter("ally","party",[],{currentHP:10})
    const {actor,cast,find,pool}=sorcerer(["gaseous-form"],["twinned"],[ally])
    assert.equal(cast(find("gaseous-form","twinned")),false)
    assert.equal(actor.pools[pool],10)
    assert.equal(actor.spellSlots[3].value,2)
    assert.equal(cast(find("gaseous-form")),true)
})

check("Shield as a reaction can alert a listener through a sound-permeable partition, Subtle Shield cannot",()=>{
    for(const subtle of [false,true]){
        const listener=monster("watch","humanoid")
        listener.position.x=10
        const {state,sim,actor,enemy,roller,roundStats}=sorcerer(["shield"],["subtle"],[listener])
        enemy.start=true
        listener.start=false
        const scene=captureScene({width:2400,height:1600,grid:{type:1,size:100,distance:5,units:"ft"},
            walls:[{id:"partition",c:[700,0,700,1600],move:20,light:20,sight:20,sound:0}]})
        startEncounter(sim,state,scene)
        if (subtle) actor.actions=actor.actions.filter(a=>a.srd?.metamagic==="subtle-spell")
        assert.equal(listener.engaged,false)
        assert.ok(sim.tryShieldReaction(state,actor,actor.AC+1,roller,roundStats))
        assert.equal(listener.engaged,!subtle)
    }
})

check("Hunter's Mark uses 2014 durations at the actual slot, before applying Extended Spell's 24 hour limit",()=>{
    for(const [level,meta,turns] of [[1,null,600],[2,"extended",1200],[3,null,4800],[4,"extended",9600],[5,"extended",14400]]) {
        const {find,cast,actor}=sorcerer(["hunters-mark"],["extended"])
        for(let n=1;n<level;n++) actor.spellSlots[n].value=0
        assert.ok(cast(find("hunters-mark",meta??undefined)))
        assert.equal(actor.activeEffects.find(e=>e.kind==="hunters-mark").remainingRounds,turns)
    }
})

check("Hunter's Mark retargets only on a later turn with no new slot, counterspell, metamagic or concentration",()=>{
    const ctx=sorcerer(["hunters-mark"],["extended"],[monster("other","beast")])
    const {actor,state,sim,find,cast,roller,roundStats}=ctx
    state.srdTurn=1
    actor.spellSlots={1:{value:1,max:1}}
    assert.ok(cast(find("hunters-mark","extended")))
    const mark=()=>actor.activeEffects.find(e=>e.kind==="hunters-mark")
    const victim=state.combatants.find(t=>t.id===mark().targetId)
    const other=state.combatants.find(t=>t!==actor && t!==victim)
    const concentration=actor.concentration.id
    const cost=actor.resourcesUsed
    const pick=()=>sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})
    actor.bonusSpent=false
    actor.turnSpellCast={}
    assert.equal(pick(),null)
    sim.applyDamage(state,actor,victim,{name:"Hit"},100,roundStats,{roller})
    assert.equal(pick(),null)
    sim.expireActiveEffects(actor,state,roller)
    assert.equal(mark().remainingRounds,1199)
    state.srdTurn++
    actor.srdSilenced=true
    actor.turnSpellCast={actionLeveled:true}
    const next=pick()
    assert.ok(next)
    assert.equal(next.tags.includes("spell"),false)
    other.srdEffects=[{key:"mind-blank"}]
    assert.equal(pick(),null)
    assert.equal(cast(next),false)
    assert.equal(actor.bonusSpent,false)
    other.srdEffects=[]
    assert.ok(cast(next))
    assert.equal(mark().targetId,other.id)
    assert.equal(mark().remainingRounds,1199)
    assert.equal(actor.concentration.id,concentration)
    assert.equal(actor.resourcesUsed,cost)
    assert.equal(actor.bonusSpent,true)
    assert.equal(actor.spellSlots[1].value,0)
    assert.equal(cast(next),false)
    sim.endConcentration(state,actor)
    actor.bonusSpent=false
    assert.equal(cast(next),false)
    assert.ok(!mark())
})
check("Hunter's Mark from a living hidden foe cannot be transferred, and transfer cannot see through a closed door",()=>{
    const ctx=sorcerer(["hunters-mark"],[],[monster("other","beast")])
    const {actor,sim,state,find,cast,roller,roundStats}=ctx
    const pick=()=>sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})
    assert.ok(cast(find("hunters-mark")))
    actor.bonusSpent=false
    actor.turnSpellCast={}
    const marked=actor.activeEffects.find(e=>e.kind==="hunters-mark").targetId
    const victim=state.combatants.find(t=>t.id===marked)
    const other=state.combatants.find(t=>t!==actor && t!==victim)
    victim.hidden=true
    other.position.x=4
    const scene=captureScene({id:"gate",width:1000,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true}},walls:[{id:"door",door:1,ds:0,c:[300,0,300,500],sight:1,move:1}]})
    victim.start=other.start=true
    startEncounter(sim,state,scene)
    state.world.door("door",true,actor,state.combatants,30)
    assert.equal(pick(),null)
    state.world.door("door",false,actor,state.combatants,30)
    sim.applyDamage(state,actor,victim,{name:"Hit"},100,roundStats,{roller})
    state.srdTurn=2
    assert.equal(pick(),null)
    state.world.door("door",true,actor,state.combatants,30)
    const choice=pick()
    assert.ok(choice)
    assert.equal(choice.consumesSpellSlot,false)
})

check("Twinned Revivify needs two eligible dead creatures within reach and one actual payment",()=>{
    const dead=id=>fighter(id,"party",[],{position:{x:1,y:id==="a"?0:1},currentHP:0})
    const a=dead("a"),b=dead("b")
    const {actor,cast,pool,find}=sorcerer(["revivify"],["twinned"],[a,b])
    for(const t of [a,b]) Object.assign(t,{currentHP:0,dead:true,deathRound:1})
    const spell=find("revivify","twinned")
    assert.ok(spell)
    assert.ok(!cast(spell),"missing diamonds")
    actor.pools["materials:revivify"]=1
    b.disintegrated=true
    assert.ok(!cast(spell))
    assert.equal(actor.pools[pool],10)
    b.disintegrated=false
    assert.ok(cast(spell))
    assert.equal(actor.pools[pool],7)
    assert.equal(actor.pools["materials:revivify"],0)
    assert.equal(actor.spellSlots[3].value,1)
    assert.ok(!a.dead && !b.dead)
    assert.equal(a.currentHP,1)
    assert.equal(b.currentHP,1)
})

check("Twinned Warding Bond attaches independent links and cannot use the sorcerer as a recipient",async()=>{
    const a=fighter("a","party",[],{position:{x:0,y:1}}),b=fighter("b","party",[],{position:{x:2,y:2}})
    const {actor,sim,state,cast,pool,find}=sorcerer(["warding-bond"],["twinned"],[a,b])
    const spell=find("warding-bond","twinned")
    actor.pools["materials:warding-bond"]=1
    assert.ok(spell)
    assert.ok(!cast(spell))
    b.position.x=b.position.y=1
    assert.ok(cast(spell))
    assert.equal(actor.pools[pool],8)
    assert.equal(actor.spellSlots[2].value,1)
    assert.equal(actor.srdBonds.size,2)
    assert.equal(actor.pools["materials:warding-bond"],1)
    const {effect,detach}=await import("../../scripts/srd/core.mjs")
    assert.ok(!effect(actor,"warding-bond"))
    detach({sim,state},effect(a,"warding-bond"))
    assert.equal(actor.srdBonds.size,1)
    assert.ok(effect(b,"warding-bond"))
})

check("Quickened Call Lightning pays once and the recurring bolt is a regular action",()=>{
    const {actor,cast,find,pool,state}=sorcerer(["call-lightning"],["quickened"])
    const fast=find("call-lightning","quickened")
    assert.equal(fast.actionSlot,"bonus")
    assert.ok(cast(fast))
    const bolt=actor.actions.find(a=>a.srd?.key==="call-lightning" && a.srd.follow)
    assert.equal(bolt.actionSlot,"action")
    assert.ok(!bolt.srd.metamagic)
    assert.equal(actor.pools[pool],8)
    assert.equal(actor.spellSlots[3].value,1)
    ++state.round
    actor.turnSpellCast={}
    actor.turnActionSpent=actor.bonusSpent=false
    actor.actionSlotsRemaining=1
    assert.ok(cast(bolt))
    assert.equal(actor.pools[pool],8)
    assert.equal(actor.spellSlots[3].value,1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent)
})

check("a twinned Enhance Ability has one ability choice and a single spell slot",()=>{
    const ally=fighter("ally","party")
    const {actor,cast,find,pool,sim,state}=sorcerer(["enhance-ability"],["twinned"],[ally])
    const a=find("enhance-ability","twinned")
    a.srd.ability="wis"
    const points=actor.pools[pool],slots=actor.spellSlots[2].value
    assert.ok(cast(a))
    assert.equal(actor.pools[pool],points-2)
    assert.equal(actor.spellSlots[2].value,slots-1)
    for (const t of [actor,ally]) {
        assert.equal(t.srdEffects.find(e=>e.key==="enhance-ability")?.ability,"wis")
        assert.equal(t.tempHP,0)
    }
    sim.endConcentration(state,actor)
    assert.ok(!ally.srdEffects.some(e=>e.key==="enhance-ability"))
})

check("Polymorph handles independent hostile saves for a Twin and only one cost per cast",()=>{
    const other=monster("second","humanoid")
    other.position={x:5,y:0}
    const c=sorcerer(["polymorph"],["twinned","heightened"],[other])
    const {actor,enemy,find,cast,pool}=c
    const twin=find("polymorph","twinned")
    twin.srd.formTarget="enemy"
    other.saveBonuses.wis=90
    enemy.saveBonuses.wis=-90
    const before=actor.pools[pool]
    assert.ok(cast(twin))
    assert.equal(actor.pools[pool],before-4)
    assert.equal(actor.spellSlots[4].value,1)
    assert.equal(enemy.srd.species,"frog")
    assert.equal(other.currentHP,30)
    assert.ok(!other.srdEffects?.some(e=>e.form))
    assert.ok(actor.concentration)
    c.sim.endConcentration(c.state,actor)
    assert.equal(enemy.currentHP,30)
})

check("Heightened Polymorph applies only to an unwilling target",()=>{
    const c=sorcerer(["polymorph"],["heightened"])
    const {actor,enemy,find,cast,pool}=c
    const choice=find("polymorph","heightened")
    assert.ok(choice)
    choice.srd.formTarget="ally"
    const before=actor.pools[pool]
    assert.ok(!cast(choice))
    assert.equal(actor.pools[pool],before)
    choice.srd.formTarget="enemy"
    let penalty=false
    c.roller.d20=mode=>{penalty=mode.disadvantage;return 1}
    assert.ok(cast(choice))
    assert.ok(penalty)
    assert.equal(enemy.srd.species,"frog")
    assert.equal(actor.pools[pool],before-3)
})

check("twinned Polymorph reserves space for the other body before charging anything",()=>{
    for(const blocked of [true,false]) {
        const friend=fighter("friend","party",[],{position:{x:2,y:0}})
        const c=sorcerer(["polymorph"],["twinned"],[friend])
        const {actor,enemy,cast,find,pool,state,sim}=c
        enemy.position={x:5,y:0}
        const action=find("polymorph","twinned")
        Object.assign(action.srd,{formProfile:"brown-bear",formTarget:"ally"})
        const snapshot=captureScene({id:"tiny",width:600,height:200,environment:{globalLight:{enabled:true,bright:true}},
            walls:blocked?[{id:"wall",c:[300,0,300,200],sight:20,move:20}]:[],grid:{type:1,size:100,distance:5,units:"ft"}})
        enemy.start=true
        startEncounter(sim,state,snapshot)
        const before=actor.pools[pool]
        assert.equal(cast(action),!blocked)
        assert.equal(actor.spellSlots[4].value,blocked?2:1)
        if (blocked) {
            assert.equal(actor.pools[pool],before)
            assert.equal(actor.actionSlotsRemaining,1)
        } else {
            assert.equal(friend.srd.species,"brown-bear")
            assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
            assert.ok(state.world.canPlace(friend,friend.position,state.combatants))
        }
    }
})

check("Heightened Polymorph without an explicit target side cannot overrule support or waste sorcery on the sole foe",async()=>{
    const {srdActionScore,srdTargets}=await import("../../scripts/srd/effects.mjs")
    const ally=fighter("ally","party",[],{position:{x:4,y:0}})
    const c=sorcerer(["polymorph"],["heightened"],[ally])
    const action=c.find("polymorph","heightened")
    const normal=c.find("polymorph")
    const decision={...c,action}
    assert.equal(srdActionScore(decision),0)
    ally.currentHP=2
    assert.equal(srdActionScore(decision),0)
    assert.ok(srdTargets({...c,action:normal})[0]===ally)
    action.srd.formTarget="enemy"
    assert.ok(srdActionScore(decision)>0)
    assert.ok(srdTargets(decision)[0]===c.enemy)
})
