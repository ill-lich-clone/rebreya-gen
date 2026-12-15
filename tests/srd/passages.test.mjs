import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"

const at=(x,y=2,elevation=0,levelId="base")=>({x,y,elevation,levelId})
function prepare(key="passwall",extra=[],opts={}) {
    const wall={id:"long",c:[300,0,300,1500],sight:20,move:20,light:20,sound:20,
        flags:{"rebreya-gen":{material:"stone",thickness:4}}}
    const c=verticalScene([key],{walls:[wall],extra,x:6,levels:[{id:"base"},{id:"loft"}],...opts})
    if (key==="stone-shape") c.actor.position.x=2
    const cast=(t=c.actor)=>resolveSrdAction({...c,actor:t,action:t.actions.find(a=>a.srd?.key===key)})
    const open=(...args)=>c.state.world.lineOfEffect(at(1,...args),at(6,...args))
    return {...c,open,cast}
}
test("passwall gives eight feet of height, stone shape gives five, and a creature must actually fit",()=>{
    for(const [key,h] of [["passwall",8],["stone-shape",5]]) {
        const {state,actor,cast,open}=prepare(key)
        assert.ok(cast())
        assert.ok(open(2,0))
        assert.ok(open(2,h-.1))
        assert.ok(!open(2,h))
        assert.ok(!open(2,30))
        assert.ok(!open(2,0,"loft"))
        assert.ok(state.world.canPlace(actor,at(2.5,2,0),state.combatants))
        assert.ok(!state.world.canPlace(actor,at(2.5,2,h-4),state.combatants))
        assert.ok(!state.world.canPlace({...actor,depth:2},at(2.5),[]))
    }
})

test("separate casters on one wall can open independent passages and closing one ejects only its own occupants",()=>{
    for(const [y,z,floor] of [[10,0,"base"],[2,10,"base"],[2,0,"loft"]]) {
        const ally=fighter("ally","party",["passwall"],{position:at(1,y,z,floor)})
        const c=prepare("passwall",[ally])
        const {cast,state,actor,open}=c
        assert.ok(cast())
        const entry=state.srdZones[0]
        assert.ok(cast(ally))
        assert.ok(open(2))
        assert.ok(open(y,z,floor))
        actor.position=at(2.5)
        ally.position=at(2.5,y,z,floor)
        detach(c,entry)
        assert.ok(!open(2))
        assert.ok(open(y,z,floor))
        assert.notEqual(actor.position.x,2.5)
        assert.deepEqual(ally.position,at(2.5,y,z,floor))
    }
})

test("wall creation finds a free space on the selected side if both direct landing cells are occupied",()=>{
    for (const key of ["wall-of-ice","wall-of-stone"]) {
        const extra=[4,6].map(x=>fighter("token"+x,"enemy",[],{position:at(x)}))
        const c=verticalScene([key],{extra,x:5,flags:{"rebreya-gen":{material:"stone"}}})
        assert.ok(resolveSrdAction(c))
        assert.ok(c.target.position.x>5)
        assert.notEqual(c.target.position.y,2)
        assert.ok(c.state.world.canPlace(c.target,c.target.position,c.state.combatants))
        assert.deepEqual(extra.map(t=>t.position.x),[4,6])
    }
})
