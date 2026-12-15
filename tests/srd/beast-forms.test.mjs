import assert from "node:assert/strict"
import test from "node:test"
import {CombatantModel,DiceRoller,EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {srdTargets,srdActionScore,srdEvent} from "../../scripts/srd/effects.mjs"
import {detach,effect,has} from "../../scripts/srd/core.mjs"
import {summonIndex,instantiate,profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {validResult,expectedParticipants} from "../../scripts/combat/run-result.mjs"
import {setup,fighter,item} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"

const actual=k=>instantiate(CombatantModel,profileFor(k),"body","party")
const reset=t=>{ t.turnSpellCast={};t.bonusSpent=false;t.actionSlotsRemaining=1;t.turnActionSpent=false }
const pos=(x,y=2)=>({x,y,elevation:0,levelId:"base"})
function trial(key="polymorph",{druid=8,form,scene,extra=[],spells=[],level=11,cr=""}={}) {
    const c=scene?verticalScene([key,...spells],{x:12,extra,...scene}):setup([key,...spells],[],extra)
    const {sim,state,actor,action,roller,roundStats}=c
    if (!scene) c.target.position.x=10
    actor.srd.classes.druid=druid
    actor.level=level
    actor.cr=cr
    actor.currentHP=30
    if (form) action.srd.formProfile=form
    reset(actor)
    const cast=(a=action)=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    const end=(t=actor)=>detach(c,t.srdEffects.find(e=>e.form))
    const entry=(t=actor)=>t.srdEffects?.find(e=>e.form)
    return {...c,cast,end,entry}
}

test("every traditional Polymorph pick has the attacks and defenses of the same summoned creature",()=>{
    const picks=[[0,"baboon"],["1/8","mastiff"],["1/4","wolf"],["1/2","black-bear"],[1,"brown-bear"],[2,"giant-elk"],[7,"giant-ape"]]
    for (const [cr,key] of picks) {
        const c=trial("polymorph",{cr})
        const body=actual(key)
        assert.ok(c.cast(),key)
        assert.equal(c.entry().profile,key)
        const t=c.actor
        assert.equal(t.creatureType,"beast")
        assert.equal(t.srd.species,key)
        for(const field of ["maxHP","size","depth","speed","movement","senses","abilityMods","actions","AC","saveBonuses","proficiencyBonus","immunities"])
            assert.deepEqual(t[field],body[field],key+" "+field)
        assert.deepEqual(t.srd.skills,body.srd.skills,key+" skills")
        assert.deepEqual(t.srd.monster,body.srd.monster)
        assert.ok(!t.summonedById && !t.summonSource && !t.summonProfile)
        c.end()
        assert.equal(t.currentHP,30)
        assert.equal(c.state.combatants.length,2)
    }
})

test("giant ape gets only its own seeded rocks without losing the paid slot or overwriting original resources",()=>{
    for (const [r,n] of [[0,3],[.999,8]]) {
        const c=trial()
        const {actor,state,sim}=c
        actor.pools["npc:thrown"]=7
        actor.pools["npc:thrown:fired"]=1
        actor.pools.private=99
        actor.srd.ammoKinds=["thrown"]
        const oldPools=actor.pools,oldAmmo=actor.initialAmmo={thrown:8}
        let rolls=0
        state.ammoRng=()=>{rolls++;return r}
        for(let i=0;i<3;i++) assert.ok(srdTargets(c).length>0)
        assert.equal(rolls,0)
        assert.ok(c.cast())
        assert.equal(rolls,1)
        const rock=actor.actions.find(a=>a.srd?.ammunition?.length)
        assert.ok(rock)
        assert.equal(actor.initialAmmo.thrown,n)
        const ctx={...c,action:rock}
        assert.ok(sim.payProjectile(ctx,c.target))
        assert.equal(actor.pools["npc:thrown"],n-1)
        sim.endConcentration(state,actor)
        assert.ok(actor.pools===oldPools && actor.initialAmmo===oldAmmo)
        assert.deepEqual(actor.initialAmmo,{thrown:8})
        assert.equal(actor.pools.private,99)
        assert.equal(actor.pools["npc:thrown"],7)
        assert.equal(actor.pools["npc:thrown:fired"],1)
        assert.equal(actor.spellSlots[4].value,1)
    }
})

test("wild shape keeps spell and class training, takes senses and attacks from the bear, and drops equipment defenses",()=>{
    const c=trial("wild-shape",{spells:["beast-spells","healing-word"],druid:18})
    const {actor}=c
    actor.srd.features["lands-stride"]=true
    actor.srd.wards={cloak:true}
    actor.srd.itemImmunities=["cold"]
    actor.immunities=["cold","poison"]
    actor.srd.itemSave=1
    actor.saveBonuses.wis=9
    const {actions,srd,immunities,pools}=actor
    assert.ok(c.cast())
    const bear=actual("brown-bear")
    assert.ok(actor.srd.features["lands-stride"])
    assert.ok(actor.srd.features["beast-spells"])
    assert.ok(actor.actions.some(a=>a.srd?.key==="healing-word"))
    assert.equal(actor.srd.mod,5)
    assert.equal(actor.srd.intelligence,srd.intelligence)
    assert.equal(actor.srd.species,"brown-bear")
    assert.deepEqual(actor.srd.monster,bear.srd.monster)
    assert.equal(actor.saveBonuses.wis,8)
    assert.ok(!actor.srd.wards)
    assert.deepEqual(actor.immunities,["poison"])
    assert.equal(actor.actions.filter(a=>a.type==="attack").length,bear.actions.length)
    c.end()
    assert.ok(actor.immunities===immunities && actor.srd===srd && actor.actions===actions && actor.pools===pools)
    assert.equal(pools["uses:wild-shape"],1)
})

test("a real giant spider has web, poison and senses without sharing recharge between transformed creatures",()=>{
    const spiders=[]
    for(let i=0;i<2;i++) {
        const spider=fighter("spider-"+i,"party",[],{position:pos(4+i*2)})
        Object.assign(spider.srd,{kind:"beast",species:"spider"})
        spider.currentHP=1
        const c=trial("giant-insect",{extra:[spider]})
        assert.ok(c.cast())
        assert.equal(spider.srd.species,"giant-spider")
        const web=spider.actions.find(a=>a.srd?.key==="monster-web")
        assert.ok(web?.recharge && web.rechargeCharged)
        assert.ok(spider.actions.some(a=>a.hitSave?.damageParts?.some(d=>d.type==="poison")))
        assert.equal(spider.senses.blindsight,10)
        spiders.push(web)
    }
    spiders[0].rechargeCharged=false
    assert.ok(spiders[1].rechargeCharged)
})

const flooded=[{id:"pool",flags:{"rebreya-gen":{water:{depth:40,surface:30}}},
    shapes:[{type:"rectangle",x:0,y:0,width:2400,height:1500}]}]
test("all individual beast forms come from the same catalogue, including Tiny bodies and real monster attack options",()=>{
    let n=0
    for(const profile of summonIndex) {
        if (profile.kind!=="beast") continue
        n++
        const key=profile.key,body=actual(key)
        assert.equal(profile.fly,body.movement.fly,key)
        assert.equal(profile.swim,body.movement.swim,key)
        assert.equal(profile.rank,body.srd.sizeRank,key)
        const c=trial("polymorph",{form:key,scene:profile.waterOnly?{regions:flooded}:null})
        const old=c.actor.srd
        assert.ok(c.cast(),key)
        assert.equal(c.entry().profile,key)
        for(const name of ["maxHP","size","movement","AC","actions","senses","abilityMods","saveBonuses"])
            assert.deepEqual(c.actor[name],body[name],key+" "+name)
        assert.deepEqual(c.actor.srd.monster,body.srd.monster)
        assert.equal(c.actor.srd.sizeRank,body.srd.sizeRank)
        c.end()
        assert.ok(old===c.actor.srd)
    }
    assert.equal(n,88)
})

test("Wild Shape uses actual druid levels for fly, swim, CR, and the optional known-beast list",()=>{
    for(const [druid,form,ok] of [
        [1,"rat",false],[2,"wolf",true],[2,"ape",false],[2,"crab",false],[4,"crab",true],
        [2,"bat",false],[4,"giant-owl",false],[7,"giant-owl",false],[8,"giant-owl",true],
        [4,"black-bear",true],[4,"brown-bear",false],[8,"brown-bear",true],[16,"giant-elk",false],
        [8,"air-elemental",false],[8,"__proto__",false],[8,"unknown-beast",false]]) {
        const c=trial("wild-shape",{druid,form,level:20})
        c.actor.srd.classes.rogue=20-druid
        assert.equal(!!c.cast(),ok,druid+" "+form)
        assert.equal(c.actor.pools["uses:wild-shape"],ok ? 1 : 2)
        assert.equal(c.actor.actionSlotsRemaining,ok ? 0 : 1)
        if(ok) assert.equal(c.entry().profile,form)
    }
    const c=trial("wild-shape",{form:"wolf"})
    c.actor.srd.seenBeasts=["giant-spider"]
    assert.ok(!c.cast())
    delete c.action.srd.formProfile
    assert.ok(c.cast())
    assert.equal(c.entry().profile,"giant-spider")
    const d=trial("wild-shape")
    d.actor.srd.seenBeasts=[]
    assert.ok(!d.cast())
    assert.ok(!d.entry())
})

test("form choices also accept SRD UUIDs and IDs, obey CR zero and do not spend a rejected cast",()=>{
    const p=profileFor("giant-spider")
    for (const form of [p.id,p.uuid]) {
        const c=trial("polymorph",{form,cr:"1/4"})
        c.actor.concentration={id:"prior"}
        c.actor.sneaking=true
        assert.ok(!c.cast())
        assert.ok(c.actor.sneaking)
        assert.equal(c.actor.concentration.id,"prior")
        assert.equal(c.actor.spellSlots[4].value,2)
        assert.equal(c.actor.actionSlotsRemaining,1)
        c.actor.cr="1"
        assert.ok(c.cast())
        assert.equal(c.entry().profile,p.key)
    }
    const z=trial("polymorph",{form:"wolf",cr:0})
    assert.ok(!z.cast())
    z.action.srd.formProfile="rat"
    assert.ok(z.cast())
    assert.equal(z.actor.currentHP,1)
})

test("an enlarged body requires floor and headroom, grows away from a neighbor, and restores its original depth",()=>{
    for(const scene of [{ceiling:9},null]) {
        const c=trial("wild-shape",{scene,form:"brown-bear"})
        const old=c.actor.depth
        if(scene) {
            assert.ok(!c.cast())
            assert.equal(c.actor.depth,old)
            assert.equal(c.actor.pools["uses:wild-shape"],2)
        } else {
            const p={...c.actor.position}
            c.target.position={x:p.x+1,y:p.y}
            assert.ok(c.cast())
            assert.equal(c.actor.position.x,p.x-1)
            assert.equal(c.actor.depth,2)
            c.end()
            assert.equal(c.actor.depth,old)
            assert.deepEqual(c.actor.position,p)
        }
    }
})

test("in a flooded room the AI chooses lawful aquatic profiles without allowing an early swimming form",()=>{
    for (const druid of [2,4,8]) {
        const c=trial("wild-shape",{druid,scene:{regions:flooded}})
        assert.ok(c.state.world.waterAt(c.actor)?.full)
        assert.ok(c.cast())
        assert.equal(c.actor.movement.swim>0,druid>=4)
        if (druid>=4) assert.ok(c.actor.srd.aquatic || c.actor.srd.monster?.holdBreath)
    }
})

test("a fully enclosed profile cannot grow over a creature without a scene and does not leak the failed cast",()=>{
    const extra=[]
    for(let x=0;x<=2;x++) for(let y=0;y<=2;y++) if (x!==1 || y!==1)
        extra.push(fighter(x+"-"+y,"enemy",[],{position:{x,y}}))
    const c=trial("polymorph",{extra,form:"giant-ape"})
    assert.ok(!c.cast())
    assert.equal(c.actor.spellSlots[4].value,2)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.entry(),undefined)
})

test("Voluntary Wild Shape reversion uses one bonus action only and leaves an existing spell running",()=>{
    const c=trial("wild-shape",{form:"wolf"})
    const {actor}=c
    const prior=actor.concentration={id:"old"}
    const actions=actor.actions
    assert.ok(c.cast())
    const back=actor.actions.find(a=>a.srd?.key==="revert-wild-shape")
    assert.ok(back)
    assert.equal(back.actionSlot,"bonus")
    assert.equal(srdActionScore({...c,action:back}),0)
    actor.bonusSpent=true
    assert.ok(!c.cast(back))
    assert.equal(actor.srd.species,"wolf")
    reset(actor)
    assert.ok(c.cast(back))
    assert.ok(actor.bonusSpent)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(actor.pools["uses:wild-shape"],1)
    assert.equal(actor.currentHP,30)
    assert.ok(actor.actions===actions && actor.concentration===prior)
    reset(actor)
    assert.ok(!c.cast(back))
    assert.ok(!actor.bonusSpent)
})

test("renewing an expiring Wild Shape spends one use, never resets body HP, and falls back when depleted",()=>{
    for(const archdruid of [false,true]) {
        const c=trial("wild-shape",{druid:archdruid?20:5,spells:archdruid?["archdruid"]:[]})
        assert.ok(c.cast())
        const e=c.entry(), duration=archdruid?6000:1200
        assert.equal(e.remaining,duration)
        c.actor.currentHP=6
        reset(c.actor)
        e.remaining=1
        srdEvent(c,"start")
        assert.ok(c.entry()===e)
        assert.equal(e.remaining,duration)
        assert.equal(c.actor.currentHP,6)
        assert.equal(c.actor.pools["uses:wild-shape"],archdruid?undefined:0)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(!c.actor.bonusSpent)
        assert.equal(c.actor.resourcesUsed,archdruid?0:2)
        e.remaining=1
        srdEvent(c,"start")
        assert.equal(!!c.entry(),archdruid)
        assert.equal(c.actor.currentHP,archdruid?6:30)
    }
})

test("an octopus gets one cloud and reverts without restoring druid uses already spent",()=>{
    const c=trial("wild-shape",{form:"giant-octopus",scene:{regions:flooded}})
    const {actor}=c
    const pools=actor.pools
    actor.pools.bard=2
    assert.ok(c.cast())
    const action=actor.actions.find(a=>a.srd?.key==="ink-cloud")
    const key=action.costs[0].key
    assert.equal(actor.pools[key],1)
    reset(actor)
    assert.ok(c.cast(action))
    reset(actor)
    assert.ok(!c.cast(action))
    actor.pools.bard--
    c.end()
    assert.ok(actor.pools===pools)
    assert.equal(actor.pools[key],undefined)
    assert.equal(actor.pools.bard,1)
    assert.equal(actor.pools["uses:wild-shape"],1)
    assert.ok(!actor.srd.aquatic)
})

test("the exposed creature is released as soon as its constricting form ends",()=>{
    const c=trial("wild-shape",{form:"constrictor-snake"})
    assert.ok(c.cast())
    const {actor,target,sim,state,roundStats}=c
    const constrict=actor.actions.find(a=>a.srd?.constrictDC)
    assert.ok(constrict)
    target.position={...actor.position,x:actor.position.x+2}
    const strike=constrict.attacks[0]||constrict
    assert.ok(sim.resolveAttackDamage(state,actor,target,constrict,new DiceRoller(()=>.8),roundStats,strike))
    assert.ok(actor.srdHold && has(target,"grappled"))
    c.end()
    assert.ok(!actor.srdHold && !has(target,"grappled") && !has(target,"restrained"))
})

test("a druid who can rescue an adjacent ally reverts and uses Cure Wounds instead of ignoring the casualty",()=>{
    const ally=fighter("ally","party",[],{position:pos(1,3)})
    const c=trial("wild-shape",{form:"wolf",spells:["cure-wounds"],extra:[ally],scene:{x:7}})
    assert.ok(c.cast())
    const {sim,actor,state}=c
    const back=actor.actions.find(a=>a.srd?.key==="revert-wild-shape")
    assert.ok(back)
    ally.currentHP=0
    ally.lifeState="unstable"
    assert.equal(srdActionScore({...c,action:back}),0)
    state.srdTurn++
    reset(actor)
    assert.ok(srdActionScore({...c,action:back})>0)
    const bonus=sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})
    assert.equal(bonus?.srd?.key,back.srd.key)
    assert.ok(c.cast(bonus))
    const main=sim.chooseAction(state,actor,{slot:"action"})
    assert.equal(main?.srd?.key,"cure-wounds")
    assert.ok(c.cast(main))
    assert.ok(ally.currentHP>0)
    assert.equal(actor.spellSlots[1].value,1)
})

