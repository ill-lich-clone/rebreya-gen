import assert from "node:assert/strict"
import { CombatActionModel } from "../scripts/combat-simulator.mjs"
import { castSpace } from "../scripts/srd/space.mjs"
import { detach, effect, has } from "../scripts/srd/core.mjs"

function terrain(ctx) {
    const {key,actor,target}=ctx
    actor.position={x:0,y:0,elevation:0,levelId:"base"}
    if (key==="lands-stride") {
        const region=(x,magical)=>({id:String(x),shapes:[{type:"rectangle",x,y:0,width:100,height:100}],
            behaviors:[{type:"dnd5e.difficultTerrain",system:{magical,types:["plants"]}}]})
        target.position={x:3,y:0,elevation:0,levelId:"base"}
        const world=ctx.scene(true,{height:100,regions:[region(100,false),region(200,true)]})
        assert.deepEqual(world.path(actor,target,5).map(step=>step.cost),[5,10])
    } else {
        const stairs={id:"rock",levels:["base","top"],shapes:[{type:"rectangle",x:0,y:0,width:100,height:100}],
            behaviors:[{type:"changeLevel",system:{movementActions:["climb"]}}]}
        target.position={x:1,y:0,levelId:"top",elevation:15}
        const world=ctx.scene(true,{levels:[{id:"base",elevation:{bottom:0}},{id:"top",elevation:{bottom:15}}],regions:[stairs]})
        assert.equal(world.path(actor,target,5)[0].cost,15)
    }
    return "movement"
}

function sense(ctx) {
    const {actor,target,key}=ctx
    const distance={"blindsense":2,"feral-senses":6,"devils-sight":24,"witch-sight":6}[key]
    target.position.x=actor.position.x+distance
    target.conditions=[{id:"invisible"}]
    const world=ctx.scene()
    if (key==="devils-sight") {
        world.setZones([{kind:"darkness",position:target.position,radius:10}])
        assert.ok(!world.canSee(actor,target))
        target.conditions=[]
        assert.ok(world.canSee(actor,target))
    } else if (key==="witch-sight") {
        assert.ok(world.canSee(actor,target))
        target.position.x++
        assert.ok(!world.canSee(actor,target))
    } else {
        assert.ok(!world.canSee(actor,target) && world.canSense(actor,target))
        target.position.x++
        assert.ok(!world.canSense(actor,target))
    }
    return "detection"
}

export function testScene(ctx) {
    const {actor,key,target,other,roller,sim,state}=ctx
    switch(key){
        case "lands-stride":
        case "second-story-work": return terrain(ctx)
        case "blindsense":
        case "feral-senses":
        case "witch-sight":
        case "devils-sight": return sense(ctx)
        case "supreme-sneak":
        case "natures-veil": {
            ctx.scene(false)
            actor.conditions=[{id:"invisible"}]
            target.passivePerception=other.passivePerception=actor.srd.skills.ste.total+(key==="supreme-sneak"?12:5)
            actor.movementSpent=actor.speed/2
            if (key==="supreme-sneak") {
                const rolls=[2,18]
                roller.die=()=>rolls.shift()
            }
            assert.ok(sim.tryHide(state,actor,roller) && actor.bonusSpent && actor.actionSlotsRemaining===1)
            assert.ok(actor.sneaking)
            return "detection"
        }
        case "slow-fall": {
            const action=new CombatActionModel({name:"Гравитация",type:"save",tags:["spell"],srd:{key:"reverse-gravity"}})
            const next={...ctx,actor:target,action,key:"reverse-gravity"}
            castSpace(next,[actor])
            assert.equal(actor.position.elevation,100)
            detach(next,effect(target,next.key))
            assert.equal(actor.position.elevation,0)
            assert.ok(!actor.reactionAvailable && actor.currentHP===actor.maxHP && !has(actor,"prone"))
            assert.ok(other.currentHP<other.maxHP && has(other,"prone"))
            return "reaction"
        }
        case "use-magic-device": {
            const fire=actor.actions.find(a=>a.srd?.key==="fireball")
            const hands=actor.actions.find(a=>a.srd?.key==="burning-hands")
            assert.ok(!fire.consumesSpellSlot && sim.isActionAvailable(fire,state.options,actor))
            assert.equal(fire.costs[0].key,hands.costs[0].key)
            assert.equal(fire.costs[0].cost,3)
            assert.equal(fire.costs[0].remaining,3)
            sim.consumeAction(actor,fire)
            assert.equal(actor.pools[fire.costs[0].key],0)
            assert.ok(!sim.isActionAvailable(hands,state.options,actor))
            return "resource"
        }
    }
}
