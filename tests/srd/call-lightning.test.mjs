import assert from "node:assert/strict"
import test from "node:test"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {fighter,setup} from "./duel.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/targets.mjs"

const key="call-lightning"
const point=(x,y=5,elevation=0)=>({x,y,elevation,levelId:"field"})
const flags=values=>({"rebreya-gen":values})
const shelter=(x=2,disabled=false)=>({id:"room",shapes:[{type:"rectangle",x:x*100,y:500,width:100,height:100}],
    behaviors:[{type:"suppressWeather",disabled}]})
const wall=(height,levels=["field"],extra={})=>({id:"wall",c:[100,100,100,900],levels,
    move:20,sight:20,flags:flags({height}),...extra})
function encounter({x=8,base=0,top=150,extra=[],weather="",walls=[],regions=[],meta={},dark=false,slot=3}={}) {
    const c=setup([key],[],extra)
    const {state,actor,action,target,roller,sim,roundStats}=c
    const data={id:"storm",width:4000,height:2200,grid:{size:100,type:1,distance:5,units:"ft"},
        levels:[{id:"field",elevation:{bottom:base,top}}],walls,weather,regions,flags:flags(meta),
        environment:{globalLight:{enabled:!dark,bright:true}}}
    actor.position=point(2,5,base)
    target.position=point(x,5,base)
    target.start=true
    target.saveBonuses.dex=-10
    const before=structuredClone(data)
    const scene=captureScene(data)
    startEncounter(sim,state,scene)
    state.roller=roller
    state.srdTurn=1
    actor.actionSlotsRemaining=1
    actor.turnSpellCast={}
    for (let i=3;i<slot;i++) actor.spellSlots[i].value=0
    const rolls=[],roll=roller.roll.bind(roller)
    roller.roll=(s,...args)=>{
        if (/^\d+d10$/.test(s)) {
            rolls.push(s)
            return parseInt(s)*6
        }
        return roll(s,...args)
    }
    const cast=(a=action)=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    const next=()=>{
        actor.turnSpellCast={}
        actor.turnActionSpent=actor.bonusSpent=false
        actor.actionSlotsRemaining=1
        ++state.round
        ++state.srdTurn
        return actor.actions.find(a=>a.srd?.key===key && a.srd.follow)
    }
    return {...c,data,before,scene,rolls,cast,next}
}

test("the cloud needs a visible point 100 feet overhead and ten feet of clearance on the caster's level",()=>{
    for (const opts of [{top:104},{base:30,top:134},{dark:true},{walls:[wall(120)]},{walls:[wall(110,["field"],{door:1,ds:0})]}]) {
        const c=encounter(opts)
        if (opts.dark) c.actor.senses.darkvision=60
        assert.ok(c.state.world.canSee(c.actor,c.target),JSON.stringify(opts))
        assert.equal(srdActionScore(c),0,JSON.stringify(opts))
        assert.equal(srdTargets(c).length,0)
        assert.ok(!c.cast())
        assert.equal(c.actor.spellSlots[3].value,2)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.rolls.length,0)
    }
    for(const opts of [{top:105},{base:30,top:135},{walls:[wall(95)]},{walls:[wall(120,["other"])]},
        {walls:[wall(140,["field"],{door:1,ds:1})]},{walls:[wall(150,["field"],{c:[1700,0,1700,1200]})]}]) {
        const c=encounter(opts)
        assert.ok(srdActionScore(c)>0,JSON.stringify(opts))
        assert.ok(c.cast())
        assert.deepEqual(c.rolls,["3d10"])
    }
})

test("existing storm bonus respects native weather, explicit settings and active shelter at cast time",()=>{
    for (const [opts,bonus] of [
        [{weather:"rainStorm"},1],[{weather:"rain"},0],[{weather:"other"},0],[{meta:{wind:{mph:40}}},0],
        [{weather:"rainStorm",meta:{storm:false}},0],[{meta:{storm:true}},1],
        [{weather:"rainStorm",meta:{outdoors:false}},0],[{weather:"rainStorm",regions:[shelter()]},0],
        [{weather:"rainStorm",regions:[shelter(2,true)]},1],[{weather:"rainStorm",regions:[shelter(8)]},1]
    ]) {
        const c=encounter(opts)
        const snap=structuredClone(c.scene)
        assert.ok(c.cast(),JSON.stringify(opts))
        assert.deepEqual(c.rolls,[(3+bonus)+"d10"],JSON.stringify(opts))
        assert.equal(c.target.maxHP-c.target.currentHP,(3+bonus)*6)
        assert.deepEqual(c.data,c.before)
        assert.deepEqual(c.scene,snap)
    }
})

