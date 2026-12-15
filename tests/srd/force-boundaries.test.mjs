import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"
import {srdTargets,srdActionScore} from "../../scripts/srd/targets.mjs"

function field(key="forcecage",{mode,x=9,normal,extra=[],enemy=[],before}= {}) {
    const c=verticalScene([key],{x,extra,enemy})
    const {state,actor,target,action,sim,roller,roundStats}=c
    Object.assign(action.srd,{forceMode:mode,planeNormal:normal})
    before?.(c)
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    const entry=state.srdZones.find(e=>e.key===key)
    assert.ok(entry)
    const point=(x,y=2,h=0)=>({id:"point",position:{...target.position,x,y,elevation:h},size:{width:1,height:1}})
    return {...c,entry,point,world:state.world}
}

test("Forcecage is a hollow cube. The same compartment permits rays, movement and simultaneous occupants",()=>{
    const {world,target,actor,point}=field("forcecage",{mode:"box"})
    const other=point(10,3)
    assert.ok(world.canSee(actor,target))
    assert.ok(!world.lineOfEffect(actor,target))
    assert.ok(world.lineOfEffect(target,other))
    assert.ok(world.canPlace(target,other.position,[]))
    assert.ok(world.forcedMovement(target,[])(other.position))
    assert.ok(!world.forcedMovement(target,[])(point(11).position))
    assert.ok(!world.forcedMovement(target,[])(point(9,2,10).position))
    assert.ok(world.lineOfEffect(target,point(9,2,5)))
    assert.ok(!world.lineOfEffect(target,point(9,2,15)))
    assert.ok(!world.lineOfEffect(point(7),point(12)))
})

test("a barred cage allows a spell ray with three-quarters cover but keeps even an ethereal walker inside",()=>{
    const {world,target,actor,point}=field("forcecage",{mode:"cage"})
    assert.ok(world.lineOfEffect(actor,target))
    assert.equal(world.cover(actor,target),5)
    assert.ok(!world.forcedMovement(target,[])(point(14).position))
    target.etherealPlane=true
    assert.ok(world.forcedMovement(target,[])(point(10,2).position))
    assert.ok(!world.forcedMovement(target,[])(point(14).position))
})

test("a creature straddling the cage is placed outside it, leaving a fully enclosed one trapped",()=>{
    const huge=fighter("huge","party",[],{position:{x:10,y:2,elevation:0,levelId:"base"},size:{width:3,height:3}})
    const {target,world,actor}=field("forcecage",{extra:[huge],mode:"box"})
    assert.ok(huge.position.x>=11 || huge.position.y>=4)
    assert.ok(!world.lineOfEffect(actor,target))
    assert.ok(world.canPlace(huge,huge.position,[]))
})

test("only a magical exit requires a Charisma save, after the teleport price has been paid",()=>{
    for (const cha of [-10,30]) {
        const {state,target,sim,point}=field("forcecage",{mode:"box"})
        target.saveBonuses.cha=cha
        const step=new CombatActionModel({id:"step",name:"Step",type:"srd",actionSlot:"bonus",spellLevel:2,
            range:30,requiresSpellSlot:true,consumesSpellSlot:true,tags:["spell"],srd:{key:"misty-step"}})
        const left=target.spellSlots[2].value
        const outcome=sim.teleport(state,target,point(14).position,step)
        assert.equal(outcome,cha>0)
        assert.equal(target.position.x,cha>0?14:9)
        assert.ok(target.bonusSpent)
        assert.equal(target.spellSlots[2].value,left-1)
    }
})

test("Dimension Door and Etherealness cannot bypass the same cage by taking a different entry point",()=>{
    for(const key of ["dimension-door","etherealness"]) {
        const {target,state,sim,roller,roundStats}=field("forcecage",{enemy:[key]})
        target.saveBonuses.cha=-10
        const action=target.actions.find(a=>a.srd?.key===key)
        assert.ok(sim.resolveTurnAction(state,target,action,roller,roundStats))
        assert.equal(target.position.x,9)
        assert.equal(target.position.y,2)
        assert.ok(!target.srdEffects?.some(e=>e.key===key),key)
    }
})

test("a force sphere or dome allows movement along the interior but prevents leaving and crossing",()=>{
    for(const mode of ["sphere","dome"]) {
        const {target,world,point,actor}=field("wall-of-force",{mode})
        assert.ok(world.lineOfEffect(target,point(10)))
        assert.ok(world.forcedMovement(target,[])(point(10).position))
        assert.ok(!world.forcedMovement(target,[])(point(13).position))
        assert.ok(!world.lineOfEffect(actor,target))
        assert.ok(world.canSee(actor,target))
        assert.ok(world.lineOfEffect(point(7,2,20),point(13,2,20)))
    }
})

