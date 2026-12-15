import assert from "node:assert/strict"
import {check,item,owner} from "./device-fixture.mjs"
import {pos,wall,free,find,next,end,setup,field} from "./vision-fixture.mjs"
import {canSee,attach,detach,effect,has} from "../../scripts/srd/core.mjs"
import {srdActionScore} from "../../scripts/srd/effects.mjs"
import {dropObject,recoverObject} from "../../scripts/srd/objects.mjs"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {dice} from "./monster-powers-fixture.mjs"
import {exerciseItems} from "../../tools/combat-item-checks.mjs"

const key="lantern-of-revealing",hood="hood-lantern"
const lantern=opts=>setup(key,{light:false,...opts})
const control=(c,id=key)=>c.actor.actions.find(a=>a.srd?.key===hood && a.sourceId===id)
const shine=(c,x,y=2)=>c.state.world.illumination(pos(x,y))
const redress=(c,id)=>c.use(.2,control(c,id))
const reveal=(c,t=c.target)=>canSee(c,c.actor,t)
const move=(c,t,x,y=2)=>{
    t.position=pos(x,y)
    c.sim.moved(c.state,t,c.roller,c.roundStats,5)
}

check("the lamp uses the genuine filled 2014 item, a hand and one action without attunement",()=>{
    const doc=item(key)
    Object.assign(doc.system,{equipped:false,attuned:false})
    const before=JSON.stringify(doc)
    for(const change of [
        i=>i._stats.compendiumSource="Compendium.other.items.Item."+i._id,
        i=>i.system.source.rules="2024",
        i=>i.system.quantity=0,
        i=>i.system.magicAvailable=false,
        i=>i.system.identified=false,
        (i,a)=>a.disabled=true,
        (i,a)=>a._id="wrongActivity",
        (i,a)=>a.activation.type="bonus",
        (i,a)=>a.consumption.targets=[{type:"spellSlots",value:"1"}],
        (i,a)=>a.duration.value=0
    ]){
        const bad=structuredClone(doc)
        change(bad,Object.values(bad.system.activities)[0])
        assert.ok(!find(owner([bad]),key) && !find(owner([bad]),hood),String(change))
    }
    const c=lantern({items:[doc]})
    const {actor,action,state}=c
    assert.ok(action.tags.includes("magicItem") && !action.tags.includes("spell"))
    actor.srd.handsFull=true
    assert.ok(!c.use())
    actor.srd.handsFull=false
    assert.ok(!redress(c))
    actor.actionSlotsRemaining=0
    assert.ok(!c.use())
    actor.actionSlotsRemaining=1
    assert.equal(actor.resourcesUsed,0)
    actor.concentration={id:"kept"}
    assert.ok(c.use())
    assert.equal(actor.srd.handsUsed,1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.srdItemCosts["uses:"+key],1)
    assert.equal(actor.pools["uses:"+key],0)
    assert.ok(!actor.bonusSpent && !redress(c))
    assert.equal(effect(actor,key).remaining,3600)
    assert.equal(actor.concentration?.id,"kept")
    assert.equal(state.srdZones.length,1)
    assert.equal(JSON.stringify(doc),before)
})

for(const light of [true,false])check("only the lamp's own bright area exposes invisible subjects under global light "+light,()=>{
    const c=lantern({light,objects:[free(6,3)]})
    const {state,target,actor}=c
    const scene=structuredClone(state.scene)
    target.conditions.push({id:"invisible"})
    const o=state.srdObjects[0]
    o.invisible=true
    assert.ok(!reveal(c) && !reveal(c,o))
    assert.ok(c.use())
    assert.ok(reveal(c) && reveal(c,o) && has(target,"invisible"))
    target.hidden=true
    assert.ok(!reveal(c))
    target.hidden=false
    for(const [x,mode] of [[7,"bright"],[8,"dim"],[13,"dim"],[14,"dark"]]){
        target.position=pos(x)
        assert.equal(shine(c,x),light?"bright":mode)
        assert.equal(reveal(c),x===7)
    }
    target.position=pos(7)
    target.position.elevation=20
    assert.ok(!reveal(c))
    target.position=pos(7)
    next(c)
    assert.ok(!c.use())
    assert.ok(redress(c))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(shine(c,2),light?"bright":"dim")
    assert.equal(shine(c,3),light?"bright":"dark")
    assert.ok(!reveal(c))
    next(c)
    assert.ok(redress(c))
    assert.ok(reveal(c))
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.srd.handsUsed,1)
    assert.deepEqual(state.scene,scene)
})

check("a light-blocking transparent gate, sight-blocking wall, reopened passage and fog act independently",()=>{
    for(const restrictions of [{sight:0,light:20},{sight:20,light:0}]){
        const c=lantern({walls:[{...wall,...restrictions}]})
        const {actor,state,target}=c
        target.invisible=true
        assert.ok(c.use())
        assert.ok(!reveal(c))
        assert.equal(shine(c,7),restrictions.light?"dark":"bright")
        assert.ok(state.world.door("gate",true,actor,state.combatants,50))
        assert.ok(reveal(c))
        const fog=attach({...c,actor:target},target,{key:"fog-cloud",zone:{kind:"fog",radius:10,position:pos(4)}})
        assert.ok(!reveal(c))
        detach(c,fog)
        assert.ok(reveal(c))
        assert.ok(state.world.door("gate",false,actor,state.combatants,50))
        assert.ok(!reveal(c))
    }
})

