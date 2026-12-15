import assert from "node:assert/strict"
import {check,item,encounter} from "./magic-weapon-fixture.mjs"
import {main} from "./reaction-fixture.mjs"
import {suppress} from "./mobility-fixture.mjs"
import {attach} from "../../scripts/srd/core.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"

async function mace(key="disruption",kind="fiend",patch={}) {
    const doc=await item("mace-of-"+key,patch)
    main(doc)
    const c=encounter([doc])
    c.target.creatureType=kind
    c.roller.d20=()=>14
    return c
}

check("neither mace can target the wrong type with a free attack, save or bonus damage",async()=>{
    for (const key of ["smiting","disruption"]) {
        const c=await mace(key,"humanoid")
        const actions=c.actor.actions.filter(a=>a.sourceId===c.a.sourceId && a.executable && !a.disabled)
        assert.deepEqual(actions.map(a=>a.type),["attack"])
        assert.ok(c.sim.chooseAction(c.state,c.actor)===c.a)
        assert.equal(c.hit(1),0)
        assert.equal(c.hit(12),key==="smiting"?6:5)
        assert.equal(c.target.conditions.length,0)
    }
})

check("Smiting uses its alternate attack bonus and damage only on a construct and never persists it on the action",async()=>{
    const c=await mace("smiting","construct")
    const t=c.target
    t.AC=18
    assert.equal(c.hit(10),8)
    assert.equal(c.hit(9),0)
    t.creatureType="undead"
    assert.equal(c.hit(10),0)
    assert.equal(c.hit(12),6)
    assert.equal(c.a.attackBonus,6)
    assert.equal(c.hit(20),15)
    t.creatureType="construct"
    assert.equal(c.hit(20),23)
    assert.equal(c.actor.resourcesUsed,0)
})

check("Smiting destroys a construct only on a natural twenty at <=25 HP after all damage",async()=>{
    for (const [d20,hp,dead] of [[19,33,false],[20,49,false],[20,48,true]]) {
        const c=await mace("smiting","construct")
        c.target.currentHP=hp
        c.hit(d20)
        assert.equal(c.target.dead,dead)
        assert.equal(c.actor.kills,Number(dead))
    }
    const c=await mace("smiting","construct")
    c.target.currentHP=48
    c.target.resistances=["bludgeoning"]
    c.hit(20)
    assert.ok(!c.target.dead && c.target.currentHP>25)
})

check("Disruption uses one packet of radiant dice, proper crits and the actual post-hit threshold",async()=>{
    for (const kind of ["fiend","undead"]) {
        const c=await mace("disruption",kind)
        let saves=0
        c.roller.d20=()=>{saves++;return 14}
        assert.equal(c.hit(20),20)
        c.target.currentHP=37
        assert.equal(c.hit(12),11)
        assert.equal(saves,0)
        c.target.currentHP=36
        c.hit(12)
        assert.equal(saves,1)
        assert.ok(c.target.dead)
        assert.equal(c.actor.kills,1)
    }
    const c=await mace("disruption","fiend",{attuned:false})
    c.target.currentHP=24
    assert.equal(c.hit(14),5)
    assert.ok(!c.target.dead)
})

check("the bearer frightens a successful target through the end of the bearer's next turn",async()=>{
    const c=await mace()
    const t=c.target
    t.currentHP=36
    c.roller.d20=()=>15
    c.hit(13)
    const afraid=()=>t.conditions.some(e=>e.id==="frightened" && e.sourceCombatantId===c.actor.id)
    assert.ok(afraid())
    c.event(c,"end")
    c.event({...c,actor:t},"start")
    c.event({...c,actor:t},"end")
    c.event(c,"start")
    assert.ok(afraid())
    c.event(c,"end")
    assert.ok(!afraid())
    const immune=await mace()
    immune.target.currentHP=36
    immune.target.conditionImmunities=["frightened"]
    immune.roller.d20=()=>17
    immune.hit(13)
    assert.ok(!immune.target.dead && !immune.target.conditions.some(e=>e.id==="frightened"))
})

check("a ward prevents destruction, radiant resistance changes the threshold and unrelated custom abilities survive",async()=>{
    const c=await mace()
    c.target.currentHP=36
    attach({...c,actor:c.target,action:{srd:{key:"death-ward"}}},c.target)
    c.hit(14)
    assert.equal(c.target.currentHP,25)
    assert.equal(c.actor.kills,0)
    const other=await mace()
    other.target.currentHP=36
    other.target.resistances=["radiant"]
    assert.equal(other.hit(14),8)
    const doc=await item("mace-of-smiting")
    const extra=doc.system.activities.AItO0vg7UJqWWDdP
    doc.system.activities.custom={...structuredClone(extra),_id:"custom",name:"Extra"}
    extra.damage.parts[0].number=1
    const edited=encounter([doc])
    assert.equal(edited.actor.actions.filter(a=>a.type==="damage").length,1)
    edited.target.creatureType="construct"
    assert.equal(edited.hit(20),17)
})