test("force panels support vertical, horizontal and diagonal planes in three dimensions",()=>{
    for(const [normal,tests] of [
        [[1,0,0],[[[7,2],[11,2],false],[[7,2],[7,3],true],[[7,2,30],[11,2,30],true]]],
        [[0,0,1],[[[9,2,-10],[9,2,20],false],[[7,2,20],[11,2,20],true]]],
        [[1,0,1],[[[6,2,-5],[12,2,5],false],[[5,2,10],[7,2,0],true]]]
    ]) {
        const {world,point}=field("wall-of-force",{mode:"plane",normal})
        for(const [a,b,allowed] of tests) assert.equal(world.lineOfEffect(point(...a),point(...b)),allowed,JSON.stringify({normal,a,b}))
    }
})

test("Disintegrate needs a visible force target, destroys the wall, and never harms a creature behind it",()=>{
    for(const sight of [0,60]) {
        const {actor,target,world,entry,state,sim,roller,roundStats}=field("wall-of-force",{enemy:["disintegrate"]})
        const action=target.actions.find(a=>a.srd?.key==="disintegrate")
        action.srd.effectId=entry.id
        target.senses.seeInvisibility=sight
        const ctx={actor:target,state,sim,action}
        assert.equal(srdTargets(ctx).length,sight?1:0)
        assert.equal(sim.resolveTurnAction(state,target,action,roller,roundStats),!!sight)
        assert.equal(!!actor.concentration,!sight)
        assert.equal(world.lineOfEffect(actor,target),!!sight)
        assert.equal(actor.currentHP,120)
        assert.equal(target.currentHP,120)
        assert.equal(target.spellSlots[6].value,sight?1:2)
    }
})

test("marked planar destinations and map portals cannot skip the prison save",()=>{
    for (const gate of [false,true]) {
        const {target,sim,roller,state,roundStats,point}=field("forcecage",{enemy:["plane-shift"]})
        target.saveBonuses.cha=-20
        if(gate) {
            const step={...point(14).position,cost:0,teleport:true}
            assert.equal(travelStep(sim,state,target,step,roller,roundStats,()=>30),false)
        } else {
            target.currentHP=5
            target.srd.planarDestination={name:"Temple",plane:"astral"}
            const action=target.actions.find(a=>a.srd?.key==="plane-shift")
            assert.ok(sim.resolveTurnAction(state,target,action,roller,roundStats))
            assert.equal(target.spellSlots[7].value,1)
        }
        assert.equal(target.position.x,9)
        assert.ok(!target.srdDeparture)
        assert.ok(target.engaged)
    }
})

test("a ray reaches the actual near face of a plane, never its bounding sphere through a wall",()=>{
    const {entry,target,state,sim}=field("wall-of-force",{mode:"plane",enemy:["disintegrate"]})
    const action=target.actions.find(a=>a.srd?.key==="disintegrate")
    target.senses.truesight=120
    action.srd.effectId=entry.id
    action.range=10
    target.position.x=12
    assert.equal(srdTargets({state,sim,action,actor:target}).length,0)
    target.position.x=11
    assert.ok(srdActionScore({state,sim,action,actor:target})>0)
})

test("disintegrating a large barred cage opens a ten foot section, not every face",()=>{
    const {entry,target,state,sim,roller,roundStats,point,world}=field("forcecage",{mode:"cage",enemy:["disintegrate"]})
    const action=target.actions.find(a=>a.srd?.key==="disintegrate")
    target.senses.truesight=120
    action.srd.effectId=entry.id
    assert.ok(sim.resolveTurnAction(state,target,action,roller,roundStats))
    assert.ok(!entry.removed)
    const move=world.forcedMovement(target,[])
    const exits=[point(6),point(13),point(9,6)].map(p=>!!move(p.position))
    assert.equal(exits.filter(Boolean).length,1)
    assert.ok(exits[0])
})

test("a transparent force box blocks access to the sky even if a second enemy shares the box",()=>{
    const inside=fighter("inside","party",[],{position:{x:10,y:2,elevation:0,levelId:"base"}})
    const c=field("forcecage",{mode:"box",enemy:["call-lightning"],extra:[inside]})
    const action=c.target.actions.find(a=>a.srd?.key==="call-lightning")
    inside.engaged=true
    assert.ok(c.world.canSee(c.target,inside))
    assert.ok(c.world.lineOfEffect(c.target,inside))
    assert.equal(srdTargets({...c,actor:c.target,action}).length,0)
    assert.ok(!c.sim.resolveTurnAction(c.state,c.target,action,c.roller,c.roundStats))
    assert.equal(c.target.spellSlots[3].value,2)
})
