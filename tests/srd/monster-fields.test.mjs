import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import test from "node:test"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {fighter} from "./duel.mjs"
import {dice,power} from "./monster-powers-fixture.mjs"
import {attack} from "./vertical-scene.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {applyCondition,attach,canSee,canHear,detach,effect,has,inside} from "../../scripts/srd/core.mjs"
import {srdEvent,srdActionScore} from "../../scripts/srd/effects.mjs"
import {treat,treatmentsFor} from "../../scripts/srd/restoration.mjs"

const check=(name,fn)=>test(name,{skip:!existsSync(packDirectory)},fn)
const at=(x,y=2,elevation=0)=>({x,y,elevation,levelId:"base"})
const foe=(k,x,y=3)=>fighter("foe"+k,"enemy",[],{position:at(x,y),start:true})
const event=(c,t,phase,n=.5)=>srdEvent({...c,actor:t,roller:dice(n)},phase)
const wall=(x=4,y=15)=>({c:[100*x,0,100*x,y*100],move:1,sight:1,sound:1,light:1})
async function arena(name,key,opts={}) {
    const c=power(await monster(name),key,opts)
    assert.ok(c.action?.executable,name+" missing "+key)
    return c
}
const nimbus="horror-nimbus",spores="vrock-spores",night="darkness-aura"
const song="luring-song",ink="kraken-ink",cloud="fetid-cloud"