test("storm and upcast dice persist independently of later weather and height, follow costs one action",()=>{
    for (const storm of [true,false]) {
        const c=encounter({weather:"rainStorm",slot:5,regions:[shelter(storm?4:2)]})
        const {actor,sim,state}=c
        assert.ok(c.cast())
        const concentration=actor.concentration
        assert.equal(actor.spellSlots[5].value,1)
        const next=c.next()
        assert.ok(next)
        actor.position=point(4,5,60)
        const slots=structuredClone(actor.spellSlots)
        assert.ok(c.cast(next))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.deepEqual(actor.spellSlots,slots)
        assert.equal(actor.concentration,concentration)
        assert.deepEqual(c.rolls,Array(2).fill(storm?"6d10":"5d10"))
        sim.endConcentration(state,actor)
        assert.ok(!actor.actions.includes(next))
        assert.ok(!c.cast(next))
    }
})
test("each creature within five feet of the strike saves once, including above and below but never through a wall",()=>{
    const others=[[8,5,5],[8,5,-5],[8,5,10],[9,5,0],[8,6,0],[8,7,0]].map(([x,y,z],i)=>
        fighter("near"+i,"party",[],{position:point(x,y,z)}))
    for (const t of others) t.saveBonuses.dex=-10
    others[4].saveBonuses.dex=20
    const c=encounter({base:-10,extra:others,walls:[wall(30,["field"],{c:[900,300,900,700]})]})
    c.actor.position=point(2)
    c.target.position=point(8)
    assert.ok(c.cast())
    assert.equal(c.target.maxHP-c.target.currentHP,18)
    assert.deepEqual(others.map(t=>t.maxHP-t.currentHP),[18,18,0,0,9,0])
    assert.deepEqual(c.rolls,["3d10"])
})
test("use the SRD target range, block an unseen point, and let only the local storm affect each trial",()=>{
    const c=encounter({x:26})
    assert.ok(c.cast())
    const r=c.next()
    c.target.position=point(27)
    assert.ok(!c.cast(r))
    c.target.position=point(8)
    c.target.hidden=true
    assert.ok(!c.cast(r))
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.deepEqual(c.rolls,["3d10"])
})

test("a recurring bolt is still a spell effect for defensive saves without recasting or revealing an impossible cast",()=>{
    for (const defense of ["resistance","mantle"]) {
        const c=encounter({weather:"rainStorm"})
        if (defense==="resistance") c.target.srd.monster={magicResistance:true}
        else c.target.srd.wards={mantle:true}
        const modes=[]
        const roll=c.roller.d20.bind(c.roller)
        c.roller.d20=(mode,...args)=>{modes.push(!!mode?.advantage);return roll(mode,...args)}
        assert.ok(c.cast())
        const follow=c.next()
        assert.ok(!follow.tags.includes("spell"))
        assert.ok(c.cast(follow))
        assert.deepEqual(modes,[true,true],defense)
    }
    const invalid=encounter({top:15})
    invalid.actor.hidden=true
    const events=invalid.state.events?.length
    assert.ok(!invalid.cast())
    assert.ok(invalid.actor.hidden)
    assert.equal(invalid.state.events?.length,events)
})

test("a large target at maximum range is struck at a reachable point, with no spillover beyond it",()=>{
    const ally=fighter("beyond","party",[],{position:point(28,6)})
    ally.saveBonuses.dex=-10
    const c=encounter({x:26,extra:[ally]})
    c.target.size={width:3,height:3}
    c.target.position=point(26,4)
    assert.equal(c.sim.distance(c.state,c.actor,c.target),120)
    const hits=c.sim.chooseTargets(c.state,c.actor,c.action,{onPlacement:p=>{
        assert.ok(c.state.world.distance(c.actor,{position:{...p.center,x:p.center.x-.5,y:p.center.y-.5}})<=120)
    }})
    assert.ok(hits.includes(c.target))
    assert.ok(!hits.includes(ally))
    assert.ok(c.cast())
    assert.ok(c.target.currentHP<c.target.maxHP)
    assert.equal(ally.currentHP,ally.maxHP)
})
test("no target means no reveal, noise or spent slot even though the cloud would fit",()=>{
    for (const edit of [t=>t.hidden=true,t=>t.position.x=32]) {
        const c=encounter()
        c.actor.hidden=true
        edit(c.target)
        let observations=0
        const original=c.sim.observeSpell.bind(c.sim)
        c.sim.observeSpell=(...args)=>{++observations;return original(...args)}
        assert.ok(!c.cast())
        assert.ok(c.actor.hidden)
        assert.equal(observations,0)
        assert.equal(c.actor.spellSlots[3].value,2)
    }
})
