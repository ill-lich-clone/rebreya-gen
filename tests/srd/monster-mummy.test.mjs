import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {regenerate} from "../../scripts/srd/monster-traits.mjs"
import {attach,canRegainHP,effect,heal,healableHP} from "../../scripts/srd/core.mjs"
import {resolveSrdAction,srdTargets,srdActionScore,srdEvent} from "../../scripts/srd/effects.mjs"
import {treatmentsFor} from "../../scripts/srd/restoration.mjs"

const mummy="Mummy", lord="Mummy Lord", fist="Rotting Fist"
const remove="remove-curse", greater="greater-restoration", lesser="lesser-restoration"
const cast=(c,key)=>({...c,actor:c.target,action:c.target.actions.find(a=>a.srd?.key===key)})
const adapt=d=>FoundryActorAdapter.fromActor(d,{team:"enemy"})
const hand=d=>d.items.find(i=>i.system.identifier==="rotting-fist")

check("Both Rotting Fists save only on a hit. The curse is not a second damage roll",async()=>{
    for (const [name,dc,normal,critical] of [[mummy,12,13,23],[lord,16,22,40]]) {
        const c=await encounter(name,fist)
        const {actor,action,target}=c
        assert.equal(action.hitSave?.mummyRot,true)
        assert.deepEqual(action.hitSave.damageParts,[])
        assert.equal(action.hitSave.dc,dc)
        assert.equal(action.hitSave.ability,"con")
        assert.equal(actor.actions.filter(a=>a.sourceId===action.sourceId).length,1)
        assert.equal(c.attack(1,1),0)
        assert.equal(c.modes.length,1)
        assert.ok(canRegainHP(target))
        assert.equal(c.attack(15,dc),normal)
        assert.equal(c.modes.length,3)
        assert.ok(canRegainHP(target))
        assert.equal(c.attack(20,dc-1),critical)
        assert.equal(c.modes.length,5)
        assert.equal(canRegainHP(target),false)
        assert.equal(target.maxHP,120)
        assert.equal(c.attack(16,2),normal)
        assert.equal(treatmentsFor(target,greater).length,1)
        assert.equal(actor.resourcesUsed,0)
        assert.equal(actor.actionUses[fist],4)
        assert.equal(actor.actionUses["Rotting Fist: Curse Save"],undefined)
    }
})

check("Legendary and opportunity hits carry the real curse with one payment",async()=>{
    const c=await encounter(lord,"Attack")
    const {actor,target,state,sim,roller,roundStats}=c
    actor.actions=[c.action]
    assert.equal(c.action.hitSave?.dc,16)
    const values=[17,15]
    roller.d20Result=()=>({value:values.shift(),mode:"normal"})
    sim.resolveLegendaryActions(state,target,roller,roundStats)
    assert.equal(values.length,0)
    assert.equal(actor.legendaryActionsRemaining,2)
    assert.equal(canRegainHP(target),false)
    assert.equal(target.currentHP,98)
    const x=await encounter(mummy,fist)
    const rolls=[18,11]
    x.roller.d20Result=()=>({value:rolls.shift(),mode:"normal"})
    x.sim.resolveOpportunityAttacks(x.state,x.target,x.target.position,{x:0,y:1},x.roller,x.roundStats)
    assert.equal(canRegainHP(x.target),false)
    assert.equal(x.target.currentHP,107)
    assert.equal(rolls.length,0)
    x.sim.resolveOpportunityAttacks(x.state,x.target,{x:1,y:1},{x:0,y:1},x.roller,x.roundStats)
    assert.equal(x.target.currentHP,107)
})

