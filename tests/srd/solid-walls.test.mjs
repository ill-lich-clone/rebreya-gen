import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {srdTargets} from "../../scripts/srd/targets.mjs"

function setup(key="wall-of-ice",{cast=true,thin=false,material="stone",before,...opts}={}) {
    const ctx=verticalScene([key],{x:9,flags:{"rebreya-gen":{material}},...opts})
    const {action,actor,state,sim,target,roller,roundStats}=ctx
    action.srd.thinPanels=thin
    before?.(ctx)
    const use=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    if (cast) assert.ok(use())
    const entry=state.srdZones?.find(e=>e.key===key)
    const strike=(damageFormula="15",damageType="fire",range=5,attackBonus=20)=>new CombatActionModel({
        id:"strike",name:"strike",type:"attack",range,attackBonus,damageFormula,damageType,
        tags:["weaponAttack",range===5?"melee":"ranged"]
    })
    const attack=(section,hit,t=target)=>{
        if(!t.actions.includes(hit))t.actions.push(hit)
        return srdEvent({...ctx,actor:t,action:hit},"attackWall",{entry,section,action:hit})
    }
    const start=(t=actor)=>srdEvent({...ctx,actor:t},"start")
    const across=()=>state.world.lineOfEffect(actor,target)
    return {...ctx,entry,use,strike,attack,start,across}
}

test("an ice panel blocks a ray until breached, takes double fire damage, then leaves other sections standing",()=>{
    const {state,target,entry,strike,attack,across}=setup()
    assert.equal(entry.zone.sections?.length,10)
    const panel=entry.zone.sections[4]
    assert.equal(panel.ac,12)
    assert.equal(panel.hp,30)
    assert.ok(!across())
    assert.equal(attack(panel,strike("10")),true)
    assert.equal(panel.hp,10)
    assert.equal(target.actionSlotsRemaining,0)
    assert.equal(attack(panel,strike("10")),false)
    assert.equal(panel.hp,10)
    target.actionSlotsRemaining=1
    target.turnActionSpent=false
    assert.ok(attack(panel,strike("10")))
    assert.equal(panel.hp,0)
    assert.ok(across())
    const side=t=>({position:{...t.position,y:4}})
    assert.ok(!state.world.lineOfEffect(side(target),side(entry.actor)))
    assert.equal(entry.zone.sections[5].hp,30)
    assert.ok(state.world.forcedMovement(target,[])({...target.position,x:8}))
})

test("missing, distant, empty and stale wall attacks consume no resource; a miss consumes one action and one shot",()=>{
    const {actor,target,state,entry,strike,attack,sim}=setup()
    const panel=entry.zone.sections?.[4]
    assert.ok(panel)
    actor.actionSlotsRemaining=1
    actor.turnActionSpent=false
    assert.equal(attack(panel,strike("25"),actor),false)
    assert.equal(attack({...panel},strike()),false)
    const bow=strike("18","piercing",90,-20)
    bow.srd={ammunition:[{key:"ammo",cost:1,remaining:1,label:"arrow"}]}
    target.pools.ammo=0
    assert.equal(attack(panel,bow),false)
    target.pools.ammo=1
    assert.ok(attack(panel,bow))
    assert.equal(target.actionSlotsRemaining,0)
    assert.equal(target.pools.ammo,0)
    assert.equal(panel.hp,30)
    sim.endConcentration(state,actor)
    target.actionSlotsRemaining=1
    assert.equal(attack(panel,strike()),false)
    assert.equal(target.actionSlotsRemaining,1)
})

test("a breach leaves frigid air on first crossing per turn, never on teleport or after concentration ends",()=>{
    const c=setup()
    const {sim,state,actor,target,entry,attack,strike,roller,roundStats,start}=c
    assert.ok(attack(entry.zone.sections?.[4],strike()))
    const move=(x,feet=10)=>{
        target.position={...target.position,x}
        sim.moved(state,target,roller,roundStats,feet)
    }
    const hp=target.currentHP
    move(8)
    assert.equal(hp-target.currentHP,10)
    move(10)
    assert.equal(hp-target.currentHP,10)
    start(target)
    move(8,0)
    assert.equal(hp-target.currentHP,10)
    target.saveBonuses.con=80
    move(10)
    assert.equal(hp-target.currentHP,15)
    sim.endConcentration(state,actor)
    start()
    move(8)
    assert.equal(hp-target.currentHP,15)
})

test("a blocked combatant attacks an accessible burning-vulnerable section with an ordinary action",()=>{
    const {state,entry,target,sim,roller,roundStats,strike}=setup()
    target.actions=[strike()]
    target.memory?.clear()
    assert.ok(sim.runTurn(state,target,roller,roundStats))
    assert.equal(entry.zone.sections?.[4].hp,0)
    assert.equal(target.actionSlotsRemaining,0)
})

test("stone wall needs actual stone, and each thickness has its own height, hp, AC and timing",()=>{
    const absent=setup("wall-of-stone",{cast:false,material:"wood"})
    assert.equal(srdTargets(absent).length,0)
    assert.equal(absent.use(),false)
    assert.equal(absent.actor.spellSlots[5].value,2)
    for(const thin of [false,true]) {
        const {entry,across,state,actor,target,sim,start}=setup("wall-of-stone",{thin})
        const panel=entry.zone.sections?.[4]
        assert.equal(panel?.ac,15)
        assert.equal(panel.hp,thin?90:180)
        assert.equal(panel.height,thin?20:10)
        assert.equal(entry.zone.sections.length,10)
        assert.ok(!across())
        const up=t=>({position:{...t.position,elevation:15}})
        assert.equal(state.world.lineOfEffect(up(actor),up(target)),!thin)
        if(thin) {
            sim.endConcentration(state,actor)
            assert.ok(across())
        } else {
            entry.remaining=1
            start()
            assert.ok(!actor.concentration)
            assert.ok(!across())
            assert.ok(entry.permanent)
            assert.ok(!entry.removed)
        }
    }
})

