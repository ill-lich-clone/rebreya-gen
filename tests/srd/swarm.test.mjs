import test,{before} from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {webShape} from "../../scripts/scene/web.mjs"
import {startEncounter,travelStep} from "../../scripts/combat/scene-combat.mjs"
import {heal,canRegainHP,canSee} from "../../scripts/srd/core.mjs"
import {treat,treatmentsFor} from "../../scripts/srd/restoration.mjs"
import {offerTemporaryHP} from "../../scripts/combat/temporary-hp.mjs"
import {summonIndex} from "../../scripts/srd/summon-catalog.mjs"
import {eligibleSource} from "../../tools/compile-summons.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"

const check=existsSync(packDirectory)?test:test.skip
const spec={spiders:"4d4",rats:"2d6",centipedes:"4d4",piranhas:"4d6",bats:"2d4",insects:"4d4",
    "venomous-snakes":"2d6",wasps:"4d4",beetles:"4d4",ravens:"2d6"}
let pack
before(async()=>{
    if (existsSync(packDirectory)) {
        const {monsters}=await readPacks(["monsters"])
        pack=monsters.filter(m=>m.system.details.type?.swarm)
    }
})
function read(kind,change=()=>{}) {
    const d=structuredClone(pack.find(m=>m.system.identifier==="swarm-of-"+kind))
    d.id=d._id
    for(const i of d.items)i.id=i._id
    const hit=d.items.find(i=>i.type==="weapon")
    const attack=Object.values(hit.system.activities)[0]
    change(d,hit,attack)
    const before=JSON.stringify(d)
    const a=imported(d)
    assert.equal(JSON.stringify(d),before)
    return a
}

const bite=a=>a.actions.find(t=>t.type==="attack")
check("every real 2014 swarm gets one usable zero-reach bite or beak with actual dice and individual beasts stay separate",()=>{
    assert.equal(pack.length,10)
    for(const [key,dice] of Object.entries(spec)){
        const actor=read(key),a=bite(actor)
        assert.ok(a.executable && !a.disabled,key+" "+a.unsupportedFormula)
        assert.ok(actor.srd.monster.swarm)
        assert.equal(actor.actions.filter(a=>a.executable && !a.disabled).length,1)
        assert.equal(a.attacks[0].damageParts[0].formula,dice)
        assert.equal(a.damageFormula,dice)
        assert.equal(a.reach,0)
        assert.equal(a.attacks[0].reach,0)
        assert.equal(a.srd.bloodiedDice,dice[0]/2+dice.slice(1))
        assert.ok(!actor.srd.species)
    }
    for(const m of pack) {
        assert.equal(eligibleSource(m),false)
        assert.ok(!summonIndex.some(t=>t.id===m._id))
    }
})

check("localization, HP and prepared totals keep the actor's original dynamic dice and other typed parts",()=>{
    for(const key of ["rats","insects"]) for(const prior of [true,false]){
        const actor=read(key,(d,item,a)=>{
            d._stats.compendiumSource="Compendium.dnd5e.monsters.Actor."+d._id
            d.id="WorldCopy"
            d.system.identifier="translated"
            item.name="Перевод"
            item.system.identifier="custom"
            d.system.attributes.hp.value=prior?1:20
            d.getRollData=()=>({statuses:{bloodied:prior?1:0}})
            const original=spec[key]
            a.labels={damages:[{formula:(prior?original[0]/2:original[0])+original.slice(1)+" + 2",type:"piercing"},
                {formula:"1d4",type:"fire"}]}
        })
        const hit=bite(actor)
        assert.ok(hit.executable && hit.srd?.bloodiedDice && actor.srd.monster.swarm)
        assert.equal(hit.damageParts[0].formula,spec[key]+" + 2")
        assert.deepEqual(hit.damageParts[1],{formula:"1d4",type:"fire"})
    }
})

