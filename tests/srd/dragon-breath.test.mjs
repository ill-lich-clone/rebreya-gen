import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {srdActionScore,srdTargets,srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {has,detach,attach,effect} from "../../scripts/srd/core.mjs"
import {delaySpell,markCompulsion} from "../../scripts/srd/compulsion.mjs"
import {mageArmorClass} from "../../scripts/srd/armor.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {fighter} from "./duel.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {cards} from "../../tools/combat-bestiary.mjs"

const profiles={brass:["sleep-breath","con"],bronze:["repulsion-breath","str"],copper:["slowing-breath","con"],
    gold:["weakening-breath","str"],silver:["paralyzing-breath","con"]}
const card=d=>d.items.find(i=>i.system.identifier==="breath-weapons")
const read=d=>Adapter.fromActor(d,{team:"enemy"})
const variants=a=>a.actions.filter(x=>x.srd?.dragonAction && x.srd?.key!=="frightful-presence")
const second=a=>variants(a).find(x=>x.type==="srd")
const first=a=>variants(a).find(x=>x.type==="save")
const roll=(c,n)=>c.roller.d20Result=m=>{
    c.modes.push({...m})
    return {rolls:[n],value:n,mode:"normal"}
}
const end=(c,actor=c.target)=>srdEvent({...c,actor},"end")
async function duel(metal,extra=[],keys=[],name="Adult "+metal+" Dragon"){
    const c=await encounter(name,"Breath Weapons",extra,keys)
    const {actor,target,state}=c
    actor.position={x:1,y:2}
    actor.actionSlotsRemaining=1
    target.position={x:5,y:3}
    target.reactionAvailable=true
    c.action=second(actor)
    assert.ok(c.action,metal)
    state.options.useTacticalVariance=false
    state.turn={actor}
    roll(c,1)
    return c
}

check("twenty 2014 breath cards expose 40 executable choices, mapped individually by activity, even after translation",async()=>{
    const {monsters}=await readPacks(["monsters"])
    const docs=monsters.filter(card)
    assert.equal(docs.length,20)
    for (const d of docs) {
        const i=card(d)
        const color=Object.keys(profiles).find(k=>d.system.identifier.includes(k))
        const [key,save]=profiles[color]
        const [damage,other]=Object.values(i.system.activities)
        i.name="Локализация"
        other.name="Другое дыхание"
        i.system.activities=Object.fromEntries([[other._id,other],[damage._id,damage]])
        const before=structuredClone(d),a=read(d),x=first(a),y=second(a)
        assert.equal(variants(a).length,2,d.name)
        assert.equal(x.type,"save")
        assert.ok(x.executable && y.executable && !y.disabled && !x.disabled)
        assert.equal(y.srd.key,key)
        assert.equal(y.saveAbility,save)
        assert.equal(y.saveDC,8+a.proficiencyBonus+a.abilityMods.con)
        assert.equal(y.range,+other.target.template.size)
        assert.equal(y.areaSize,y.range)
        assert.equal(y.aoeShape,"cone")
        assert.equal(y.actionSlot,"action")
        assert.ok(!y.tags.includes("spell") && y.name.includes(other.name))
        assert.equal(y.recharge,5)
        assert.equal(y.rechargeKey,i._id)
        assert.equal(x.rechargeKey,y.rechargeKey)
        assert.notEqual(x.id,y.id)
        assert.equal(y.sourceId,x.sourceId)
        assert.ok(!x.costs.length && !y.costs.length)
        assert.ok(cards(d,a).find(r=>r.key==="breath-weapons").mapped)
        a.actions=a.actions.filter(t=>t!==y)
        assert.ok(!cards(d,a).find(r=>r.key==="breath-weapons").mapped)
        assert.deepEqual(d,before)
        other.disabled=true
        assert.equal(variants(read(d)).length,1)
        other.disabled=false
        damage.disabled=true
        assert.equal(variants(read(d)).length,1)
        assert.ok(second(read(d)))
    }
})

check("a wrong owner, foreign source, 2024, missing save, changed activation or disabled breath cannot grow a second effect",async()=>{
    for(const alter of [
        d=>d._stats.compendiumSource="Compendium.foreign.monsters.Actor.MO382D2sxtAIuUC5",
        d=>d.system.source.rules="2024",d=>card(d).system.source.rules="2024",
        d=>card(d)._stats.compendiumSource="Compendium.dnd5e.monsterfeatures.other",
        (d,b)=>b._id="custom",(d,b)=>b.save.ability=[], (d,b)=>b.activation.type="bonus",
        (d,b)=>b.target.template.type="line",(d,b)=>b.disabled=true
    ]){
        const d=await rawMonster("Adult Gold Dragon"),b=Object.values(card(d).system.activities)[1]
        alter(d,b)
        assert.ok(!second(read(d)))
        assert.ok(!read(d).actions.some(x=>x.sourceId===card(d)._id && x.srd?.key==="weakening-breath"))
    }
})

check("bronze wyrmling's inherited 120 ft line is 40 ft, authored sizes, dice, DC and older dragons remain intact",async()=>{
    const d=await rawMonster("Bronze Dragon Wyrmling")
    const [x,y]=Object.values(card(d).system.activities)
    assert.equal(+x.target.template.size,120)
    const action=first(read(d))
    assert.deepEqual([action.range,action.areaSize,action.areaWidth,action.damageFormula],[40,40,5,"3d10"])
    assert.equal(+x.target.template.size,120)
    x.target.template.size="55"
    x.damage.parts[0].number=6
    y.target.template.size="25"
    y.save.dc={calculation:"",formula:"17"}
    const changed=read(d)
    assert.deepEqual([first(changed).range,first(changed).areaSize,first(changed).damageFormula],[55,55,"6d10"])
    assert.deepEqual([second(changed).range,second(changed).saveDC],[25,17])
    assert.equal(first(read(await rawMonster("Ancient Bronze Dragon"))).areaSize,120)
})

check("using either breath spends one action and locks both until the same 5–6 recharge roll succeeds",async()=>{
    for(const pick of [first,second]){
        const c=await duel("Gold"),{sim,state,actor,roller,roundStats}=c
        const x=pick(actor),pair=variants(actor)
        const available=()=>pair.filter(t=>sim.isActionAvailable(t,state.options,actor)).length
        assert.equal(available(),2)
        assert.ok(sim.resolveTurnAction(state,actor,x,roller,roundStats))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.ok(pair.every(t=>!t.rechargeCharged))
        actor.actionSlotsRemaining=1
        assert.equal(available(),0)
        assert.ok(!sim.resolveTurnAction(state,actor,pair.find(t=>t!==x),roller,roundStats))
        assert.equal(actor.actionSlotsRemaining,1)
        let rolls=0
        for (const face of [4,5]){
            sim.rollRecharges(actor,{die:sides=>{assert.equal(sides,6);rolls++;return face}},state.options,state)
            assert.equal(available(),face===4?0:2)
        }
        assert.equal(rolls,2)
    }
    const d=await rawMonster("Adult Copper Dragon")
    card(d).system.uses.spent=1
    const a=read(d),c=await duel("Copper")
    for (const x of variants(a)) {
        assert.equal(x.rechargeCharged,false)
        assert.equal(c.sim.isActionAvailable(x,{...c.state.options,useRecharge:false},a),true)
    }
})

check("the paralyzing gas uses Constitution, is nonmagical and repeats at the end of each target's own turn",async()=>{
    const extra=fighter("extra","party",[],{position:{x:6,y:3},saveBonuses:{con:0}})
    const c=await duel("Silver",[extra]),{actor,target,action,state}=c
    target.srd.monster={magicResistance:true}
    extra.srd.wards={dragonScale:true}
    assert.ok(resolveSrdAction(c))
    assert.ok(has(target,"paralyzed") && has(extra,"paralyzed"))
    const paralysis=effect(target,action.srd.key)
    assert.equal(paralysis.remaining,10)
    assert.deepEqual(c.modes.map(m=>m.advantage).sort(),[false,true])
    assert.ok(!actor.concentration)
    roll(c,20)
    end(c,extra)
    assert.ok(has(target,"paralyzed") && !has(extra,"paralyzed"))
    assert.equal(c.modes.at(-1).advantage,true)
    state.srdTurn++
    end(c)
    assert.ok(!has(target,"paralyzed") && !state.srdEffects.size)
})

check("sleep gas is not a spell or hp pool, wakes on damage or an adjacent ally's action, and varies by age",async()=>{
    for(const [name,rounds] of [["Brass Dragon Wyrmling",10],["Young Brass Dragon",50],["Adult Brass Dragon",100],["Ancient Brass Dragon",100]]){
        const c=await duel("Brass",[],[],name),{actor,target,state,sim,roundStats,roller}=c
        target.position={x:actor.position.x+actor.size.width+1,y:2}
        target.currentHP=target.maxHP=700
        target.conditionImmunities.push("charmed")
        assert.ok(resolveSrdAction(c),name)
        assert.ok(has(target,"unconscious"))
        assert.equal(effect(target,c.action.srd.key).remaining,rounds)
        roll(c,20)
        end(c)
        assert.ok(has(target,"unconscious"))
        if(rounds===100) {
            const ally=fighter("friend","party",[],{position:{x:target.position.x,y:3}})
            ally.actionSlotsRemaining=1
            state.combatants.push(ally)
            assert.ok(srdEvent({...c,actor:ally},"wakeAlly"))
            assert.equal(ally.actionSlotsRemaining,0)
        } else sim.applyDamage(state,actor,target,{name:"Damage",type:"attack",tags:["weaponAttack"]},1,roundStats,{roller})
        assert.ok(!has(target,"unconscious") && !state.srdWakeable?.size)
    }
})

check("weakening gas penalizes Strength only, including its own repeat save",async()=>{
    const c=await duel("Gold"),{actor,target,state,sim}=c
    assert.ok(resolveSrdAction(c))
    const chance=ability=>sim.estimatedAttackChance(state,target,actor,{type:"attack",attackBonus:11,tags:[ability]},false)
    assert.ok(chance("str")<chance("dex"))
    for(const ability of ["str","dex","wis","con"]){
        assert.equal(checkMode(c,target,ability).disadvantage,ability==="str")
        assert.equal(sim.saveRollMode(target,ability,state).disadvantage,ability==="str")
    }
    state.options.useAdvantage=false
    assert.equal(chance("str"),chance("dex"))
    state.options.useAdvantage=true
    target.saveBonuses.str=10
    roll(c,20)
    end(c)
    assert.ok(c.modes.at(-1).disadvantage)
    assert.equal(chance("str"),chance("dex"))
    assert.ok(!checkMode(c,target,"str").disadvantage)
})

check("copper breath halves speed, locks reactions and limits actions/attacks without the spell's AC and casting costs",async()=>{
    for (const magicalFirst of [false,true]){
        const c=await duel("Copper"),{actor,target,state,sim,roller,roundStats}=c
        const ac=target.AC,base=mageArmorClass(target),speed=target.speed
        const slow=()=>{
            const action={srd:{key:"slow"},tags:["spell"],saveDC:18,id:"slow",name:"Замедление"}
            const e=attach({...c,action},target)
            target.AC-=2
            markCompulsion(e)
            return e
        }
        let spell=magicalFirst && slow()
        assert.ok(resolveSrdAction(c))
        const breath=effect(target,"slowing-breath")
        assert.ok(breath)
        if(!magicalFirst) spell=slow()
        assert.equal(target.AC,ac-2)
        assert.equal(target.speed,Math.floor(speed/2))
        detach(c,magicalFirst?breath:spell)
        assert.ok(target.srdSlowed && !target.reactionAvailable)
        assert.equal(target.speed,Math.floor(speed/2))
        assert.equal(target.AC,magicalFirst?ac-2:ac)
        assert.equal(mageArmorClass(target),magicalFirst?base-2:base)
        if (!magicalFirst) {
            assert.equal(delaySpell({...c,actor:target,action:spell.action,roller:{d20:()=>18}},3),false)
            target.turnSpellCast={}
            target.bonusSpent=false
            target.actionSlotsRemaining=2
            const melee=new CombatActionModel({name:"Test",type:"attack",tags:["melee","str"],range:10,attackCount:3,
                attackBonus:12,damageFormula:"1",damageType:"piercing"})
            state.turn={actor:target}
            target.actions=[melee]
            roll(c,1)
            const before=c.modes.length
            assert.ok(sim.resolveTurnAction(state,target,melee,roller,roundStats))
            assert.equal(c.modes.length-before,1)
            assert.ok(target.bonusSpent && target.actionSlotsRemaining===0)
        }
        detach(c,magicalFirst?spell:breath)
        assert.ok(!target.srdSlowed && target.reactionAvailable)
        assert.equal(target.speed,speed)
        assert.equal(target.AC,ac)
    }
})

function scene(c,x){
    const snapshot=captureScene({id:"map",width:2700,height:1100,grid:{type:1,size:100,distance:5,units:"ft"},
        walls:[{id:"barrier",c:[x*100,0,x*100,1100],move:20,sight:20,sound:20,light:20}],
        environment:{globalLight:{enabled:true,bright:true}}})
    c.actor.start=c.target.start=true
    startEncounter(c.sim,c.state,snapshot)
    c.state.turn={actor:c.actor}
    c.state.roller=c.roller
}
check("repulsion breath respects age, collision, full cover and a single price",async()=>{
    for(const [name,distance] of [["Bronze Dragon Wyrmling",30],["Young Bronze Dragon",40],["Adult Bronze Dragon",60],["Ancient Bronze Dragon",60]]){
        const c=await duel("Bronze",[],[],name)
        c.actor.size={width:1,height:1}
        c.target.position={x:3,y:2}
        assert.ok(resolveSrdAction(c),name)
        assert.equal(c.target.position.x,3+distance/5)
        assert.equal(c.actor.actionSlotsRemaining,0)
    }
    const c=await duel("Bronze")
    scene(c,8)
    assert.ok(resolveSrdAction(c))
    assert.equal(c.target.position.x,7)
    const stopped=await duel("Bronze")
    scene(stopped,5)
    assert.equal(srdTargets(stopped).length,0)
    assert.ok(!resolveSrdAction(stopped))
    assert.ok(stopped.action.rechargeCharged)
    assert.equal(stopped.actor.actionSlotsRemaining,1)
})

check("AI chooses useful breath against damage immunity and avoids allied costs, duplicate control and immune targets",async()=>{
    const c=await duel("Silver"),{actor,target,state,sim,action}=c
    actor.actions=variants(actor)
    target.immunities.push("cold")
    assert.ok(srdActionScore(c)>0)
    assert.equal(sim.chooseAction(state,actor)?.id,action.id)
    target.conditionImmunities.push("paralyzed")
    assert.equal(srdActionScore(c),0)
    target.conditionImmunities.pop()
    const ally=fighter("friend","enemy",[],{position:{x:6,y:3},saveBonuses:{con:0}})
    state.combatants.push(ally)
    assert.equal(srdActionScore(c),0)
    state.combatants.pop()
    assert.ok(resolveSrdAction(c))
    for(const x of actor.actions)x.rechargeCharged=true
    actor.actionSlotsRemaining=1
    assert.equal(srdActionScore(c),0)
})

check("an unknown creature in the cone changes the effect, never the decision or its score",async()=>{
    for (const hidden of [true,false]) {
        const other=fighter("unknown","party",[],{position:{x:6,y:3},saveBonuses:{con:0}})
        const c=await duel("Silver",[other]),{sim,state,target,actor}=c
        scene(c,18)
        other.hidden=hidden
        other.engaged=hidden
        const score=sim.saveRollMode.bind(sim),members=[]
        sim.saveRollMode=(t,...args)=>{members.push(t.id);return score(t,...args)}
        const value=srdActionScore(c)
        assert.ok(value>0)
        assert.deepEqual(members,[target.id])
        target.conditionImmunities.push("paralyzed")
        assert.equal(srdActionScore(c),0)
        assert.deepEqual(srdTargets(c),[])
        assert.equal(resolveSrdAction(c),false)
        assert.ok(c.action.rechargeCharged && actor.actionSlotsRemaining===1)
        target.conditionImmunities.pop()
        assert.equal(srdActionScore(c),value)
        assert.ok(resolveSrdAction(c))
        assert.ok(has(target,"paralyzed") && has(other,"paralyzed"))
        assert.ok(other.engaged)
        assert.ok(state.srdEffects.size>=2)
    }
})

check("the best direction is chosen among vulnerable creatures, even against a larger immune group",async()=>{
    const b=fighter("b","party",[],{position:{x:6,y:3},conditionImmunities:["paralyzed"]})
    const v=fighter("v","party",[],{position:{x:0,y:3},saveBonuses:{con:0}})
    const c=await duel("Silver",[b,v])
    c.target.conditionImmunities.push("paralyzed")
    b.conditionImmunities=["paralyzed"]
    assert.ok(srdActionScore(c)>0)
    assert.deepEqual(srdTargets(c).map(t=>t.id),[v.id])
    assert.ok(resolveSrdAction(c))
    assert.ok(has(v,"paralyzed") && !has(b,"paralyzed"))
})

check("landing damage wakes the subject of sleep breath even in the same action",async()=>{
    for(const height of [20,5]){
        const c=await duel("Brass")
        const {target}=c
        target.flying=true
        target.movement.fly=40
        target.position.elevation=height
        assert.ok(resolveSrdAction(c))
        assert.equal(target.position.elevation,0)
        assert.equal(target.currentHP<target.maxHP,height>5)
        assert.equal(has(target,"unconscious"),height===5)
        assert.equal(!!c.state.srdWakeable?.size,height===5)
    }
})