test("the end of a flying body immediately resolves the fall in the restored body",()=>{
    const c=trial("wild-shape",{form:"giant-owl",scene:{x:12}})
    assert.ok(c.cast())
    Object.assign(c.actor,{flying:true,srdFlightFloor:0})
    c.actor.position={...c.actor.position,elevation:25}
    c.end()
    assert.equal(c.actor.position.elevation,0)
    assert.ok(c.actor.currentHP<30)
    assert.ok(has(c.actor,"prone"))
    assert.ok(!c.actor.flying)
})

test("Beast Spells can start a storm and the restored druid keeps exactly one repeat action until concentration ends",()=>{
    const c=trial("wild-shape",{form:"wolf",druid:18,level:18,scene:{x:11},spells:[
        "beast-spells",item("call-lightning",{properties:["vocal","somatic"],sourceItem:"class:druid"})]})
    assert.ok(c.cast())
    const {actor,state,sim}=c
    const bolt=actor.actions.find(a=>a.srd?.key==="call-lightning")
    assert.ok(bolt)
    reset(actor)
    state.srdTurn++
    assert.ok(c.cast(bolt))
    const repeat=actor.actions.find(a=>a.srd?.follow)
    assert.ok(repeat)
    const before=actor.concentration
    const back=actor.actions.find(a=>a.srd?.key==="revert-wild-shape")
    assert.ok(c.cast(back))
    assert.ok(actor.concentration===before)
    assert.equal(actor.actions.filter(a=>a===repeat).length,1)
    reset(actor)
    state.srdTurn++
    state.round++
    const hp=c.target.currentHP
    assert.ok(c.cast(repeat))
    assert.ok(c.target.currentHP<hp)
    assert.equal(actor.spellSlots[3].value,1)
    sim.endConcentration(state,actor)
    assert.ok(!actor.actions.includes(repeat))
})