check("custom edits, unknown formulas, changed activities, wrong sources and 2024 lookalikes do not acquire a swarm attack",()=>{
    for(const change of [d=>d._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.XXXXXXXXXXXXXXXZ",
        d=>d.system.source.rules="2024",d=>d.system.details.type.swarm="",(d,i)=>i.id="wrong",
        (d,i,a)=>a._id="other",(d,i)=>i.system.source.rules="2024",(d,i)=>i.system.damage.base.custom.formula="(2 - (@statuses.fake))d6",
        (d,i)=>i.system.damage.base.custom.formula="(2 - (@statuses.bloodied))d8",
        (d,i)=>i.system.range.reach=5,(d,i,a)=>a.damage.includeBase=false]){
        const actor=read("rats",change)
        assert.ok(!bite(actor)?.srd?.bloodiedDice,String(change))
    }
    const custom=read("rats",(d,i)=>i.system.damage.base.custom.formula="2d6 + 7")
    assert.equal(bite(custom).damageFormula,"2d6 + 7")
    assert.ok(!bite(custom).srd?.bloodiedDice)
})

function duel(key="rats",change) {
    const c=trial(read(key,change))
    c.target.position={...c.actor.position}
    c.target.AC=1
    c.action=bite(c.actor)
    c.roller.die=s=>s===20?15:1
    c.strike=(critical=false,part=c.action.attacks[0])=>{
        const hp=c.target.currentHP
        c.roller.die=s=>s===20?(critical?20:15):1
        assert.ok(c.sim.resolveAttackDamage(c.state,c.actor,c.target,c.action,c.roller,c.roundStats,part))
        return hp-c.target.currentHP
    }
    return c
}

check("the same swarm uses the current HP threshold on every strike, preview, reaction and critical",()=>{
    for(const [kind,dice] of Object.entries(spec)) {
        const c=duel(kind)
        const {sim,state,actor,action,target}=c
        const full=+dice[0]
        const old=JSON.stringify(action)
        if (kind==="venomous-snakes") target.immunities=["poison"] // separate save below
        actor.currentHP=Math.floor(actor.maxHP/2)+1
        assert.equal(c.strike(),full,kind)
        assert.equal(c.strike(true),full*2,kind)
        const alternative=new CombatActionModel({name:"Фиксированный",type:"attack",tags:["melee","weaponAttack"],
            damageType:"piercing",damageFormula:String(dice==="4d6"?10:dice==="4d4"?7:dice==="2d6"?5:4),attackBonus:action.attackBonus})
        actor.actions.push(alternative)
        if(kind==="rats"){
            assert.ok(sim.chooseAction(state,actor)===action)
            assert.ok(sim.reactionAttack(state,actor,target)?.action===action)
        }
        c.hit(1,"force")
        assert.equal(actor.currentHP,Math.floor(actor.maxHP/2))
        assert.equal(c.strike(),full/2,kind)
        assert.equal(c.strike(true),full,kind)
        assert.equal(c.strike(false,action),full/2,kind)
        if(kind==="rats"){
            assert.ok(sim.chooseAction(state,actor)===alternative)
            assert.ok(sim.reactionAttack(state,actor,target)?.action===alternative)
        }
        actor.currentHP=1
        assert.equal(c.strike(),full/2,kind)
        assert.equal(JSON.stringify(action),old)
    }
})

check("the reduced main pool leaves independent bonuses, critical dice and typed resistance intact",()=>{
    const c=duel("rats",(d,i,a)=>{
        a.labels={damages:[{formula:"2d6 + 2",type:"piercing"},{formula:"1d4",type:"fire"}]}
    })
    c.actor.currentHP=1
    assert.equal(c.strike(),1+2+1)
    assert.equal(c.strike(true),2+2+2)
    c.target.resistances=["piercing"]
    assert.equal(c.strike(),1+1)
    assert.equal(c.strike(true),2+2)
})

check("venom keeps all 4d6 at 1 HP with an independent DC 10 Con save, unlimited and never critical",()=>{
    const c=duel("venomous-snakes")
    c.actor.currentHP=1
    assert.equal(c.action.hitSave.dc,10)
    assert.equal(c.action.hitSave.ability,"con")
    assert.equal(c.strike(),1+2)
    assert.equal(c.strike(true),2+2)
    c.target.saveBonuses.con=-15
    for(let i=0;i<3;i++)assert.equal(c.strike(),1+4)
    c.target.immunities=["poison"]
    assert.equal(c.strike(),1)
})

