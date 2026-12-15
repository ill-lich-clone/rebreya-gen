import test,{before} from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {attachBuff} from "../../scripts/srd/enchantments.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"

const check=existsSync(packDirectory)?test:test.skip
const meta={flags:{"rebreya-gen":{sunlight:true}}}
const base="iGBdQA3IuKsurcUy"
let pack
before(async()=>{
    if (!existsSync(packDirectory)) return
    const {monsters}=await readPacks(["monsters"])
    pack=monsters.filter(d=>d.items.some(i=>i.system.identifier==="sunlight-sensitivity"))
})

function build(d,change=()=>{}) {
    d=structuredClone(d)
    d.id=d._id
    for(const i of d.items)i.id=i._id
    const t=d.items.find(i=>i.system.identifier==="sunlight-sensitivity")
    change(d,t)
    return imported(d)
}

function scene({sun=false,ambient=[],tokens=[],door=false,dark=0,bright=true,moveTarget=3,change}={}) {
    const actor=build(pack.find(d=>d._id===base),change)
    const c=trial(actor)
    const {sim,state,target}=c
    actor.position={x:2,y:2,elevation:0,levelId:"a"}
    target.position={x:moveTarget,y:2,elevation:0,levelId:"a"}
    target.start=true
    target.AC=15
    const doc={id:"day",width:2000,height:500,...sun && meta,levels:[{id:"a",elevation:{bottom:0,top:40}},
        {id:"b",elevation:{bottom:40,top:100}}],grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:bright,bright:true,darkness:{min:0,max:.7}},darknessLevel:dark},
        walls:door?[{id:"d",move:20,sight:20,light:20,sound:20,c:[200,0,200,500],door:1,ds:0}]:[],
        lights:ambient,tokens}
    const source=JSON.stringify(doc)
    startEncounter(sim,state,captureScene(doc))
    const a=actor.actions.find(a=>a.srd?.duergarDie===8)
    c.chance=()=>sim.estimatedAttackChance(state,actor,target,a,false)
    c.sun=()=>state.world.sunlight(actor)
    c.action=a
    c.mode=()=>{
        let seen
        c.roller.d20Result=opts=>{seen||=opts;return {value:14,rolls:[14],mode:"normal"}}
        sim.resolveAttackDamage(state,actor,target,a,c.roller,c.roundStats,a.attacks[0])
        return seen
    }
    c.sight=activity=>checkMode(c,actor,"wis",{skill:"prc",activity,subject:target})
    c.passive=()=>sim.perception(actor,target,state.options)
    c.verify=()=>assert.equal(JSON.stringify(doc),source)
    return c
}

check("all eight SRD sunlight traits require the matching parent, embedded feature and 2014 rules",()=>{
    assert.equal(pack.length,8)
    for(const doc of pack) {
        const real=build(doc,(d,i)=>{
            d.id="translated"
            d._stats.compendiumSource="Compendium.dnd5e.monsters.Actor."+doc._id
            i.name="Свет"
            i.system.identifier="other"
        })
        assert.ok(real.srd?.monster?.sunlight,doc.name)
        for(const change of [(d,i)=>i.id="wrong",d=>d._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.13K3XK2A3wwxVKLD",
            d=>d.system.source.rules="2024",(d,i)=>i.system.source.rules="2024"]) {
            assert.ok(!build(doc,change).srd?.monster?.sunlight,doc.name)
        }
    }
})

check("only explicit sunlight gives actual and predicted attack disadvantage and reduces sight perception",()=>{
    const c=scene({sun:true}),base=scene()
    assert.equal(base.sun(),false)
    assert.equal(base.chance(),.5)
    assert.ok(!base.mode().disadvantage)
    assert.equal(c.sun(),true)
    assert.equal(c.chance(),.25)
    assert.equal(c.mode().disadvantage,true)
    assert.equal(c.passive(),base.passive()-5)
    assert.ok(c.sight("sight").disadvantage)
    assert.ok(!c.sight("hearing").disadvantage)
    assert.ok(!c.sight("smell").disadvantage)
    c.actor.advantage=true
    assert.equal(c.chance(),.5)
    c.actor.advantage=false
    c.state.options.useAdvantage=false
    assert.equal(c.chance(),.5)
    assert.ok(!c.mode().disadvantage)
    assert.ok(!c.sight("sight").disadvantage)
    assert.equal(c.passive(),base.passive())
    assert.ok(!scene({sun:true,dark:.8}).sun())
    assert.ok(!scene({sun:true,bright:false}).sun())
    c.verify()
})