check("nalfeshnee opens a real three-hit multiattack with its recharging nimbus, then waits for immunity to lapse",async()=>{
    const c=await arena("Nalfeshnee",nimbus,{x:4})
    const {target,actor,action,state,sim,roundStats}=c
    target.saveBonuses.wis=-50
    const multi=sim.chooseAction(state,actor)
    assert.deepEqual(multi.components.map(a=>a.name),["Bite","Claw","Claw"])
    const hp=target.currentHP
    sim.resolveTurnAction(state,actor,multi,dice(.6),roundStats)
    assert.ok(target.currentHP<hp)
    assert.ok(has(target,"frightened"))
    assert.equal(actor.actionUses[action.name],1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(action.rechargeCharged,false)
    target.saveBonuses.wis=50
    event(c,target,"end")
    assert.ok(!has(target,"frightened"))
    c.next()
    sim.rollRecharges(actor,dice(.99),state.options,state)
    assert.ok(c.available())
    assert.equal(c.score(),0)
    sim.resolveTurnAction(state,actor,multi,dice(.55),roundStats)
    assert.ok(action.rechargeCharged)
    assert.equal(actor.actionUses[action.name],1)
})
check("nimbus affects those who see its light, including allies, and does not use blindsight to see light",async()=>{
    const blind=foe(1,4,3),immune=foe(2,5,3),other=foe(3,5,4)
    blind.conditions.push({id:"blinded"})
    blind.senses={blindsight:60}
    immune.conditionImmunities.push("frightened")
    other.team="party"
    const c=await arena("Nalfeshnee",nimbus,{x:4,extra:[blind,immune,other],globalLight:false})
    for(const t of [blind,immune,other,c.target]) t.saveBonuses.wis=-40
    c.use()
    assert.ok(has(c.target,"frightened"))
    assert.ok(has(other,"frightened"))
    assert.ok(!has(blind,"frightened"))
    assert.ok(!has(immune,"frightened"))
    const b=await arena("Nalfeshnee",nimbus,{x:5,walls:[wall()]})
    assert.equal(b.score(),0)
})
check("spores deal no immediate damage, follow the poisoned victim, allow repeat saves and end on treatment",async()=>{
    for(const reason of ["roll","cure","timeout"]) {
        const c=await arena("Vrock",spores,{x:4})
        const {state,sim,actor,action,target}=c
        const max=target.currentHP
        target.saveBonuses.con=-20
        assert.equal(action.recharge,6)
        assert.equal(action.saveDC,14)
        c.use(.2)
        assert.equal(target.currentHP,max)
        assert.ok(has(target,"poisoned"))
        assert.ok(!c.available())
        assert.ok(!has(actor,"poisoned"))
        target.position=at(14)
        event(c,target,"start",.4)
        assert.equal(target.currentHP,max-5)
        if(reason==="roll") target.saveBonuses.con=20
        if(reason==="cure") treat(c,target,treatmentsFor(target,"protection-from-poison",1))
        event(c,target,"end")
        if(reason==="timeout") for(let n=1;n<10;n++) {
            event(c,target,"start",0)
            event(c,target,"end")
        }
        const hp=target.currentHP
        event(c,target,"start")
        assert.equal(target.currentHP,hp)
        assert.ok(!effect(target,spores) && !has(target,"poisoned"))
        c.next()
        sim.rollRecharges(actor,dice(.9),state.options,state)
        assert.ok(c.available())
    }
})
check("spores respect a sealed wall and reach a hidden victim around a short corner only after payment",async()=>{
    for (const sealed of [true,false]) {
        const hidden=foe("hidden",4,2)
        hidden.hidden=true
        hidden.saveBonuses.con=-20
        const c=await arena("Vrock",spores,{x:3,walls:[wall(4,sealed?15:3)],extra:[hidden]})
        assert.ok(!c.candidates().includes(hidden))
        c.use(.2)
        assert.equal(has(hidden,"poisoned"),!sealed)
    }
})

check("darkmantle carries concentrated darkness through the scene, extinguishes weak spells and keeps blindsight",async()=>{
    const c=await arena("Darkmantle",night,{x:3})
    const {actor,state,target,sim,action}=c
    target.senses={darkvision:120}
    const before=state.world.canSee(target,actor)
    assert.ok(before && c.score()>0)
    const light=(x,level)=>attach({...c,actor:target,slot:level,action:Object.assign(action.clone(),{srd:{key:"light"},tags:["spell"]})},target,
        {key:"light",zone:{kind:"light",position:at(x),radius:5}})
    const weak=light(8,1)
    c.use()
    assert.equal(c.available(),false)
    const entry=effect(actor,night)
    assert.ok(entry.concentrationId && actor.concentration?.id===entry.concentrationId)
    assert.equal(entry.remaining,100)
    assert.equal(entry.zone.radius,15)
    assert.equal(state.world.canSee(target,actor),false)
    assert.equal(state.world.canSee(actor,target),true)
    assert.ok(!weak.removed)
    actor.position=at(6)
    event(c,actor,"move")
    assert.ok(weak.removed)
    const bright=light(7,3)
    assert.ok(!bright.removed && !entry.removed)
    detach(c,bright)
    assert.equal(state.world.canSee(target,actor),false)
    sim.endConcentration(state,actor,{reason:"test"})
    assert.equal(state.world.canSee(target,actor),true)
    assert.equal(state.srdZones.length,0)
})

check("dretch leaves stationary gas, charges it once, blocks reactions plus a second slot but keeps both attacks",async()=>{
    const c=await arena("Dretch",cloud,{x:3})
    const {actor,state,target,sim,action}=c
    assert.equal(action.saveDC,11)
    assert.ok(c.score()>0)
    c.use()
    assert.equal(actor.pools["uses:"+action.sourceId],0)
    assert.equal(actor.actionUses[action.name],1)
    actor.position=at(10)
    event(c,actor,"move")
    assert.ok(state.world.lightlyObscured(actor,target))
    assert.ok(state.world.canSee(actor,target))
    assert.ok(!has(target,"poisoned"))
    target.saveBonuses.con=-50
    state.srdTurn++
    target.reactionAvailable=true
    target.turnSpellCast={}
    target.actionSlotsRemaining=1
    event(c,target,"start")
    assert.ok(has(target,"poisoned"))
    assert.equal(target.reactionAvailable,false)
    assert.ok(!target.srdSlowed)
    const main=attack(),bonus=Object.assign(main.clone(),{actionSlot:"bonus"})
    assert.ok(sim.isActionAvailable(main,state.options,target))
    assert.ok(sim.isActionAvailable(bonus,state.options,target))
    sim.consumeAction(target,main)
    assert.ok(!sim.isActionAvailable(bonus,state.options,target))
    target.position=at(8)
    event(c,target,"move")
    assert.ok(has(target,"poisoned"))
    event(c,target,"end")
    state.srdTurn++
    event(c,target,"start")
    assert.ok(target.reactionAvailable && !has(target,"poisoned"))
    assert.ok(!state.world.lightlyObscured(actor,target))
})

check("fetid gas permits a bonus first, respects poison immunity and cleansing, and disperses in strong wind",async()=>{
    const immune=foe(1,2)
    immune.conditionImmunities.push("poisoned")
    const c=await arena("Dretch",cloud,{x:2,extra:[immune]})
    const {state,target,sim}=c
    c.use()
    event(c,immune,"start",0)
    assert.ok(!has(immune,"poisoned"))
    target.reactionAvailable=true
    target.turnSpellCast={}
    target.actionSlotsRemaining=1
    event(c,target,"start",0)
    sim.consumeAction(target,Object.assign(attack(),{actionSlot:"bonus"}))
    assert.equal(target.actionSlotsRemaining,0)
    assert.equal(sim.isActionAvailable(attack(),state.options,target),false)
    const entry=target.srdEffects.find(e=>e.condition==="poisoned")
    detach(c,entry)
    assert.ok(target.reactionAvailable)
    const windy=await arena("Dretch",cloud,{x:2,flags:{"rebreya-gen":{wind:{mph:20}}}})
    assert.equal(windy.score(),0)
    windy.use()
    assert.ok(!windy.state.srdZones?.length)
})
check("fetid gas cannot poison behind sealed walls, and a fresh start can save against last round's poison",async()=>{
    const blocked=foe(1,3)
    const c=await arena("Dretch",cloud,{x:2,extra:[blocked],walls:[wall(3)]})
    c.use()
    c.state.srdTurn++
    event(c,blocked,"start",0)
    assert.ok(!has(blocked,"poisoned"))
    event(c,c.target,"start",0)
    assert.ok(has(c.target,"poisoned"))
    c.state.srdTurn++
    event(c,c.target,"start",.999)
    assert.ok(!has(c.target,"poisoned"))
})

const sea=(surface=40,strongCurrent=false)=>({id:"sea",flags:{"rebreya-gen":{water:{depth:100,surface,strongCurrent}}},
    shapes:[{type:"rectangle",x:0,y:0,width:2200,height:1500}]})
check("kraken ink needs deep water, costs three legendary actions and only harms others at end of their turn",async()=>{
    for (const regions of [[],[sea(3)],[sea(40,true)]]) {
        const dry=await arena("Kraken",ink,{x:7,regions})
        assert.equal(dry.score(),0)
        if (!regions[0]?.flags["rebreya-gen"].water.strongCurrent) assert.equal(dry.candidates().length,0)
    }
    const saved=foe(1,6)
    const c=await arena("Kraken",ink,{x:7,extra:[saved],regions:[sea()]})
    const {actor,state,action,target}=c
    assert.equal(action.saveDC,23)
    assert.equal(action.actionSlot,"legendary")
    assert.equal(action.legendaryCost,3)
    assert.equal(action.srd.formula,"3d10")
    assert.equal(actor.actions.filter(a=>a.sourceId===action.sourceId && a.executable).length,1)
    assert.ok(c.score()>0)
    actor.legendaryActionsRemaining=3
    c.use()
    assert.equal(actor.legendaryActionsRemaining,0)
    assert.equal(state.world.canSee(target,actor),false)
    assert.equal(state.world.canSee(actor,target),true)
    const hp=target.currentHP,hp2=saved.currentHP,source=actor.currentHP
    event(c,target,"start")
    assert.equal(target.currentHP,hp)
    target.saveBonuses.con=-50
    saved.saveBonuses.con=50
    event(c,target,"end")
    event(c,saved,"end")
    assert.equal(hp-target.currentHP,18)
    assert.equal(hp2-saved.currentHP,9)
    c.next()
    event(c,actor,"start")
    assert.equal(state.world.canSee(target,actor),false)
    event(c,actor,"end")
    assert.equal(actor.currentHP,source)
    assert.equal(state.world.canSee(target,actor),true)
    assert.equal(state.srdZones.length,0)
})

async function coast(opts={}) {
    const c=await arena("Harpy",song,{x:10,...opts})
    c.target.srd.kind="humanoid"
    c.target.saveBonuses.wis=-50
    c.target.actions=[attack()]
    c.turn=(who,n=.5)=>c.sim.runTurn(c.state,who,dice(n),c.roundStats)
    c.hurt=by=>c.sim.applyDamage(c.state,by,c.target,attack(),2,c.roundStats,{roller:dice(.5)})
    return c
}

check("harpy charms only audible humanoids and giants, respects protected targets and another singer",async()=>{
    const giant=foe(1,4),deaf=foe(2,6),undead=foe(3,8),immune=foe(4,9)
    giant.srd.kind="giant"
    deaf.srd.kind=immune.srd.kind="humanoid"
    deaf.conditions.push({id:"deafened"})
    immune.conditionImmunities.push("charmed")
    undead.srd.kind="undead"
    const c=await coast({extra:[giant,deaf,undead,immune]})
    const {target,state,actor,sim,action}=c
    assert.equal(action.range,300)
    assert.equal(action.saveDC,11)
    assert.equal(sim.chooseAction(state,actor),action)
    assert.deepEqual(new Set(c.candidates()),new Set([target,giant]))
    c.use(.1)
    for (const t of [target,giant]) assert.ok(has(t,"charmed") && has(t,"incapacitated"))
    for (const t of [deaf,undead,immune]) assert.ok(!has(t,"charmed"))
    assert.equal(c.score(),0)
    const other=await monster("Harpy")
    other.id="other"
    other.team=actor.team
    other.position=at(7,1)
    other.engaged=true
    state.combatants.push(other)
    state.world.setTokens(state.combatants)
    const {srdTargets}=await import("../../scripts/srd/effects.mjs")
    assert.ok(!srdTargets({...c,actor:other}).includes(target))
    const blocked=await coast({walls:[wall()]})
    assert.equal(blocked.candidates().length,0)
    const visible=await coast({x:7})
    visible.actor.srdSilenced=true
    assert.equal(visible.candidates().length,0)
})
check("the singer actually pays the bonus, keeps its attack and frees victims on incapacitation",async()=>{
    const c=await coast({x:4})
    const {actor,target,sim,state}=c
    const hp=target.currentHP
    c.use(.2)
    assert.ok(!actor.bonusSpent)
    c.next()
    c.turn(actor,.7)
    assert.ok(actor.bonusSpent && actor.actionSlotsRemaining===0)
    assert.equal(actor.actionUses["Luring Song (продолжение)"],1)
    assert.ok(target.currentHP<hp && has(target,"charmed"))
    assert.ok(applyCondition({...c,actor:target},actor,"stunned",attack()))
    assert.ok(!has(target,"charmed") && !has(target,"incapacitated"))
    assert.ok(sim.canAct(target))
    assert.equal(actor.srdSong,undefined)
    assert.equal(state.srdEffects.size,0)
})
check("victim walks at ordinary speed to five feet, provokes and cannot attack while under the song",async()=>{
    const guard=foe(1,10)
    guard.team="party"
    guard.reactionAvailable=true
    guard.actions=[attack(5)]
    const c=await coast({extra:[guard]})
    const {actor,target,sim,state}=c
    const hp=target.currentHP
    c.use()
    c.turn(target,.8)
    assert.equal(target.movementSpent,30)
    assert.equal(sim.distance(state,target,actor),15)
    assert.equal(guard.reactionAvailable,false)
    assert.ok(target.currentHP<hp && has(target,"incapacitated"))
    assert.ok(!target.actionUses.strike && !target.actionUses.Dash && !target.actionUses.Disengage)
    c.next()
    c.turn(actor)
    assert.ok(actor.bonusSpent)
    c.turn(target)
    assert.ok(sim.distance(state,actor,target)<=5)
    assert.ok(!target.actionUses.strike)
})
check("saving against the harpy gives immunity, damage by the singer does not repeat the save",async()=>{
    const c=await coast()
    const {target,actor,state}=c
    c.use(.1)
    target.saveBonuses.wis=50
    c.hurt(actor)
    assert.ok(has(target,"charmed"))
    c.hurt(foe(1,6))
    assert.ok(!has(target,"charmed"))
    c.next()
    assert.equal(c.candidates().length,0)
    state.round+=14399
    assert.ok(c.candidates().includes(target))
    c.next()
    c.use(.9)
    assert.ok(!has(target,"charmed"))
    assert.equal(c.candidates().length,0)
})
check("a successful end save releases the listener, a singer at zero hit points ends the song immediately",async()=>{
    const c=await coast({x:2})
    c.use(.1)
    c.target.saveBonuses.wis=50
    c.turn(c.target)
    assert.ok(!has(c.target,"incapacitated") && !c.target.actionUses.strike)
    assert.equal(c.score(),0)
    const d=await coast()
    d.use(.1)
    d.sim.applyDamage(d.state,d.target,d.actor,attack(),d.actor.currentHP,d.roundStats,{roller:dice(.4)})
    assert.ok(!has(d.target,"charmed") && !d.actor.srdSong)
})

check("a compelled listener opens an ordinary door without charging an action but cannot pass locked doors",async()=>{
    for(const ds of [0,2]) {
        const barrier={...wall(5),id:"gate",door:1,ds,sound:0}
        const c=await coast({x:7,walls:[barrier]})
        c.actor.memory=new Map([[c.target.id,{position:{...c.target.position}}]])
        c.use(.05)
        assert.ok(has(c.target,"charmed"))
        c.turn(c.target)
        assert.ok(!c.target.turnActionSpent && !c.target.actionUses.strike)
        if (ds===0) {
            assert.ok(c.target.position.x<5 && c.state.world.doors.get("gate"))
            assert.equal(c.sim.distance(c.state,c.actor,c.target),5)
        } else assert.ok(c.target.position.x>=5 && !c.state.world.doors.get("gate"))
        assert.equal(barrier.ds,ds)
    }
})
check("harpy gives a save before a hazardous step, allowing the freed character to use the remaining turn",async()=>{
    const region={id:"hot",flags:{"rebreya-gen":{hazard:true}},
        shapes:[{type:"rectangle",x:600,y:0,width:300,height:1500}]}
    const c=await coast({regions:[region]})
    c.use(.05)
    c.target.saveBonuses.wis=50
    c.turn(c.target)
    assert.ok(!has(c.target,"charmed"))
    assert.equal(c.target.actionUses.strike,1)
    assert.ok(c.target.position.x>=9)
})

check("kraken retains its full budget when strong current would immediately disperse the only legendary option",async()=>{
    const c=await arena("Kraken",ink,{x:7,regions:[sea(40,true)]})
    c.actor.actions=[c.action]
    c.actor.legendaryActionsRemaining=3
    assert.ok(!c.sim.chooseLegendaryAction(c.state,c.actor))
    assert.equal(c.actor.legendaryActionsRemaining,3)
})
check("a multiattack skips the optional nimbus when friendly losses outweigh likely fear",async()=>{
    const ally=foe(1,3,4)
    ally.team="party"
    ally.saveBonuses.wis=-20
    const c=await arena("Nalfeshnee",nimbus,{x:4,extra:[ally]})
    c.target.saveBonuses.wis=13
    assert.equal(c.score(),0)
    const multi=c.sim.chooseAction(c.state,c.actor)
    assert.equal(multi.name,"Multiattack")
    c.sim.resolveTurnAction(c.state,c.actor,multi,dice(.6),c.roundStats)
    assert.ok(c.action.rechargeCharged && !has(ally,"frightened"))
})

check("ongoing song is suppressed at the listener or source in Antimagic Field, without granting immunity",async()=>{
    const {resolveSrdAction}=await import("../../scripts/srd/effects.mjs")
    const mage=fighter("mage","party",["antimagic-field"],{position:at(14,3),engaged:true})
    mage.srd.kind="celestial"
    const c=await coast({extra:[mage]})
    const {actor,state,target,sim}=c
    c.use(.05)
    const action=mage.actions.find(a=>a.srd?.key==="antimagic-field")
    assert.ok(resolveSrdAction({...c,actor:mage,action}))
    const move=x=>{mage.position=at(x,3);event(c,mage,"move")}
    move(10)
    assert.ok(sim.canAct(target) && !has(target,"charmed") && target.srdLured)
    move(15)
    assert.ok(!sim.canAct(target) && has(target,"charmed") && !target.srdSongImmunity)
    move(1)
    assert.ok(sim.canAct(target))
    c.next()
    c.turn(actor)
    assert.ok(!actor.srdSong && !actor.bonusSpent && !target.srdLured)
})
check("a darkmantle cannot invoke its magical aura in antimagic and an existing aura returns after the field moves",async()=>{
    const {resolveSrdAction}=await import("../../scripts/srd/effects.mjs")
    for (const cast of [false,true]) {
        const mage=fighter("mage","party",["antimagic-field"],{position:at(7,3),engaged:true})
        const c=await arena("Darkmantle",night,{x:3,extra:[mage]})
        const {actor,state,target}=c
        if (cast) c.use()
        assert.equal(state.world.canSee(target,actor),!cast)
        const action=mage.actions.find(a=>a.srd?.key==="antimagic-field")
        assert.ok(resolveSrdAction({...c,actor:mage,action}))
        mage.position=at(1,3)
        event(c,mage,"move")
        assert.equal(c.available(),false)
        assert.equal(state.world.canSee(target,actor),true)
        mage.position=at(9,3)
        event(c,mage,"move")
        assert.equal(state.world.canSee(target,actor),!cast)
    }
})

check("a charmed victim crosses a friendly space in a narrow passage and stops in a free cell near the singer",async()=>{
    const walls=[[0,2,24,2],[3,3,24,3]].map(c=>({c:c.map(v=>v*100),move:1,sight:1,sound:1,light:1}))
    const c=await coast({x:4,walls,extra:[foe("block",2,2)]})
    c.use(.05)
    c.turn(c.target)
    assert.equal(c.target.movementSpent,20)
    assert.equal(c.sim.distance(c.state,c.actor,c.target),5)
    assert.ok(c.state.world.canPlace(c.target,c.target.position,c.state.combatants))
})

const visage="horrifying-visage"
check("Horrifying Visage rolls only for sighted living creatures in the real SRD radius, including allies",async()=>{
    const ally=foe(1,2),undead=foe(2,3),blind=foe(3,4),far=foe(4,14)
    ally.team="party"
    undead.srd.kind="undead"
    blind.conditions.push({id:"blinded"})
    blind.senses={blindsight:60}
    const c=await arena("Ghost",visage,{x:13,extra:[ally,undead,blind,far]})
    const {actor,action,target}=c
    assert.equal(action.saveDC,13)
    assert.equal(action.range,60)
    assert.equal(action.actionSlot,"action")
    for (const t of [target,ally,undead,blind,far]) t.saveBonuses.wis=0
    assert.deepEqual(c.candidates().map(t=>t.id),[target.id])
    assert.equal(c.score(),0,"do not frighten a friend for an even trade")
    assert.ok(c.use(.4))
    assert.equal(actor.actionSlotsRemaining,0)
    for (const t of [target,ally]) {
        assert.ok(has(t,"frightened"))
        assert.equal(effect(t,visage).remaining,10)
        assert.equal(effect(t,"ghost-aging"),undefined)
    }
    for (const t of [actor,blind,far,undead]) assert.ok(!has(t,"frightened"))
    for (const opts of [{globalLight:false},{walls:[wall()]}]) {
        const b=await arena("Ghost",visage,{x:6,...opts})
        assert.equal(b.score(),0)
        assert.ok(!b.use())
        assert.equal(b.actor.actionSlotsRemaining,1)
    }
})

check("the initial five-point failure ages once and Greater Restoration restores only those years",async()=>{
    const c=await arena("Ghost",visage,{enemy:["greater-restoration"]})
    const {state,target,sim,roundStats,actor}=c
    const hp=target.currentHP
    state.options.showDebugRun=true
    target.saveBonuses.wis=0
    assert.ok(c.use(.35))
    assert.equal(target.currentHP,hp)
    assert.equal(effect(target,"ghost-aging")?.years,20)
    assert.equal(state.events.find(e=>e.type==="aging")?.years,20)
    event(c,target,"end",.05)
    assert.ok(has(target,"frightened"))
    assert.equal(state.events.filter(e=>e.type==="aging").length,1)
    c.next()
    assert.equal(c.score(),0)
    event(c,target,"end",.95)
    assert.ok(!has(target,"frightened"))
    assert.ok(effect(target,"ghost-aging"))
    assert.equal(c.score(),0)
    const heal=target.actions.find(a=>a.srd?.key==="greater-restoration")
    assert.ok(heal)
    assert.equal(srdActionScore({...c,actor:target,action:heal}),0,"preserve a slot during combat")
    target.actionSlotsRemaining=1
    state.turn={actor:target}
    assert.ok(sim.resolveTurnAction(state,target,heal,dice(.6),roundStats))
    assert.ok(!effect(target,"ghost-aging"))
    assert.equal(state.events.find(e=>e.type==="restoreAge")?.years,20)
    assert.equal(c.score(),0)
    state.round+=14400
    assert.ok(c.score()>0)
    assert.equal(actor.actionUses[c.action.name],1)
})

check("another ghost can still use its face after a success, and a late failed repeat never ages again",async()=>{
    const c=await arena("Ghost",visage)
    const {state,target,actor}=c
    target.saveBonuses.wis=0
    assert.ok(c.use(.6))
    assert.ok(!has(target,"frightened"))
    c.next()
    assert.equal(c.score(),0)
    const other=await monster("Ghost")
    Object.assign(other,{id:"ghost2",team:actor.team,position:at(1,4),engaged:true,actionSlotsRemaining:1})
    state.combatants.push(other)
    state.world.setTokens(state.combatants)
    const face=other.actions.find(a=>a.srd?.key===visage)
    assert.ok(c.sim.resolveTurnAction(state,other,face,dice(.4),c.roundStats))
    assert.ok(has(target,"frightened"))
    for(let i=0;i<10;i++) {c.next();event(c,target,"end",0)}
    assert.ok(!has(target,"frightened") && !effect(target,"ghost-aging"))
    assert.equal(srdActionScore({...c,actor:other,action:face}),0)
})

check("the ghost's face keeps authored DC and range and rejects invalid or disabled activities",async()=>{
    for(const mode of ["changed","empty","disabled","foreign"]) {
        const doc=await rawMonster("Ghost")
        const feat=doc.items.find(i=>i.system.identifier===visage)
        const save=Object.values(feat.system.activities)[0]
        if(mode==="empty") delete save.target
        else if(mode==="foreign") doc.system.source.rules="2024"
        else if(mode==="disabled") save.disabled=true
        else {save.save.dc.formula="15";save.target.template.size="25"}
        const a=FoundryActorAdapter.fromActor(doc,{team:"enemy"}).actions.find(a=>a.srd?.key===visage)
        if (mode==="changed") assert.deepEqual([a.range,a.saveDC],[25,15])
        else assert.ok(!a?.executable,mode)
    }
})

check("a healer will not walk over and spend Greater Restoration just to reverse aging",async()=>{
    const healer=fighter("medic","enemy",["greater-restoration"],{position:at(5),start:true})
    const c=await arena("Ghost",visage,{x:3,extra:[healer]})
    const {target,sim,state,roundStats}=c
    healer.saveBonuses.wis=50
    target.saveBonuses.wis=0
    assert.ok(c.use(.35))
    c.next()
    event(c,target,"end",.99)
    assert.ok(effect(target,"ghost-aging"))
    assert.ok(!has(target,"frightened"))
    const action=healer.actions.find(a=>a.srd?.key==="greater-restoration")
    const slots=structuredClone(healer.spellSlots)
    sim.runTurn(state,healer,dice(.8),roundStats)
    assert.deepEqual(healer.spellSlots,slots)
    assert.ok(effect(target,"ghost-aging"))
    assert.equal(srdActionScore({...c,actor:healer,action}),0)
})

check("a nearby aging ally does not hide a second patient in walking distance",async()=>{
    const healer=fighter("medic","enemy",["greater-restoration"],{position:at(4),start:true})
    const patient=foe("patient",7,2)
    const c=await arena("Ghost",visage,{x:3,extra:[healer,patient]})
    const {target,sim,state,roundStats}=c
    healer.saveBonuses.wis=patient.saveBonuses.wis=50
    target.saveBonuses.wis=0
    assert.ok(c.use(.35))
    c.next()
    event(c,target,"end",.99)
    assert.ok(effect(target,"ghost-aging"))
    patient.conditions.push({id:"exhaustion",level:1})
    const action=healer.actions.find(a=>a.srd?.key==="greater-restoration")
    assert.ok(srdActionScore({...c,actor:healer,action})>0)
    sim.runTurn(state,healer,dice(.8),roundStats)
    assert.ok(!has(patient,"exhaustion"))
    assert.ok(effect(target,"ghost-aging"))
    assert.equal(healer.spellSlots[5].value,1)
})