check("Mummy Rot is not a disease, respects curse immunity, does not follow the attacker or enter the next fight",async()=>{
    const c=await encounter(mummy,fist,[],["divine-health",lesser,greater,"cure-wounds"])
    const fresh=await encounter(mummy,fist)
    const {actor,target}=c
    c.attack(16,11)
    actor.dead=true
    assert.equal(canRegainHP(target),false)
    assert.ok(canRegainHP(fresh.target))
    assert.equal(srdTargets(cast(c,lesser)).length,0)
    assert.equal(srdTargets(cast(c,"cure-wounds")).length,0)
    assert.equal(srdActionScore(cast(c,"cure-wounds")),0)
    heal(c,target,60)
    assert.equal(target.currentHP,107)
    assert.ok(resolveSrdAction(cast(c,greater)))
    assert.equal(target.currentHP,107)
    assert.ok(canRegainHP(target))
    heal(c,target,60)
    assert.equal(target.currentHP,120)
    fresh.target.conditionImmunities.push("cursed")
    fresh.attack(16,2)
    assert.ok(canRegainHP(fresh.target))
})

check("Remove Curse ends every curse but Greater Restoration chooses one",async()=>{
    for (const remedy of [remove,greater]) {
        const c=await encounter(mummy,fist,[],[remedy])
        c.attack(16,11)
        const {target}=c
        const other="bestow-curse"
        attach({...c,action:{id:other,tags:["spell"],srd:{key:other}}},target,{key:other,remaining:10})
        assert.equal(treatmentsFor(target,greater).length,2)
        const ctx=cast(c,remedy)
        assert.ok(srdTargets(ctx).includes(target))
        assert.ok(resolveSrdAction(ctx))
        const count=Number(!!effect(target,other))+Number(!canRegainHP(target))
        assert.equal(count,remedy===remove?0:1)
        assert.equal(target.currentHP,107)
        assert.equal(target.resourcesUsed,1)
    }
})

check("Rot on the knock-out hit prevents a natural 20 healing but still allows stabilization",async()=>{
    const c=await encounter(mummy,fist)
    const {state,sim,target,roller}=c
    state.options.useDeathSaves=true
    target.currentHP=12
    c.attack(16,11)
    assert.equal(target.lifeState,"unstable")
    assert.equal(canRegainHP(target),false)
    roller.d20=()=>20
    sim.rollDeathSave(state,target,roller)
    assert.equal(target.currentHP,0)
    assert.equal(target.deathSuccesses,1)
    sim.rollDeathSave(state,target,roller)
    sim.rollDeathSave(state,target,roller)
    assert.equal(target.lifeState,"stable")
    assert.equal(target.dead,false)
})

check("Rotting Fist is bound by owner, embedded source, active checks, timing and price",async()=>{
    const original=await rawMonster(mummy)
    const adapted=d=>adapt(d).actions.find(t=>t.sourceId===hand(d).id && t.type==="attack")
    assert.equal(adapted(original)?.hitSave?.mummyRot,true)
    for(const change of [
        d=>d._stats.compendiumSource="Compendium.homebrew.monsters.Actor."+d._id,
        d=>d.system.source.rules="2024",(d,i)=>i.system.source.rules="2024",
        (d,i)=>i.id=i._id="foreign",(d,i)=>i._stats.compendiumSource="Compendium.foreign",
        (d,i)=>i.system.uses.max="3",(d,i)=>i.effects[0].statuses=[],
        (d,i,s)=>s.activation.type="bonus",(d,i,s)=>s.save.dc.formula="18",
        (d,i,s)=>s.save.ability=["cha"],(d,i,s)=>s.disabled=true,(d,i,s)=>s._id="foreign",
        (d,i,s)=>s.consumption.targets.push({type:"itemUses",value:"1"}),
        (d,i,s,a)=>a.disabled=true,(d,i,s,a)=>a.activation.type="bonus",
        (d,i,s,a)=>a._id="foreign",(d,i,s,a)=>a.uses.max="4"
    ]) {
        const d=structuredClone(original),item=hand(d)
        const acts=Object.values(item.system.activities)
        change(d,item,acts.find(a=>a.type==="save"),acts.find(a=>a.type==="attack"))
        assert.ok(!adapted(d)?.hitSave?.mummyRot,String(change))
    }
    const weapon=hand(original)
    weapon.name="Разлагающий кулак"
    weapon.system.description.value="Описание"
    assert.equal(adapted(original)?.hitSave?.mummyRot,true)
})

