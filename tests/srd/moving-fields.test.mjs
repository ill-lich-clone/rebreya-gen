import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {attach,inside} from "../../scripts/srd/core.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/targets.mjs"
import {canTransform} from "../../scripts/srd/forms.mjs"

function run(key,opts={}) {
    const c=verticalScene([key],{x:8,globalLight:false,...opts})
    const {sim,state,actor,target,action,roller,roundStats}=c
    actor.senses.darkvision=120
    const phase=(phase="start",t=target)=>srdEvent({...c,actor:t},phase)
    const use=a=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    assert.ok(use(action))
    const field=state.srdZones.find(e=>e.key===key)
    const follow=field.follow
    const turn=()=>{
        state.round++
        actor.bonusSpent=false
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        phase("start",actor)
    }
    return {...c,phase,field,follow,turn,move:()=>use(follow)}
}

test("Moonbeam lights a 40 foot cylinder, begins on the target turn, and moves by action from the old location",()=>{
    const {state,actor,target,follow,field,phase,turn,move,sim}=run("moonbeam")
    const light=p=>state.world.illumination(p)
    assert.equal(light(target),"dim")
    assert.equal(light({...target.position,elevation:35}),"dim")
    assert.equal(light({...target.position,elevation:45}),"dark")
    assert.equal(light({...target.position,y:4}),"dark")
    assert.equal(target.currentHP,120)
    assert.equal(follow.actionSlot,"action")
    const ctx={state,actor,action:follow,sim}
    target.position.x=21
    assert.equal(srdTargets(ctx).length,0)
    turn()
    assert.ok(srdActionScore(ctx)>0)
    const focus=actor.concentration, slot=actor.spellSlots[2].value
    assert.ok(move())
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.concentration,focus)
    assert.equal(actor.spellSlots[2].value,slot)
    assert.equal(field.zone.position.x,20)
    assert.equal(light(target),"dim")
    assert.equal(light({...target.position,x:8}),"dark")
    assert.equal(target.currentHP,120)
    phase("move")
    assert.equal(target.currentHP,120)
    phase()
    assert.ok(target.currentHP<120)
    assert.equal(srdActionScore(ctx),0)
    sim.endConcentration(state,actor)
    assert.equal(light(target),"dark")
    assert.ok(!actor.actions.includes(follow))
})

test("a shapechanger who fails the save reverts and cannot transform while still in Moonbeam",()=>{
    for(const shapechanger of [false,true]) {
        const c=run("moonbeam")
        const {actor,state,target,roller,phase}=c
        const original={srd:{...target.srd,shapechanger}}
        const changed=attach({...c,actor:target},target,{key:"wild-shape",form:true,original})
        const rolls=[]
        const d20=roller.d20.bind(roller)
        roller.d20=mode=>{rolls.push(mode);return d20(mode)}
        phase()
        assert.equal(!!rolls[0].disadvantage,shapechanger)
        assert.equal(!!changed.removed,shapechanger)
        if (shapechanger) {
            const ctx={...c,actor:target,key:"shapechange"}
            assert.equal(canTransform(ctx,target),false)
            target.position.x+=4
            phase("move")
            assert.equal(canTransform(ctx,target),true)
        }
        assert.ok(actor.concentration)
        assert.equal(state.srdZones.length,1)
    }
})

test("Flaming Sphere occupies an empty square, creates both light radii and rams for a bonus without another spell",()=>{
    const {actor,state,target,move,phase,field,follow,sim}=run("flaming-sphere")
    const p=field.zone.position
    assert.notEqual(p.x,target.position.x)
    assert.equal(state.world.illumination({...p,x:p.x+4}),"bright")
    assert.equal(state.world.illumination({...p,x:p.x+7}),"dim")
    assert.equal(state.world.illumination({...p,x:p.x+9}),"dark")
    assert.equal(target.currentHP,120)
    assert.equal(follow.actionSlot,"bonus")
    assert.equal(follow.costs.length,0)
    const slot=actor.spellSlots[2].value
    assert.ok(move())
    assert.ok(actor.bonusSpent)
    assert.equal(move(),false)
    assert.equal(actor.spellSlots[2].value,slot)
    assert.equal(target.currentHP,116)
    phase("end")
    assert.equal(target.currentHP,112)
    sim.endConcentration(state,actor)
    assert.equal(state.world.illumination(p),"dark")
    assert.ok(!actor.actions.includes(follow))
})

test("moving the sphere respects 30 feet, stops at the opponent, and does not cross a closed wall",()=>{
    for (const sealed of [false,true]) {
        const walls=sealed ? [{id:"stone",c:[1000,0,1000,1500],sight:0,move:20}] : []
        const {target,state,move,field,turn}=run("flaming-sphere",{walls})
        const x=field.zone.position.x
        target.position.x=18
        turn()
        if (sealed) {
            move()
            assert.ok(field.zone.position.x<10)
            assert.equal(target.currentHP,120)
        } else {
            assert.ok(move())
            assert.equal(field.zone.position.x,x+6)
            assert.ok(!inside(state,field,target))
            assert.equal(target.currentHP,120)
            turn()
            assert.ok(move())
            assert.equal(field.zone.position.x,17)
            assert.ok(target.currentHP<120)
        }
    }
})

test("the sphere can clear a five-foot barrier, but not a higher barrier or a door",()=>{
    for(const [height,door,clear] of [[5,0,true],[6,0,false],[3,1,false]]) {
        const walls=[{id:"curb",c:[1000,0,1000,1500],door,sight:0,move:20,flags:{"rebreya-gen":{height}}}]
        const {target,state,move,turn}=run("flaming-sphere",{walls})
        target.position.x=12
        turn()
        move()
        assert.equal(target.currentHP<120,clear,height+"/"+door)
        assert.ok(!state.world.doors.get("curb"))
    }
})

test("the sphere jumps a marked 10-foot pit if it can land, but cannot traverse a wider gap",()=>{
    for(const wide of [false,true]) {
        const regions=[{id:"pit",flags:{"rebreya-gen":{pit:true}},shapes:[
            {type:"rectangle",x:900,y:0,width:wide?300:200,height:1500}]}]
        const {target,move,turn,field}=run("flaming-sphere",{regions})
        target.position.x=13
        turn()
        move()
        assert.equal(target.currentHP<120,!wide)
        assert.ok(wide ? field.zone.position.x<9 : field.zone.position.x===12)
    }
})