test("a Tiny form reverting against a wall and another token finds the nearest free space on its own side",()=>{
    const walls=[{id:"solid",c:[600,0,600,1500],move:20,sight:20,sound:20}]
    for (const forced of [true,false]) {
        const c=trial("wild-shape",{form:"spider",scene:{x:5,walls}})
        assert.ok(c.cast())
        const {actor,state,target}=c
        actor.position=pos(6,3)
        target.position=pos(6.5,3)
        assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
        if (forced) c.end()
        else {
            const action=actor.actions.find(a=>a.srd?.key==="revert-wild-shape")
            reset(actor)
            assert.ok(c.cast(action))
        }
        assert.equal(actor.size.width,1)
        assert.ok(actor.position.x>=6)
        assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
        assert.ok(Math.max(Math.abs(actor.position.x-6),Math.abs(actor.position.y-3))<=1)
    }
})

test("a sealed low space never pushes the restored creature through a wall, and the full footprint returns when it fits",()=>{
    const c=trial("wild-shape",{form:"spider",scene:{levels:[
        {id:"base",elevation:{bottom:0,top:20}},{id:"crawl",elevation:{bottom:20,top:23}}]}})
    assert.ok(c.cast())
    const {actor,state}=c
    actor.position={...pos(6),levelId:"crawl",elevation:20}
    const action=actor.actions.find(a=>a.srd?.key==="revert-wild-shape")
    reset(actor)
    assert.ok(!c.cast(action))
    assert.ok(!actor.bonusSpent)
    c.end()
    assert.equal(actor.position.levelId,"crawl")
    assert.equal(actor.currentHP,30)
    assert.ok(actor.depth*5<=3)
    assert.ok(state.warnings.some(w=>w.includes("места")))
    actor.position=pos(6)
    c.sim.moved(state,actor,c.roller,c.roundStats,5)
    assert.equal(actor.depth,1)
    assert.equal(actor.size.width,1)
})