check("A healer can remove the curse from a downed ally before healing them",async()=>{
    for(const remedy of [remove,greater]) {
        const cleric=fighter("cleric","party",[remedy,"healing-word"],{position:{x:1,y:2}})
        const c=await encounter(mummy,fist,[cleric])
        c.state.options.useDeathSaves=true
        c.target.currentHP=10
        c.attack(16,2)
        assert.equal(c.target.lifeState,"unstable")
        const ctx=key=>({...c,actor:cleric,action:cleric.actions.find(a=>a.srd?.key===key)})
        assert.equal(srdTargets(ctx("healing-word")).length,0)
        assert.ok(srdTargets(ctx(remedy)).includes(c.target))
        assert.ok(srdActionScore(ctx(remedy))>0)
        assert.ok(resolveSrdAction(ctx(remedy)))
        assert.equal(c.target.currentHP,0)
        assert.ok(srdTargets(ctx("healing-word")).includes(c.target))
    }
})

check("The curse blocks regeneration and recoverable HP, does not count against temporary HP and cannot spend Revivify",async()=>{
    const helper=fighter("healer","party",["revivify"],{position:{x:1,y:2}})
    const c=await encounter(mummy,fist,[helper],["false-life"])
    c.attack(18,11)
    const {target}=c
    target.srd.monster={regeneration:10}
    regenerate({...c,actor:target})
    assert.equal(target.currentHP,107)
    assert.equal(healableHP(target),0)
    assert.ok(resolveSrdAction(cast(c,"false-life")))
    assert.ok(target.tempHP>0)
    target.currentHP=0
    target.dead=true
    target.deathRound=c.state.round
    const ctx={...c,actor:helper,action:helper.actions.find(a=>a.srd?.key==="revivify")}
    assert.equal(srdTargets(ctx).length,0)
    delete target.srdMummyRot
    assert.ok(srdTargets(ctx).includes(target))
})

check("A fatal hit with failed save retains rot and blocks immediate Revivify, success leaves the body eligible",async()=>{
    for(const passed of [false,true]) {
        const priest=fighter("healer","party",["revivify",remove,greater],{position:{x:1,y:2}})
        const c=await encounter(mummy,fist,[priest])
        c.state.options.useDeathSaves=true
        c.target.maxHP=c.target.baseMaxHP=8
        c.target.currentHP=4
        c.attack(18,passed?12:10)
        assert.equal(c.target.dead,true)
        assert.equal(Boolean(c.target.srdMummyRot),!passed)
        const ctx=key=>({...c,actor:priest,action:priest.actions.find(a=>a.srd?.key===key)})
        assert.equal(srdTargets(ctx("revivify")).includes(c.target),passed)
        assert.equal(srdTargets(ctx(greater)).includes(c.target),false)
        assert.equal(srdTargets(ctx(remove)).includes(c.target),!passed)
        if (passed) continue
        assert.ok(resolveSrdAction(ctx(remove)))
        assert.equal(c.target.dead,true)
        assert.ok(srdTargets(ctx("revivify")).includes(c.target))
    }
})