check("swarms cannot regain hit points or get a temporary pool",()=>{
    for (const kind of Object.keys(spec)) {
        const c=duel(kind)
        c.actor.currentHP=1
        assert.equal(canRegainHP(c.actor),false)
        heal(c,c.actor,30)
        assert.equal(c.actor.currentHP,1)
        assert.equal(offerTemporaryHP(c.actor,10,{}),false)
        assert.equal(c.actor.tempHP,0)
    }
})

function broughtDown({immune=[],hp=2,maxHP=40,saves=true}={}) {
    const c=duel("centipedes")
    c.target.team="party"
    c.actor.team="enemy"
    c.state.options.useDeathSaves=saves
    c.target.maxHP=maxHP
    c.target.currentHP=hp
    c.target.conditionImmunities=immune
    c.strike()
    return c
}
const has=(c,id)=>c.target.conditions.some(t=>t.id===id)
check("centipede bite stabilizes a dying PC and links paralysis to this poison even after healing",()=>{
    const c=broughtDown()
    assert.equal(c.target.currentHP,0)
    assert.equal(c.target.lifeState,"stable")
    assert.ok(has(c,"unconscious") && has(c,"poisoned") && has(c,"paralyzed"))
    heal(c,c.target,12)
    assert.equal(c.target.currentHP,12)
    assert.ok(!has(c,"unconscious") && has(c,"poisoned") && has(c,"paralyzed"))
    c.target.conditions.push({id:"paralyzed",sourceActionId:"other",sourceCombatantId:"other"})
    treat(c,c.target,treatmentsFor(c.target,"protection-from-poison",1))
    assert.ok(!has(c,"poisoned"))
    assert.deepEqual(c.target.conditions.map(x=>x.sourceActionId),["other"])
    assert.equal(c.target.srdEffects.length,0)
})

check("centipede venom lasts one hour and honors separate immunities, massive damage and the death setting",()=>{
    const c=broughtDown()
    heal(c,c.target,10)
    const entry=c.target.srdEffects.find(e=>e.condition?.includes("poisoned"))
    assert.equal(entry.remaining,600)
    for(const e of c.target.srdEffects)e.remaining=2
    for(let i=1;i<=2;i++) {
        c.state.srdTurn++
        c.event({...c,actor:c.target},"end")
        assert.equal(has(c,"poisoned"),i<2)
        assert.equal(has(c,"paralyzed"),i<2)
    }
    const p=broughtDown({immune:["poisoned"]})
    assert.equal(p.target.lifeState,"stable")
    assert.ok(!has(p,"poisoned") && !has(p,"paralyzed"))
    const t=broughtDown({immune:["paralyzed"]})
    assert.ok(has(t,"poisoned") && !has(t,"paralyzed"))
    for(const options of [{maxHP:2},{saves:false},{hp:6}]) {
        const d=broughtDown(options)
        assert.ok(!has(d,"poisoned") && !has(d,"paralyzed"))
        if(options.maxHP)assert.ok(d.target.dead)
        if(!options.hp && !options.maxHP)assert.equal(d.target.lifeState,"unstable")
    }
})

function stage(key="rats",{x=5,water=false,wall=false,door=0,locked=false,bright=true,scene=true,change,depth=0}={}) {
    const c=duel(key)
    const {actor,target,sim,state,action,roller,roundStats}=c
    actor.position={x:1,y:2,levelId:"base",elevation:0}
    target.position={x,y:2,levelId:"base",elevation:depth}
    target.start=true
    actor.movementSpent=target.movementSpent=0
    if (scene) {
        const snapshot=captureScene({id:"swarm",width:1200,height:500,levels:[{id:"base",elevation:{bottom:0,top:100}}],
            grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:bright,bright:true}},
            walls:wall||door?[{id:"entry",move:20,sight:20,sound:20,c:[300,0,300,500],door,ds:locked?2:0}]:[],
            regions:water?[{id:"pool",flags:{"rebreya-gen":{water:{depth:40,surface:10}}},
                shapes:[{type:"rectangle",x:0,y:0,width:1200,height:500}]}]:[]})
        change?.(snapshot,c)
        startEncounter(sim,state,snapshot)
    }
    c.world=state.world
    c.approach=()=>sim.prepareMovementForAction(state,actor,action,roller,roundStats)
    c.step=(a,x)=>travelStep(sim,state,a,{...a.position,x,cost:5},roller,roundStats,()=>30)
    c.reachable=()=>sim.canTarget(state,actor,target,action)
    c.path=()=>c.world.path(actor,target,0,state.combatants)
    return c
}