check("an exposed subject loses invisibility-based defense without granting advantage",()=>{
    const c=lantern({light:true})
    c.target.invisible=true
    assert.ok(c.use())
    const r=dice(.5),roll=r.d20Result.bind(r)
    let out
    r.d20Result=mode=>{out=mode;return roll(mode)}
    c.sim.resolveAttackDamage(c.state,c.actor,c.target,attack(60),r,c.roundStats)
    assert.ok(out && !out.advantage && !out.disadvantage)
    assert.ok(c.target.invisible)
})

check("an independent ally can see a dust-covered target while the lamp follows movement and pickup",()=>{
    const other=fighter("other","party",[],{position:pos(8,3)})
    const c=lantern({extra:[other]})
    const {actor,target,state}=c
    target.invisible=true
    assert.ok(c.use())
    const lamp=actor.srd.heldObjects.find(t=>t.sourceId===key)
    assert.ok(lamp && canSee(c,other,target))
    move(c,actor,15)
    assert.ok(!canSee(c,other,target))
    move(c,actor,10)
    assert.ok(canSee(c,other,target))
    const ground=dropObject(c,actor,lamp)
    move(c,actor,20)
    assert.ok(canSee(c,other,target))
    assert.equal(actor.srd.handsUsed,0)
    assert.equal(effect(actor,key).anchor,ground)
    move(c,actor,10)
    recoverObject(c)
    assert.equal(state.srdObjects.length,0)
    assert.equal(actor.srd.handsUsed,1)
    move(c,actor,20)
    assert.ok(!canSee(c,other,target))
})

check("magic darkness and antimagic never consume a second charge or delete oil light",()=>{
    const c=lantern()
    const {actor,target,state}=c
    target.invisible=true
    assert.ok(c.use())
    const dark=attach({...c,actor:target,action:{id:"night",srd:{key:"darkness"},spellLevel:2}},target,
        {zone:{kind:"darkness",position:pos(6),radius:10}})
    assert.equal(shine(c,7),"magicalDarkness")
    assert.ok(!reveal(c) && effect(actor,key))
    detach(c,dark)
    assert.ok(reveal(c))
    const mage=field(c,8)
    assert.ok(!reveal(c))
    assert.equal(shine(c,7),"bright")
    move(c,mage,2)
    assert.ok(!reveal(c))
    assert.equal(shine(c,7),"bright")
    c.sim.endConcentration(state,mage,{reason:"test"})
    assert.ok(reveal(c))
    assert.equal(actor.resourcesUsed,1)
})

check("adjusted duration and hood survive another instance and end independently",()=>{
    const one=item(key),two=item(key)
    two.id="other"
    Object.assign(Object.values(one.system.activities)[0].duration,{value:"2",units:"round"})
    const c=lantern({items:[one,two]})
    assert.ok(c.use())
    next(c)
    assert.ok(c.use(.1,c.actor.actions.find(a=>a.sourceId==="other" && a.srd?.key===key)))
    assert.equal(c.actor.srd.handsUsed,2)
    next(c)
    assert.ok(redress(c,"other"))
    assert.equal(shine(c,7),"bright")
    end(c,2)
    assert.equal(shine(c,7),"dark")
    assert.equal(c.actor.srd.handsUsed,1)
    assert.equal(c.state.srdZones.length,1)
    assert.ok(!redress(c))
    assert.ok(redress(c,"other"))
    assert.equal(shine(c,7),"bright")
    assert.deepEqual({...c.actor.srdItemCosts},{["uses:"+key]:1,"uses:other":1})
})

check("a known target lost to invisibility justifies lighting a lantern, unseen strangers and distant darkness do not",()=>{
    const c=lantern({light:true})
    const {actor,state,target,sim}=c
    assert.equal(c.score(),0)
    target.invisible=true
    assert.equal(c.score(),0)
    actor.memory.set(target.id,{position:pos(7)})
    assert.ok(c.score()>0)
    assert.ok(sim.playTurn(state,actor,dice(.2),c.roundStats))
    assert.equal(actor.resourcesUsed,1)
    assert.ok(reveal(c))
    next(c)
    assert.equal(srdActionScore({...c,action:control(c)}),0)
    assert.ok(redress(c))
    next(c)
    actor.memory.set(target.id,{position:pos(7)})
    assert.ok(srdActionScore({...c,action:control(c)})>0)
    assert.ok(sim.playTurn(state,actor,dice(.2),c.roundStats))
    assert.ok(reveal(c))
    assert.equal(actor.resourcesUsed,1)
})

check("the audit verifies burn time, light, hood and charges against a real lantern",()=>{
    const doc=item(key)
    const [r]=exerciseItems([doc])
    assert.ok(r?.triggered && r.sourceIntact && r.costVerified && r.restrictionsVerified,JSON.stringify(r))
    Object.values(doc.system.activities)[0].disabled=true
    assert.ok(!exerciseItems([doc])[0].triggered)
})