check("magic suppression disables both mace triggers and the construct adjustment without disabling a normal hit",async()=>{
    for (const [key,kind] of [["smiting","construct"],["disruption","fiend"]]) {
        const c=await mace(key,kind)
        c.start()
        suppress(c)
        assert.equal(c.hit(20),8)
        assert.ok(!c.target.dead)
    }
})

check("Disruption illuminates the existing scene while held and respects darkness, distance, drops and walls",async()=>{
    const c=await mace()
    const {actor}=c
    function scene(walls=[]) {
        const world=createSceneRuntime(captureScene({id:"dark",width:1600,height:600,grid:{type:1,size:100,distance:5,units:"ft"},
            walls,environment:{globalLight:{enabled:false}}}))
        world.setTokens([actor])
        return x=>world.illumination({position:{x,y:2}})
    }
    const light=scene()
    assert.equal(light(6),"bright")
    assert.equal(light(7),"dim")
    assert.equal(light(10),"dim")
    assert.equal(light(11),"dark")
    assert.equal(scene([{c:[400,0,400,600],light:20,move:20,sight:20}])(5),"dark")
    actor.srdDropped=new Set([c.a.sourceId])
    assert.equal(light(3),"dark")
    actor.srdDropped.clear()
    actor.position.x=9
    assert.equal(light(11),"bright")
})

check("inactive magic cannot contribute passive light or the +1 bonus, duplicate attacks or a supernatural effect",async()=>{
    const c=await mace("smiting","construct",{magicAvailable:false})
    assert.equal(c.hit(20),8)
    assert.equal(c.a.attackBonus,5)
    assert.equal(c.actor.actions.filter(a=>a.type==="attack").length,1)
    const other=await mace("disruption","undead",{attuned:false})
    assert.ok(!other.actor.srd?.maceLights)
})

check("an actual antimagic field hides a carried light in the scene and its removal restores it",async()=>{
    const {detach}=await import("../../scripts/srd/core.mjs")
    const c=await mace()
    const world=createSceneRuntime(captureScene({id:"dark",width:1600,height:600,grid:{type:1,size:100,distance:5,units:"ft"},
        walls:[],environment:{globalLight:{enabled:false}}}))
    c.state.world=world
    world.setTokens([c.actor,c.target])
    assert.equal(world.illumination(c.actor),"bright")
    const field=suppress(c)
    assert.equal(world.illumination(c.actor),"dark")
    detach(c,field)
    assert.equal(world.illumination(c.actor),"bright")
})

check("Wild Shape sets aside the glowing mace and restores the original light when it ends",async()=>{
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const {detach}=await import("../../scripts/srd/core.mjs")
    const c=await mace()
    const a=c.actor
    a.srd.classes.druid=8
    const world=createSceneRuntime(captureScene({id:"wild",width:1400,height:700,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:false}}}))
    world.setTokens([a])
    assert.equal(world.illumination(a),"bright")
    const form={...c,key:"wild-shape",action:{id:"shape",name:"Shape",spellLevel:0,tags:[],srd:{key:"wild-shape"}},rule:{rounds:10}}
    assert.ok(transform(form,a))
    assert.equal(world.illumination(a),"dark")
    detach(form,a.srdForm)
    assert.equal(world.illumination(a),"bright")
})

check("on an opportunity a construct sees +8 not +6 and the bearer projects exactly one upgrade",async()=>{
    const c=await mace("smiting","construct")
    const {sim,actor,target,state}=c
    target.currentHP=1
    target.AC=18
    state.options.opportunityRiskTolerance=0
    state.options.opportunityDisengageDropChance=.5
    assert.equal(sim.shouldDisengage(state,target,[actor]),true)
    target.creatureType="humanoid"
    assert.equal(sim.shouldDisengage(state,target,[actor]),false)
    const backup=encounter([await item("longsword-of-wounding")]).a
    actor.actions.unshift(backup)
    target.creatureType="construct"
    const pair=sim.reactionAttack(state,actor,target)
    assert.ok(pair.action===c.a)
    assert.equal(pair.attack.attackBonus,6)
    target.currentHP=80
    c.roller.d20Result=()=>({value:10,rolls:[10],mode:"normal"})
    sim.resolveAttackDamage(state,actor,target,pair.action,c.roller,c.roundStats,{...pair.attack,opportunity:true})
    assert.equal(target.currentHP,72)
})