check("swarms strike only in their own space, both on the map and without a scene",()=>{
    for (const scene of [false,true]) {
        const c=stage("rats",{scene,x:2})
        const {actor,target,action,sim,state,roller,roundStats}=c
        assert.ok(!c.reachable())
        assert.ok(!sim.reactionAttack(state,actor,target))
        assert.equal(sim.resolveAttackDamage(state,actor,target,action,roller,roundStats),false)
        assert.equal(target.currentHP,150)
        assert.ok(sim.chooseAction(state,actor)===action)
        assert.ok(c.approach())
        assert.equal(actor.position.x,2)
        assert.ok(c.reachable())
        assert.ok(c.cast(action))
        assert.equal(target.currentHP,148)
        assert.equal(actor.movementSpent,5)
    }
})

check("walk both ways, take a bloodied opportunity bite only on leaving, keep strict placement and prevent blocking other combatants",()=>{
    const c=stage("rats",{x:2})
    const {actor,target,world,sim,state}=c
    assert.equal(world.canPlace(actor,target.position),false)
    assert.equal(world.canPlace(target,actor.position),false)
    assert.equal(world.canStep(actor,target.position),true)
    assert.equal(world.canStep(target,actor.position),true)
    actor.currentHP=1
    assert.ok(c.step(target,1))
    assert.equal(target.currentHP,150)
    assert.ok(actor.reactionAvailable)
    assert.ok(sim.reactionAttack(state,actor,target))
    assert.equal(world.canPlace(target,actor.position),false)
    assert.ok(c.step(target,2))
    assert.equal(target.currentHP,149)
    assert.equal(actor.reactionAvailable,false)
    assert.equal(target.position.x,2)
    assert.equal(target.movementSpent,10)
    assert.equal(world.canStep(target,{...target.position,x:1},[actor,{id:"other",position:actor.position}]),false)
})

check("initial overlap is valid for a swarm only and the departing target can leave normally",()=>{
    const c=stage("rats",{x:1})
    assert.ok(c.reachable())
    const other={id:"third",position:c.target.position}
    assert.ok(!c.world.validStart(other,[c.actor,c.target]))
    c.target.disengaged=true
    assert.ok(c.step(c.target,2))
    assert.equal(c.target.currentHP,150)
})

check("physical overlap honors larger footprints, depth, floors and the line of effect",()=>{
    const c=stage("rats",{x:2})
    const {actor,target}=c
    target.size={width:2,height:2}
    target.depth=2
    actor.position={...actor.position,x:3,y:3}
    assert.ok(c.reachable())
    actor.position.elevation=5
    assert.ok(c.reachable())
    actor.position.elevation=10
    assert.equal(c.reachable(),false)
    actor.position.elevation=0
    actor.position.levelId="other"
    assert.equal(c.reachable(),false)
    actor.position.levelId="base"
    actor.position.x=4
    assert.equal(c.reachable(),false)
    target.size={width:.5,height:.5}
    actor.position={...actor.position,x:2,y:2}
    assert.ok(c.reachable())
})

check("solid walls, locked and secret doors stay impassable, a normal door opens freely",()=>{
    for (const options of [{wall:true},{door:2},{door:1,locked:true}]) {
        const c=stage("rats",options)
        assert.equal(c.path().length,0)
        c.approach()
        assert.ok(!c.world.doors.get("entry"))
        assert.ok(!c.reachable())
    }
    const c=stage("rats",{door:1})
    const left=c.actor.actionSlotsRemaining
    assert.ok(c.path().some(t=>t.doorId==="entry"))
    assert.ok(c.approach())
    assert.ok(c.world.doors.get("entry"))
    assert.equal(c.actor.actionSlotsRemaining,left)
    assert.ok(c.reachable())
    assert.equal(c.actor.movementSpent,20)
})