test("the AI checks each growing footprint once per unchanged decision and uses no stale plans after a move",()=>{
    for(const key of ["wild-shape","animal-shapes","giant-insect"]) {
        const extra=[3,5,7].map(x=>fighter("friend"+x,"party",[],{position:{x,y:3,elevation:0,levelId:"base"},currentHP:5}))
        if (key==="giant-insect") for(const t of extra) Object.assign(t.srd,{kind:"beast",species:"spider"})
        const c=verticalScene([key],{x:10,extra})
        c.actor.srd.classes.druid=9
        let scans=0
        const world=c.state.world,placement=world.placement
        world.placement=(...args)=>{++scans;return placement(...args)}
        c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
        const n=key==="wild-shape"?1:3
        assert.equal(c.state.combatants.filter(t=>effect(t,key)).length,n,key)
        assert.equal(scans,n,key)
    }
    const friend=fighter("ally","party",[],{position:{x:3,y:2,elevation:0,levelId:"base"},currentHP:5})
    const c=verticalScene(["animal-shapes"],{x:10,extra:[friend]})
    assert.ok(c.sim.chooseAction(c.state,c.actor,{planning:{}}))
    friend.position={...friend.position,x:13}
    assert.ok(!c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
    assert.equal(c.actor.spellSlots[8].value,2)
})