const square=[[8,1],[10,1],[10,3],[8,3],[8,1]]
test("an enclosed creature can use a reaction on a successful save to escape closing stone",()=>{
    for(const mode of ["fail","save","no-reaction"]) {
        const c=setup("wall-of-stone",{before({action,target}) {
            action.srd.wallPath=square
            target.saveBonuses.dex=mode==="fail"?-10:50
            target.reactionAvailable=mode!=="no-reaction"
        }})
        assert.equal(c.entry.zone.sections.length,4)
        assert.equal(c.target.reactionAvailable,mode==="fail")
        const {x,y}=c.target.position
        assert.equal(x<8 || x>10 || y<1 || y>3,mode==="save",mode)
    }
})

test("invalid, self-intersecting and over-budget paths never charge a wall spell",()=>{
    for(const [key,points] of [["wall-of-stone",[[8,2],[8,5]]],["wall-of-ice",[[8,2],[8,2]]],
        ["wind-wall",[[1,2],[17,3]]],["wind-wall",[[1,2],[4,4],[4,2],[1,4]]]]) {
        const c=setup(key,{cast:false})
        c.action.srd.wallPath=points
        assert.equal(srdTargets(c).length,0,key)
        assert.equal(c.use(),false)
        assert.equal(c.actor.spellSlots[c.action.spellLevel].value,2)
    }
})

test("a bent ice wall blocks only the authored parts, and a ray over the top is unobstructed",()=>{
    const c=setup("wall-of-ice",{before({action}){action.srd.wallPath=[[8,0],[8,2],[10,2]]}})
    const clear=(a,b,h=0)=>c.state.world.lineOfEffect(...[a,b].map(([x,y])=>({position:{x,y,elevation:h,levelId:"base"}})))
    assert.ok(!clear([9,1],[9,3]))
    assert.ok(!clear([7,1],[9,1]))
    assert.ok(clear([7,3],[11,3]))
    assert.ok(clear([9,1],[9,3],12))
})

test("a ten-foot ice panel struck by fireball takes object damage even without its own saving throw",()=>{
    const {actor,state,target,entry,sim,roller,roundStats}=setup("wall-of-ice",{enemy:["fireball"]})
    const action=target.actions.find(a=>a.srd.key==="fireball")
    const enemy=new actor.constructor({id:"helper",name:"helper",team:"party",position:{x:12,y:3,elevation:0,levelId:"base"},maxHP:100})
    enemy.engaged=true
    state.combatants.push(enemy)
    state.world.setTokens(state.combatants)
    assert.ok(sim.resolveTurnAction(state,target,action,roller,roundStats))
    assert.equal(entry.zone.sections[4].hp,0)
    assert.equal(entry.zone.sections[9].hp,30)
})

test("Shatter rolls once for props, respects a magical item and ignores carried objects",()=>{
    const tile=(id,magical=false,x=9)=>({id,x:x*100,y:200,width:100,height:100,
        flags:{"rebreya-gen":{object:{weight:5,hp:5,magical}}}})
    const {state,target,actor,action,sim,roller,roundStats}=verticalScene(["shatter"],{x:9,
        tiles:[tile("pot"),tile("crystal",true),tile("bag"),tile("far",false,20)]})
    const [pot,magic,bag,far]=state.srdObjects
    bag.carried=true
    const seen=[]
    const d20=roller.d20.bind(roller)
    roller.d20=mode=>{seen.push(!!mode.disadvantage);return d20(mode)}
    target.srd.material="crystal"
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    assert.deepEqual(seen,[true])
    assert.equal(pot.hp,0)
    assert.ok(!state.srdObjects.includes(pot))
    assert.deepEqual([magic.hp,bag.hp,far.hp],[5,5,5])
    assert.equal(state.scene.objects[0].hp,5)
})

test("curved ice shelters the interior and blocks the vertical ray only while the roof stands",()=>{
    for(const shape of ["dome","sphere"]) {
        const c=setup("wall-of-ice",{before({action}){action.srd.wallShape=shape}})
        const {target,actor,state,entry,attack,strike,across}=c
        const point=(x,y,h=0)=>({position:{x,y,elevation:h,levelId:"base"}})
        assert.equal(target.currentHP,120)
        assert.equal(target.position.x,9)
        assert.ok(!across())
        assert.ok(!state.world.canSee(actor,target))
        assert.ok(state.world.lineOfEffect(target,point(10,2)))
        assert.ok(!state.world.lineOfEffect(target,point(9,5)))
        assert.ok(!state.world.lineOfEffect(target,point(9,2,20)))
        assert.ok(state.world.lineOfEffect(point(8,2,20),point(10,2,20)))
        assert.equal(state.world.lineOfEffect(target,point(9,2,-20)),shape==="dome")
        const roof=entry.zone.sections.find(s=>s.roof)
        assert.ok(roof)
        assert.ok(attack(roof,strike("18","fire",20)))
        assert.ok(state.world.lineOfEffect(target,point(9,2,20)))
        assert.ok(!across())
    }
})

test("a creature cut by curved ice is displaced and takes cold once, not once per adjoining section",()=>{
    const c=setup("wall-of-ice",{before({action,state,actor}){
        action.srd.wallShape="dome"
        actor.position.x=7
    }})
    assert.equal(c.actor.currentHP,100)
    assert.ok(c.actor.position.x<=6 || c.actor.position.x>=8)
    assert.equal(c.target.currentHP,120)
})