check("sunlight follows a light ray through doors, thresholds and levels, with a higher-priority darkness override",()=>{
    const lamp={...meta,id:"lamp",x:150,y:250,levels:["a"],config:{bright:10,dim:20,darkness:{min:0,max:.6}}}
    for(const ambient of [[{...lamp,levels:["b"]}],[{...lamp,hidden:true}],[{...lamp,flags:{}}],[{...lamp,elevation:30}]]) {
        assert.ok(!scene({ambient}).sun())
    }
    const c=scene({ambient:[lamp],door:true})
    assert.ok(!c.sun())
    assert.ok(c.state.world.door("d",true,c.actor))
    assert.ok(c.sun())
    assert.equal(c.chance(),.25)
    assert.ok(c.state.world.door("d",false,c.actor))
    assert.ok(!c.sun())
    assert.equal(c.chance(),.5)
    assert.ok(!scene({ambient:[lamp],dark:.9}).sun())
    const dark={id:"shade",x:220,y:250,config:{bright:20,negative:true,priority:4}}
    const shadow=scene({ambient:[lamp,dark],sun:true})
    assert.equal(shadow.state.world.illumination(shadow.actor),"magicalDarkness")
    assert.ok(!shadow.sun())
    c.verify()
})

check("the moving token light affects the observer, not every viewer of a sunlit subject",()=>{
    const token={...meta,id:"lamp",x:400,y:200,width:1,height:1,light:{bright:5,dim:10},level:"a"}
    const c=scene({tokens:[token]})
    assert.ok(c.sun())
    c.actor.position.x=1
    assert.ok(!c.sun())
    assert.ok(c.state.world.sunlight(c.target))
    assert.equal(c.chance(),.5)
    c.actor.position.x=2
    const obj={id:"carried",tokenId:"lamp",position:{x:4,y:2,levelId:"a",elevation:0}}
    c.state.world.setTokens([...c.state.combatants,obj])
    assert.ok(c.sun())
    obj.position.x=12
    assert.ok(!c.sun())
    c.verify()
})

check("daylight and mundane light are not the sun, both bright and dim parts of Sunbeam are",()=>{
    const c=scene({moveTarget:9})
    const {state,target,actor}=c
    state.world.setZones([{kind:"daylight",radius:60,position:target.position}])
    assert.ok(!c.sun())
    state.world.setZones([])
    const action={id:"spell",srd:{key:"sunbeam"},tags:["spell"],spellLevel:6}
    const entry=attachBuff({...c,action,key:"sunbeam",slot:6,actor:target},target)
    assert.equal(state.world.distance(actor,target),35)
    assert.ok(c.sun())
    actor.position.x=4
    assert.ok(c.sun())
    actor.position.x=1
    target.position.x=16
    c.event({...c,actor:target},"move")
    assert.ok(!c.sun())
    actor.position.x=12
    assert.ok(c.sun())
    detach(c,entry)
    assert.ok(!c.sun())
})

check("one AI decision reuses sunlight across candidates and recalculates after a change, ordinary attacks never query it",()=>{
    const c=scene({sun:true})
    const {sim,state,actor,target}=c
    const raw=state.world.sunlight
    let calls=0
    state.world.sunlight=t=>{calls++;return raw(t)}
    actor.actions=actor.actions.filter(a=>a.type==="attack")
    assert.ok(sim.chooseAction(state,actor))
    assert.equal(calls,1)
    assert.ok(sim.chooseAction(state,actor))
    assert.equal(calls,2)
    actor.srd.monster.sunlight=false
    sim.chooseAction(state,actor)
    sim.estimatedAttackChance(state,actor,target,c.action,false)
    c.passive()
    c.mode()
    assert.equal(calls,2)
})

check("hearing a hidden creature does not turn into a sight check, and advantage cancels sunlight",()=>{
    const c=scene({sun:true})
    const base=c.passive()+5
    c.target.invisible=true
    assert.equal(c.passive(),base)
    c.target.invisible=false
    c.actor.srd.monster.keen={hearing:true}
    assert.equal(c.passive(),base+5)
    c.actor.srd.monster.keen={sight:true}
    assert.equal(c.passive(),base)
})

check("a traveler at one HP compares the actual opportunity risk with the 40 percent withdrawal threshold",()=>{
    const c=scene({sun:true}),{actor,target,state,sim}=c
    target.currentHP=1
    state.options.opportunityRiskTolerance=0
    state.options.opportunityDisengageDropChance=.4
    const test=()=>sim.shouldDisengage(state,target,[actor])
    assert.equal(test(),false)
    const attacks=new Map([[actor,sim.reactionAttack(state,actor,target)]])
    assert.equal(sim.shouldDisengage(state,target,[actor],attacks),false)
    actor.advantage=true
    assert.equal(test(),true)
    actor.advantage=false
    state.options.useAdvantage=false
    assert.equal(test(),true)
})