check("an empty item, a warded owner and a stale hood action cannot bypass the original price",()=>{
    const doc=item(key)
    doc.system.uses.spent=1
    const c=lantern({items:[doc]})
    assert.ok(!c.use() && !redress(c) && !c.actor.resourcesUsed)
    const b=lantern()
    const mage=field(b,2)
    assert.ok(!b.use() && !b.actor.resourcesUsed)
    b.sim.endConcentration(b.state,mage,{reason:"test"})
    assert.ok(b.use())
    const hoodAction=control(b)
    next(b)
    const held=b.actor.srd.heldObjects.find(o=>o.sourceId===key)
    dropObject(b,b.actor,held)
    assert.ok(!b.use(.2,hoodAction))
    assert.equal(shine(b,5),"bright")
})

check("a merging form covers its own lantern and handles burnout during the transformation",()=>{
    for (const burn of [false,true]){
        const c=lantern({items:[item(key),item("polymorph","spells")]})
        const {actor}=c
        actor.spellSlots={4:{value:1,max:1}}
        assert.ok(c.use())
        const lampEntry=effect(actor,key)
        next(c)
        assert.ok(c.use(.2,find(actor,"polymorph")))
        assert.ok(actor.srdForm && lampEntry.zone.covered)
        assert.equal(shine(c,4),"dark")
        if (burn) detach(c,lampEntry)
        detach(c,actor.srdForm)
        assert.equal(shine(c,4),burn?"dark":"bright")
        assert.equal(actor.srd.handsUsed,burn?0:1)
        assert.equal(!!actor.srdLamps,!burn)
    }
})

check("expiration cleans up a dropped lantern and does not force its dead carrier to act",()=>{
    const doc=item(key)
    Object.assign(Object.values(doc.system.activities)[0].duration,{value:"2",units:"round"})
    const c=lantern({items:[doc]})
    const {sim,state,target,actor,roundStats,roller}=c
    assert.ok(c.use())
    const o=dropObject(c,actor,actor.srd.heldObjects.find(h=>h.sourceId===key))
    sim.applyDamage(state,target,actor,{name:"hit",type:"damage",damageType:"force",tags:[]},1000,roundStats,{roller})
    assert.ok(actor.dead && o.srdEffects?.length && effect(actor,key))
    for(let i=0;i<2;i++){
        ++state.round
        sim.runTurn(state,actor,roller,roundStats)
    }
    assert.ok(!o.srdEffects?.length && !actor.srdLamps && !effect(actor,key))
    assert.equal(shine(c,4),"dark")
    assert.equal(actor.resourcesUsed,1)
})

check("lamp previews only use remembered coordinates and never change the real visibility",()=>{
    for (const x of [6,24]){
        const c=lantern({light:true,x})
        const {actor,target,state}=c
        actor.memory.set(target.id,{id:target.id,position:pos(6)})
        target.invisible=true
        assert.equal(c.score(),28)
        assert.ok(!state.srdZones?.length && !reveal(c))
        assert.ok(c.sim.playTurn(state,actor,dice(.2),c.roundStats))
        assert.equal(reveal(c),x===6)
        assert.equal(actor.resourcesUsed,1)
    }
})

check("the AI can expose a known invisible foe to allies and stop lighting up an exposed ally",()=>{
    const ally=fighter("ally","party",[],{position:pos(2,3),engaged:true})
    const c=lantern({extra:[ally],light:true})
    c.actor.senses.truesight=60
    c.target.invisible=true
    assert.ok(!canSee(c,ally,c.target))
    assert.ok(c.score()>0)
    assert.ok(c.use() && canSee(c,ally,c.target))
    next(c)
    assert.equal(srdActionScore({...c,action:control(c)}),0)
    const scout=fighter("scout","party",[],{position:pos(4,3),engaged:true})
    scout.senses={darkvision:60}
    const b=lantern({extra:[scout]})
    b.actor.senses.darkvision=60
    b.target.senses={}
    assert.ok(b.use())
    next(b)
    assert.ok(srdActionScore({...b,action:control(b)})>0)
    assert.ok(redress(b))
    assert.ok(!canSee(b,b.target,scout) && canSee(b,b.target,b.actor))
    next(b)
    assert.equal(srdActionScore({...b,action:control(b)}),0)
})

check("the dim fringe of a higher priority positive spell cannot dim a lantern's bright light",()=>{
    for(const first of [false,true]){
        const c=lantern({x:6})
        const {target,actor}=c
        target.invisible=true
        const cast=()=>attach({...c,actor:target,action:{id:"other",srd:{key:"light"},spellLevel:0}},target,
            {zone:{kind:"light",position:pos(11),radius:20,dimRadius:40}})
        if(first)cast()
        assert.ok(c.use())
        if(!first)cast()
        assert.equal(shine(c,6),"bright")
        assert.ok(reveal(c))
        next(c)
        assert.ok(redress(c))
        assert.equal(shine(c,6),"dim")
        assert.ok(!reveal(c) && effect(actor,key))
    }
})