check("a marked opening can fit a Tiny member but not a full body, in width and height",()=>{
    const c=stage("rats",{wall:true})
    const {world,actor,target,state}=c
    const hole={kind:"passage",wallId:"entry",position:{...actor.position,x:2.5},radius:1.25,start:.45,end:.55,height:2.5}
    world.setZones([hole])
    assert.ok(c.path().length>0)
    assert.equal(world.path(target,actor,0,state.combatants).length,0)
    for(const edit of [{height:2.4},{end:.54},{position:{...hole.position,elevation:1}},{start:.46}]) {
        world.setZones([{...hole,...edit}])
        assert.equal(c.path().length,0,JSON.stringify(edit))
    }
    world.setZones([hole])
    assert.ok(c.approach())
    assert.ok(c.reachable())
    assert.equal(actor.movementSpent,20)
})

check("real swarm senses, swimming and flying survive import",()=>{
    const rat=stage("rats")
    rat.actor.conditions.push({id:"deafened"})
    assert.equal(rat.sim.perception(rat.actor,rat.target),15+rat.actor.srd.skills.prc.total)
    const bat=stage("bats",{bright:false,x:3})
    assert.equal(bat.actor.movement.fly,30)
    assert.ok(canSee(bat,bat.actor,bat.target))
    assert.equal(bat.sim.perception(bat.actor,bat.target),15+bat.actor.srd.skills.prc.total)
    bat.actor.conditions.push({id:"deafened"})
    assert.ok(!canSee(bat,bat.actor,bat.target))
    assert.equal(bat.sim.perception(bat.actor,bat.target),10+bat.actor.srd.skills.prc.total)
    const web=stage("spiders",{x:4})
    web.target.invisible=true
    assert.ok(web.actor.srd.webWalker && !web.world.canSense(web.actor,web.target))
    const zone={kind:"difficultTerrain",position:{...web.actor.position,x:3},radius:10}
    zone.web=webShape(web.state,zone)
    web.world.setZones([zone])
    assert.ok(web.world.canSense(web.actor,web.target))
    assert.ok(web.approach())
    assert.equal(web.actor.movementSpent,15)
    const land=stage("piranhas")
    assert.equal(land.actor.speed,0)
    assert.ok(!land.approach())
    const fish=stage("piranhas",{water:true})
    const {sim,state,action,actor,target}=fish
    assert.equal(actor.movement.swim,40)
    target.AC=17
    const chance=()=>sim.estimatedAttackChance(state,actor,target,action,false)
    const baseline=chance()
    target.currentHP--
    assert.ok(chance()>baseline)
    assert.ok(fish.approach())
    assert.ok(fish.reachable())
    assert.equal(actor.movementSpent,20)
})

check("all ten real swarms approach, choose their own attack in round one and replay without touching a source",()=>{
    for (const key of Object.keys(spec)) for(const hurt of [true,false]) {
        const {sim:model,state,actor,target,action}=stage(key,{water:key==="piranhas",x:4})
        if (hurt) actor.currentHP=Math.floor(actor.maxHP/2)
        const source=JSON.stringify(state.scene)
        const sim=new model.constructor({combatants:[actor,target],scene:state.scene,
            options:{seed:"swarm-2014-actual",maxRounds:1,useInitiative:false,useTacticalVariance:false,showDebugRun:true}})
        const before=JSON.stringify(sim.combatants)
        const first=sim.runOnce(0),copy=sim.runOnce(0)
        assert.equal(first.party[0].actionUses[action.name],1,key+" "+first.debugLog.slice(-4).join(" "))
        assert.ok(first.party[0].damageDealt>0,key+" "+first.debugLog.slice(-3).join(" "))
        assert.deepEqual(copy,first)
        assert.equal(JSON.stringify(sim.combatants),before)
        assert.equal(JSON.stringify(state.scene),source)
    }
})