check("AI reserves an actual revival. It does not spend the only slot, target dust or prepare an expired body",async()=>{
    const healer=fighter("healer","party",[remove,"revivify"],{position:{x:1,y:2}})
    const c=await encounter(mummy,fist,[healer])
    c.state.options.useDeathSaves=true
    c.target.maxHP=c.target.baseMaxHP=8
    c.target.currentHP=3
    c.attack(18,1)
    const ctx={...c,actor:healer,action:healer.actions.find(a=>a.srd?.key===remove)}
    const revive=healer.actions.find(a=>a.srd?.key==="revivify")
    const before=structuredClone(healer.spellSlots)
    assert.ok(srdActionScore(ctx)>0)
    assert.deepEqual(healer.spellSlots,before)
    assert.equal(healer.resourcesUsed,0)
    c.target.disintegrated=true
    assert.equal(srdTargets(ctx).length,0)
    c.target.disintegrated=false
    c.state.round+=11
    assert.equal(srdTargets(ctx).length,0)
    c.state.round-=11
    revive.disabled=true
    assert.equal(srdActionScore(ctx),0)
    revive.disabled=false
    for(const slot of Object.values(healer.spellSlots)) slot.value=0
    healer.spellSlots[3].value=1
    assert.equal(srdActionScore(ctx),0)
    assert.equal(healer.spellSlots[3].value,1)
    assert.equal(healer.resourcesUsed,0)
    const other=fighter("other","party",["revivify"],{position:{x:1,y:2}})
    c.state.combatants.push(other)
    assert.ok(srdActionScore(ctx)>0)
    other.engaged=false
    assert.equal(srdActionScore(ctx),0)
})

const glare="dreadful-glare", gaze="Dreadful Glare", multi="Multiattack"
const getGlare=(actor,slot="action")=>actor.actions.find(a=>a.srd?.key===glare && a.actionSlot===slot)
const prepared=async(name=mummy,extra=[],keys=[])=>{
    const c=await encounter(name,gaze,extra,keys)
    assert.equal(c.action?.srd?.key,glare)
    c.actor.actionSlotsRemaining=1
    return c
}
const conditions=target=>target.conditions.map(t=>t.id).sort()
const playTurn=(c,actor)=>{
    srdEvent({...c,actor},"start")
    srdEvent({...c,actor},"end")
}

check("Dreadful Glare compares the final Wisdom save and ends at the end of the mummy's next turn",async()=>{
    for(const [name,dc] of [[mummy,11],[lord,16]]) {
        for (const margin of [0,4,5]) {
            const c=await prepared(name)
            const {actor,action,target,state,roller}=c
            assert.equal(action.saveDC,dc)
            assert.equal(action.saveAbility,"wis")
            assert.equal(action.range,60)
            assert.equal(action.srd.magical,true)
            assert.equal(getGlare(actor,"legendary")?.legendaryCost,name===lord?1:undefined)
            const modes=[]
            target.srd.monster={magicResistance:true}
            roller.d20=mode=>{modes.push(mode);return dc-margin}
            assert.ok(resolveSrdAction(c))
            assert.equal(modes.length,1)
            assert.equal(modes[0].advantage,true)
            assert.equal(actor.actionSlotsRemaining,0)
            assert.equal(actor.resourcesUsed,0)
            const applied=!margin?[]:margin===4?["frightened"]:["frightened","paralyzed"]
            assert.deepEqual(conditions(target),applied)
            srdEvent(c,"end")
            playTurn(c,target)
            assert.deepEqual(conditions(target),applied)
            state.round++
            srdEvent(c,"start")
            assert.deepEqual(conditions(target),applied)
            srdEvent(c,"end")
            assert.deepEqual(conditions(target),[])
            assert.equal(srdTargets(c).includes(target),margin!==0)
        }
    }
})

check("Glare paralysis depends on expended inspiration, luck and the final reroll",async()=>{
    for(const source of ["bardic-inspiration","dark-ones-own-luck","indomitable"]) {
        const c=await prepared(mummy,[],source==="bardic-inspiration"?[]:[source])
        const {target}=c
        if (source==="bardic-inspiration") attach({...c,actor:target,action:{id:source,tags:[],srd:{key:source}}},target,{key:source})
        else {
            target.srd.poolKeys[source]=source
            target.pools[source]=1
        }
        const rolls=[6,8]
        c.roller.d20=()=>rolls.shift()
        c.roller.die=()=>2
        assert.ok(resolveSrdAction(c))
        assert.deepEqual(conditions(target),["frightened"],source)
        if (source==="bardic-inspiration") assert.ok(!effect(target,source))
        else assert.equal(target.pools[source],0)
    }
})

