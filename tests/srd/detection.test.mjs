import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {resolveSrdAction,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"

const divine="divine-sense", detect="detect-evil-and-good"
const flags=data=>({"rebreya-gen":data})
const wall=(material,thickness,door=0)=>({id:"gate",c:[300,0,300,1500],move:20,sight:20,light:20,door,ds:0,flags:flags({thickness,material})})
function setup(key=divine,opts={}) {
    const c=verticalScene([key,"magic-missile"],opts)
    const {state,actor,target,sim,roller,roundStats}=c
    state.options.showDebugRun=true
    target.srd.kind="fiend"
    target.conditions.push({id:"invisible"})
    target.sneaking=true
    const cast=()=>resolveSrdAction(c)
    const sense=()=>state.world.canSense(actor,target)
    const events=()=>state.events?.filter(e=>e.type==="detect") ?? []
    const move=(x,t=target)=>{
        t.position={...t.position,x}
        sim.moved(state,t,roller,roundStats,5)
    }
    return {...c,cast,sense,events,move}
}

test("both senses locate a creature without granting sight or removing disadvantage",()=>{
    for(const key of [divine,detect]) {
        const c=setup(key)
        const {actor,target,state,cast,sim,roller,sense,events}=c
        const weapon=attack()
        assert.ok(!sense())
        assert.ok(cast(),key)
        assert.ok(sense())
        assert.ok(!state.world.canSee(actor,target))
        assert.equal(events()[0].kind,"fiend")
        assert.equal(events()[0].targetId,target.id)
        assert.equal(events()[0].name,undefined)
        assert.deepEqual(events()[0].location,target.position)
        assert.equal(srdTargets({...c,action:actor.actions.find(a=>a.srd?.key==="magic-missile")}).length,0)
        assert.ok(sim.canTarget(state,actor,target,weapon))
        let mode
        roller.d20Result=m=>{mode=m;return {value:10,rolls:[10],mode:"normal"}}
        sim.resolveAttackDamage(state,actor,target,weapon,roller,c.roundStats,weapon.attacks[0])
        assert.ok(mode.disadvantage)
        if (key===detect) {
            sim.endConcentration(state,actor,{})
        } else {
            srdEvent(c,"end")
            srdEvent(c,"start")
            assert.ok(sense())
            srdEvent(c,"end")
        }
        assert.ok(!sense())
    }
})
test("the spell penetrates thin material, never lead or an unspecified blocking wall, and does not allow attacking through it",()=>{
    for(const [material,thickness,pass] of [["stone",.99,true],["stone",1,false],["wood",2.99,true],["wood",3,false],
        ["dirt",3,false],["metal",1/13,true],["steel",1/12,false],["lead",.001,false],["",.1,false],["stone",undefined,false]]) {
        for(const key of [divine,detect]) {
            const {actor,target,state,cast,sense,events,sim}=setup(key,{walls:[wall(material,thickness)]})
            assert.ok(cast(),key)
            const expected=key===detect && pass
            assert.equal(sense(),expected,key+" "+material+" "+thickness)
            assert.equal(events().length,Number(expected))
            assert.ok(!sim.canTarget(state,actor,target,attack()))
        }
    }
})
test("range, type, active spells, scene hiding and entry into the radius are checked independently",()=>{
    for(const key of [divine,detect]) {
        const {target,cast,sense,move,events}=setup(key,{x:20})
        assert.ok(cast())
        assert.equal(events().length,0)
        move(key===detect?7:13)
        assert.ok(sense())
        assert.equal(events().length,1)
        target.srdEffects=[{key:"mind-blank"}]
        assert.equal(sense(),key===divine)
        target.srdEffects=[]
        for (const kind of ["celestial","undead","fey","elemental","aberration","humanoid"]) {
            target.srd.kind=kind
            assert.equal(sense(),["celestial","undead"].includes(kind) || key===detect && kind!=="humanoid")
        }
        target.srd.kind="fiend"
        target.hidden=true
        assert.ok(!sense())
        target.hidden=false
        move(17)
        assert.ok(!sense())
    }
})
test("closed doors, sanctified places, tiles without weight and loose objects use the snapshot only",()=>{
    const regions=[{id:"temple",flags:flags({sanctity:"consecrated"}),shapes:[{type:"rectangle",x:300,y:200,width:1800,height:200}]}]
    const tile=(id,x,data)=>({id,x,y:200,width:100,height:100,flags:flags(data)})
    const tiles=[tile("skull",400,{object:{weight:2,sanctity:"desecrated"}}),tile("altar",500,{sanctity:"consecrated"}),
        tile("far",2100,{sanctity:"desecrated"}),tile("n",400,{sanctity:"unknown"})]
    const {actor,target,state,sim,cast,sense,move,events}=setup(divine,{regions,tiles,walls:[wall("wood",.5,1)]})
    const original=structuredClone(state.scene)
    target.engaged=false
    target.conditions.push({id:"deafened"},{id:"blinded"})
    move(2,actor)
    assert.ok(cast())
    assert.equal(events().length,0)
    assert.equal(state.srdObjects.length,1)
    assert.ok(changeDoor(sim,state,actor,"gate",true))
    assert.ok(sense())
    assert.equal(target.engaged,false)
    assert.deepEqual(events().filter(e=>e.sanctity).map(e=>[e.placeId,e.sanctity]).sort(),[
        ["region:temple","consecrated"],["tile:altar","consecrated"],["tile:skull","desecrated"]])
    assert.ok(changeDoor(sim,state,actor,"gate",false))
    assert.ok(!sense())
    assert.deepEqual(state.scene,original)
})

test("a batch battle without replay senses the same targets and never scans unnamed terrain for the log",()=>{
    const c=setup(detect,{walls:[wall("wood",1)]})
    c.state.options.showDebugRun=false
    assert.ok(c.cast())
    assert.ok(c.sense())
    assert.ok(!c.state.srdDetectors)
    c.target.position.x=9
    assert.ok(!c.sense())
})
test("an invisible fiend leaves no detection report if explicitly hidden by the GM or on another plane",()=>{
    for(const property of ["hidden","srdIsolated","etherealPlane"]) {
        const c=setup()
        c.target[property]=true
        assert.ok(c.cast())
        assert.ok(!c.sense())
        assert.equal(c.events().length,0)
    }
})