check("a swarm moves into overlap with a raised target below its top, stops at a different height and can redirect",()=>{
    const c=stage("rats",{x:4,depth:2})
    assert.ok(c.path().length)
    assert.ok(c.approach())
    assert.ok(c.reachable())
    const pc=stage("rats",{x:4,depth:5})
    assert.equal(pc.path().length,0)
    const other={...pc.target,id:"next",position:{...pc.target.position,elevation:0,x:5}}
    pc.state.combatants.push(other)
    pc.world.setTokens(pc.state.combatants)
    assert.ok(pc.approach())
    assert.equal(pc.actor.position.x,5)
    assert.ok(pc.sim.canTarget(pc.state,pc.actor,other,pc.action))
})

check("an edited species or edition cannot inherit the original swarm movement and healing exception",()=>{
    for (const change of [d=>d.system.details.type.swarm="",d=>d.system.source.rules="2024",
        d=>d.system.source.rules="",d=>d._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.XXXXXXXXXXXXXXXY"]) {
        const a=read("rats",change)
        assert.ok(!a.srd?.monster?.swarm,String(change))
        assert.ok(canRegainHP(a))
    }
})

check("a swarm never diverts healing, temporary hit points or resurrection from an eligible ally",async()=>{
    const {srdTargets}=await import("../../scripts/srd/effects.mjs")
    const c=duel()
    const {actor:r,target:h}=c
    h.team=r.team
    h.srd={features:{},classes:{},kind:"humanoid"}
    r.currentHP=1
    const targets=key=>srdTargets({...c,actor:h,action:new CombatActionModel({name:key,type:"srd",range:60,
        spellLevel:3,tags:["spell"],srd:{key}})})
    for (const key of ["healing-word","cure-wounds","channel-divinity-preserve-life","mass-healing-word","regenerate"]) {
        assert.ok(!targets(key).includes(r),key)
    }
    h.currentHP=2
    assert.ok(targets("cure-wounds").includes(h))
    assert.ok(!targets("cure-wounds").includes(r))
    r.currentHP=0
    r.dead=true
    r.deathRound=1
    assert.ok(!targets("revivify").includes(r))
    r.dead=false
    r.currentHP=1
    assert.ok(!srdTargets({...c,action:new CombatActionModel({name:"False Life",type:"srd",tags:["spell"],
        srd:{key:"false-life"}})}).includes(r))
})

check("without a map the AI closes within overlapping height and keeps its action when already there",()=>{
    for(const x of [1,3]) {
        const c=stage("rats",{scene:false,x,depth:2})
        const {state,actor,target,action,sim}=c
        assert.equal(c.reachable(),x===1)
        assert.equal(sim.canActionAffectAnyTarget(state,actor,action),x===1)
        assert.equal(c.approach(),x!==1)
        assert.ok(c.reachable() && sim.canActionAffectAnyTarget(state,actor,action))
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(actor.movementSpent,5*(x-1))
        assert.ok(c.cast(action))
        assert.equal(target.currentHP,148)
    }
    const separated=stage("rats",{scene:false,x:1,depth:5})
    assert.ok(!separated.reachable())
    assert.ok(!separated.sim.canActionAffectAnyTarget(separated.state,separated.actor,separated.action))
})

check("the actual swarm cannot bite an adjacent hand, and overlapping one still uses bloodied dice",async()=>{
    const {hand}=await import("./arcane-hand-fixture.mjs")
    const {srdEvent}=await import("../../scripts/srd/events.mjs")
    const c=hand({mode:"fist"})
    assert.ok(c.cast())
    const a=read("rats"),action=bite(a)
    a.position={...c.target.position}
    a.team="enemy"
    a.currentHP=1
    a.actionSlotsRemaining=1
    c.state.combatants.push(a)
    const hit=()=>srdEvent({...c,actor:a,action},"attackHand",{entry:c.entry(),action})
    c.roller.die=n=>n===20 ? 19 : 3
    assert.equal(hit(),false)
    assert.equal(a.actionSlotsRemaining,1)
    a.position={...c.object().position}
    assert.ok(hit())
    assert.equal(a.actionSlotsRemaining,0)
    assert.equal(c.object().hp,117)
})