check("Glare succeeds across the relevant family only, independent of source and other simulations",async()=>{
    for(const [first,immune] of [[mummy,false],[lord,true]]) {
        const c=await prepared(first)
        c.roller.d20=()=>20
        assert.ok(resolveSrdAction(c))
        const next=async name=>{
            const a=await monster(name,{id:"new-"+name,position:{x:3,y:1}})
            return {...c,actor:a,action:getGlare(a)}
        }
        const lesser=await next(mummy),higher=await next(lord)
        assert.equal(srdTargets(lesser).length,0)
        assert.equal(srdTargets(higher).includes(c.target),!immune)
        assert.equal(srdTargets(await prepared()).length,1)
        c.state.round+=14400
        assert.ok(srdTargets(lesser).includes(c.target))
        assert.ok(srdTargets(higher).includes(c.target))
    }
})

check("Glare is magical, uses mutual vision within 60 ft, and checks protections separately",async()=>{
    for(const deny of [
        c=>c.actor.conditions.push({id:"blinded"}),c=>c.target.conditions.push({id:"blinded"}),
        c=>c.target.position.x=16,c=>c.target.engaged=false,c=>c.target.hidden=true,
        c=>c.target.conditionImmunities.push("frightened","paralyzed"),
        c=>c.target.srdIsolated=true,c=>c.actor.srdIsolated=true,
        c=>{c.target.srd.wards={freeAction:true};c.target.conditionImmunities.push("frightened")}
    ]) {
        const c=await prepared()
        deny(c)
        assert.equal(srdTargets(c).length,0,String(deny))
        assert.equal(resolveSrdAction(c),false)
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
    for(const protectedId of ["frightened","paralyzed"]) {
        const c=await prepared()
        c.target.position.x=14
        c.target.conditionImmunities.push(protectedId)
        c.roller.d20=()=>1
        assert.ok(resolveSrdAction(c))
        assert.deepEqual(conditions(c.target),[protectedId==="paralyzed"?"frightened":"paralyzed"])
    }
})

check("Mummy multiattack pays once, applies gaze first, then makes one fist with the normal curse",async()=>{
    for (const [name,critical] of [[mummy,23],[lord,40]]) {
        const c=await encounter(name,multi)
        const {actor,sim,state,target,action}=c
        const look=getGlare(actor)
        actor.actionSlotsRemaining=2
        assert.equal(action?.attacks.length,1)
        assert.equal(action?.components.length,1)
        assert.equal(action?.srd?.glareId,look.id)
        assert.equal(srdActionScore({...c,action:look}),0)
        if (name===mummy) assert.equal(sim.chooseAction(state,actor)?.id,action.id)
        state.options.showDebugRun=true
        assert.equal(c.attack(2,18,5),critical)
        assert.deepEqual(conditions(target),["frightened","paralyzed"])
        assert.equal(target.srdMummyRot,true)
        assert.equal(c.modes.length,3)
        assert.ok(c.modes[1].advantage)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(actor.actionUses[look.name],1)
        assert.equal(actor.actionUses[action.name],1)
        assert.equal(actor.legendaryActionsRemaining,name===lord?3:0)
        assert.ok(state.events.some(t=>t.type==="action" && t.actionId===look.id))
    }
})

check("An unavailable glare never cancels a legal fist or activates a disabled monster action",async()=>{
    for (const deny of [c=>getGlare(c.actor).disabled=true,c=>c.target.conditions.push({id:"blinded"}),
        c=>c.target.conditionImmunities.push("frightened","paralyzed")]) {
        const c=await encounter(mummy,multi)
        assert.ok(c.action?.components?.length)
        deny(c)
        assert.equal(c.attack(16,12),13)
        assert.equal(c.actor.actionUses[gaze],undefined)
        assert.equal(c.modes.length,2)
        assert.ok(!c.target.srdMummyRot)
    }
    const c=await encounter(mummy,multi)
    c.target.position.x=11
    assert.equal(c.sim.chooseAction(c.state,c.actor)?.srd?.key,glare)
    assert.ok(!c.sim.canActionAffectAnyTarget(c.state,c.actor,c.action))
    assert.equal(c.actor.actionUses[gaze],undefined)
})

check("The lord can glare at range as one legendary action without spending the next main action or a slot",async()=>{
    const c=await prepared(lord)
    const {actor,target,state,roller,roundStats,sim}=c
    const look=getGlare(actor,"legendary")
    assert.ok(look && look.id!==c.action.id)
    assert.equal(look.sourceId,"MVq9wNMasHT5Cr1J")
    target.position.x=11
    assert.equal(sim.chooseLegendaryAction(state,actor)?.id,look.id)
    const before=structuredClone(actor.spellSlots)
    roller.d20=()=>9
    sim.resolveLegendaryActions(state,target,roller,roundStats)
    assert.deepEqual(conditions(target),["frightened","paralyzed"])
    assert.equal(target.currentHP,120)
    assert.equal(actor.legendaryActionsRemaining,2)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.deepEqual(actor.spellSlots,before)
    assert.equal(sim.chooseLegendaryAction(state,actor),null)
    target.position.x=1
    assert.equal(sim.chooseLegendaryAction(state,actor)?.type,"attack")
})

check("Exact glare, sequence and legendary sources survive translation but reject disabled or repriced variants",async()=>{
    const source=await rawMonster(lord)
    const get=(d,k)=>d.items.find(t=>t.system.identifier===k)
    for (const key of [glare,"multiattack","attack"]) {
        const pick=a=>key===glare?getGlare(a):key==="attack"?getGlare(a,"legendary"):a.actions.find(t=>t.srd?.glareId)
        for(const change of [
            d=>d._stats.compendiumSource="Compendium.other.npc.Actor."+d._id,
            d=>d.system.source.rules="2024",(d,i)=>i.system.source.rules="2024",
            (d,i)=>i._stats.compendiumSource="Compendium.fake",(d,i)=>i.id=i._id="foreign",
            (d,i)=>i.system.uses.max="1",(d,i,a)=>a.disabled=true,(d,i,a)=>a.activation.value=2,
            (d,i,a)=>a.uses.max="2",(d,i,a)=>a.consumption.targets.push({type:"itemUses",value:1}),
            (d,i,a)=>a._id="foreign",...(key===glare?[(d,i,a)=>a.range.value="90",(d,i,a)=>a.save.ability=["cha"],
                (d,i,a)=>a.save.dc.formula="17",(d,i,a)=>a.effects=[]]:[])
        ]) {
            const d=structuredClone(source),i=get(d,key)
            change(d,i,Object.values(i.system.activities)[0])
            assert.ok(!pick(adapt(d)),key+" "+change)
        }
    }
    for (const i of source.items) if (["multiattack",glare,"attack","rotting-fist"].includes(i.system.identifier)) {
        i.name="Перевод "+i.id
        i.system.description.value="Перевод"
    }
    const a=adapt(source)
    assert.ok(a.actions.some(t=>t.srd?.glareId))
    assert.ok(getGlare(a,"legendary"))
    assert.ok(a.actions.some(t=>t.actionSlot==="legendary" && t.hitSave?.mummyRot))
})

check("Glare cannot cross a scene wall, darkness without darkvision or either endpoint of antimagic",async()=>{
    for(const restriction of ["none","wall","dark","actor","target"]) {
        const wall={id:"stone",c:[400,0,400,1500],move:20,sight:20,light:20,sound:20}
        const c=verticalScene([],{x:7,walls:restriction==="wall"?[wall]:[],globalLight:restriction!=="dark"})
        const actor=c.target,target=c.actor
        Object.assign(actor,await monster(mummy),{id:actor.id,position:actor.position,memory:actor.memory,engaged:true})
        const ctx={...c,actor,target,action:getGlare(actor)}
        if (restriction==="actor" || restriction==="target") {
            c.state.srdAntimagic=new Set([{actor:ctx[restriction],zone:{radius:10}}])
        }
        assert.equal(srdTargets(ctx).includes(target),restriction==="none",restriction)
        if (restriction!=="none") assert.equal(resolveSrdAction(ctx),false)
    }
})

check("Separate mummies keep independent conditions and an adjacent victim receives the first glare",async()=>{
    const other=await monster(mummy,{id:"other",position:{x:1,y:2}})
    const far=fighter("far","party",[],{currentHP:3,position:{x:11,y:1}})
    const c=await prepared(mummy,[other,far])
    const {target}=c
    c.roller.d20=()=>4
    assert.ok(resolveSrdAction(c))
    const next={...c,actor:other,action:getGlare(other)}
    assert.ok(resolveSrdAction(next))
    assert.equal(far.conditions.length,0)
    assert.equal(target.conditions.length,4)
    playTurn(c,c.actor)
    assert.deepEqual(conditions(target),["frightened","paralyzed"])
    assert.ok(target.conditions.every(t=>t.sourceCombatantId===other.id))
    playTurn(c,other)
    assert.equal(target.conditions.length,0)
})

check("When the only melee opponent cannot see, glare can pick a different legal target",async()=>{
    const far=fighter("far","party",[],{position:{x:11,y:1}})
    const c=await encounter(mummy,multi,[far])
    c.target.conditions.push({id:"blinded"})
    far.saveBonuses.wis=0
    assert.equal(c.attack(6,17,12),13)
    assert.deepEqual(conditions(far),["frightened","paralyzed"])
    assert.deepEqual(conditions(c.target),["blinded"])
    assert.equal(far.currentHP,120)
    assert.equal(c.actor.actionUses[multi],1)
})

check("If the mummy dies, the gaze still ends at its next initiative without an action or a legendary trigger",async()=>{
    const other=fighter("survivor","enemy",[],{position:{x:4,y:1}})
    const c=await prepared(mummy,[other])
    const {sim,state,actor,target,roller,roundStats}=c
    roller.d20=()=>3
    assert.ok(resolveSrdAction(c))
    sim.applyDamage(state,target,actor,{name:"Hit",type:"damage",damageType:"force",tags:[]},500,roundStats,{roller})
    assert.ok(actor.dead)
    assert.equal(sim.getWinner(state),null)
    assert.deepEqual(conditions(target),["frightened","paralyzed"])
    playTurn(c,other)
    assert.deepEqual(conditions(target),["frightened","paralyzed"])
    state.round++
    assert.ok(sim.getTurnOrder(state,true).includes(actor))
    const actions={...actor.actionUses}
    assert.equal(sim.runTurn(state,actor,roller,roundStats),false)
    assert.deepEqual(actor.actionUses,actions)
    assert.deepEqual(conditions(target),[])
    assert.ok(!actor.srdDeferredTimers?.size)
})

check("Brave, Steel Will and Countercharm each grant advantage against the gaze",async()=>{
    for(const feature of ["brave","steel-will","countercharm"]) {
        const c=await prepared()
        const {target}=c
        if(feature==="countercharm") attach({...c,actor:target,action:{id:feature,tags:[],srd:{key:feature}}},target,{key:feature})
        else target.srd.features[feature]=true
        const flags=[]
        c.roller.d20=mode=>{flags.push(mode.advantage);return 15}
        assert.ok(resolveSrdAction(c))
        assert.deepEqual(flags,[true],feature)
    }
})
