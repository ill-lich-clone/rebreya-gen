import assert from "node:assert/strict"
import {check,item,owner} from "./device-fixture.mjs"
import {srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {attach,canSee,detach,effect,has} from "../../scripts/srd/core.mjs"
import {fighter} from "./duel.mjs"
import {dropObject,freeHand,recoverObject} from "../../scripts/srd/objects.mjs"
import {dice} from "./monster-powers-fixture.mjs"
import {attack} from "./vertical-scene.mjs"
import {attachWorld} from "../../scripts/combat/scene-combat.mjs"
import {exerciseItems} from "../../tools/combat-item-checks.mjs"
import {pos,wall,free,find,next,end,setup,field} from "./vision-fixture.mjs"

const gem="gem-of-seeing",dust="dust-of-disappearance"

for(const key of [dust,gem]){
    check(key+" is a carried 2014 item action, with a free hand and an intact source",()=>{
        const doc=item(key)
        doc.name="Без подсказок"
        Object.assign(doc.system,{equipped:false,attuned:key===gem})
        const before=JSON.stringify(doc)
        const c=setup(key,{items:[doc]})
        assert.equal(c.action.actionSlot,"action")
        assert.ok(c.action.tags.includes("magicItem") && !c.action.tags.includes("spell") && !c.action.consumesSpellSlot)
        for(const mutate of [
            i=>i._stats.compendiumSource="Compendium.other.items.Item."+i._id,
            i=>i.system.source.rules="2024",
            i=>i.system.quantity=0,
            i=>i.system.identified=false,
            i=>i.system.magicAvailable=false,
            (i,a)=>a.disabled=true,
            (i,a)=>a._id="notTheRightActivity",
            (i,a)=>a.activation.type="bonus",
            (i,a)=>a.consumption.targets=[{type:"spellSlots",value:"1"}],
            ...(key===gem?[i=>i.system.attuned=false]:[])
        ]) {
            const bad=structuredClone(doc)
            mutate(bad,Object.values(bad.system.activities)[0])
            assert.ok(!find(owner([bad]),key),String(mutate))
        }
        const {actor}=c
        actor.srd.handsFull=true
        assert.ok(!c.use())
        actor.srd.handsFull=false
        actor.actionSlotsRemaining=0
        assert.ok(!c.use())
        actor.actionSlotsRemaining=1
        assert.equal(actor.resourcesUsed,0)
        actor.concentration={id:"prior"}
        assert.ok(c.use())
        assert.equal(actor.concentration.id,"prior")
        assert.equal(actor.resourcesUsed,1)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(JSON.stringify(doc),before)
    })

    check(key+" cannot activate in antimagic",()=>{
        const c=setup(key)
        const mage=field(c,2)
        assert.ok(!c.use())
        assert.equal(c.actor.resourcesUsed,0)
        c.sim.endConcentration(c.state,mage,{reason:"test"})
        assert.ok(c.use())
    })
}

check("one packet affects friends, enemies and objects at ten feet with a single duration roll",()=>{
    const ally=fighter("ally","party",[],{position:pos(1,4)}),far=fighter("far","enemy",[],{position:pos(4)})
    const objects=[free(2,3),free(5,5)]
    const c=setup(dust,{x:3,extra:[ally,far],objects})
    const {actor,state,target}=c
    const r=dice(.01),roll=r.roll.bind(r)
    let calls=0
    r.roll=formula=>{if(formula==="2d4")++calls;return roll(formula)}
    assert.ok(c.use(r))
    assert.equal(calls,1)
    assert.ok(!effect(far,dust))
    assert.equal(state.world.canSee(far,state.srdObjects[0]),false)
    assert.ok(state.world.canSee(far,state.srdObjects[1]))
    for(const t of [actor,ally,target,state.srdObjects[0]]){
        assert.equal(effect(t,dust)?.remaining,20)
        assert.ok(!canSee(c,far,t))
    }
    assert.ok(!objects[0].srdEffects)
    far.position=pos(2,2)
    c.sim.moved(state,far,r,c.roundStats,5)
    assert.ok(!effect(far,dust))
    const dropped=dropObject(c,ally,{sourceId:"coin",name:"coin"})
    assert.ok(state.world.canSee(far,dropped))
    next(c)
    assert.ok(!c.use())
    assert.equal(actor.srdItemCosts["quantity:"+dust],1)
    end(c,19)
    assert.ok(effect(ally,dust))
    end(c,1)
    assert.ok(!effect(ally,dust) && state.world.canSee(far,state.srdObjects[0]))
})

check("throwing dust is not a targeted spell and cannot cross a solid barrier",()=>{
    const c=setup(dust,{x:3,objects:[free(3,4)],walls:[wall]})
    c.actor.srdSilenced=true
    assert.ok(c.use())
    assert.ok(has(c.actor,"invisible"))
    assert.ok(!has(c.target,"invisible") && !effect(c.state.srdObjects[0],dust))
})

check("a miss breaks only the attacker's dust, while casting breaks only the caster's dust",()=>{
    const mage=fighter("ally","party",["fire-bolt"],{position:pos(2)})
    const c=setup(dust,{extra:[mage]})
    const {actor,target,sim,state}=c
    assert.ok(c.use())
    const r=dice(0),roll=r.d20Result.bind(r)
    let advantage
    r.d20Result=mode=>{advantage=mode?.advantage;return roll(mode)}
    assert.ok(!sim.resolveAttackDamage(state,actor,target,attack(60),r,c.roundStats))
    assert.ok(advantage)
    assert.ok(!effect(actor,dust) && effect(mage,dust))
    const spell=find(mage,"fire-bolt")
    assert.ok(sim.resolveTurnAction(state,mage,spell,dice(.2),c.roundStats))
    assert.ok(!effect(mage,dust))
})

check("two packets keep a longer existing duration and one ledger per stack",()=>{
    const doc=item(dust)
    doc.system.quantity=3
    doc.system.uses.spent=1
    const c=setup(dust,{items:[doc]})
    assert.ok(c.use(.99))
    next(c)
    const ally=fighter("ally","party",[],{position:pos(2)})
    c.state.combatants.push(ally)
    c.state.world.setTokens(c.state.combatants)
    assert.ok(c.use(.01))
    assert.equal(effect(c.actor,dust).remaining,80)
    assert.equal(effect(ally,dust).remaining,20)
    assert.equal(c.actor.conditions.filter(v=>v.id==="invisible").length,1)
    next(c)
    assert.ok(!c.use())
    assert.equal(c.actor.srdItemCosts["quantity:"+dust],2)
})

check("a spreader's death does not freeze dust on another creature",()=>{
    const mate=fighter("mate","party",[],{position:pos(2)})
    const c=setup(dust,{extra:[mate]})
    const {sim,state,target,actor,roundStats,roller}=c
    assert.ok(c.use(.01))
    sim.applyDamage(state,target,actor,{name:"hit",type:"damage",damageType:"force",tags:[]},1000,roundStats,{roller})
    assert.ok(actor.dead && effect(mate,dust))
    for(let n=0;n<20;n++){
        state.round++
        sim.runTurn(state,actor,roller,roundStats)
    }
    assert.ok(!has(mate,"invisible"))
})

check("a gem uses a charge, requires speech and temporarily takes a hand",()=>{
    const c=setup(gem,{x:25,light:false})
    const {actor,target,state}=c
    actor.senses.truesight=15
    target.invisible=true
    actor.srdSilenced=true
    assert.ok(!c.use())
    actor.srdSilenced=false
    assert.ok(!canSee(c,actor,target))
    assert.ok(c.use())
    assert.equal(actor.srd.handsUsed,1)
    assert.equal(actor.senses.truesight,120)
    assert.ok(canSee(c,actor,target))
    target.position=pos(26)
    assert.ok(!state.world.canSee(actor,target))
    next(c)
    assert.ok(!c.use())
    end(c,99)
    assert.equal(actor.senses.truesight,120)
    end(c,1)
    assert.equal(actor.senses.truesight,15)
    assert.equal(actor.srd.handsUsed,0)
    assert.equal(actor.pools["uses:"+gem],2)
    assert.equal(actor.srdItemCosts["uses:"+gem],1)
})

check("a wall prevents looking through the gem, and its loss removes the benefit",()=>{
    const c=setup(gem,{walls:[wall]})
    c.target.invisible=true
    assert.ok(c.use())
    assert.ok(!canSee(c,c.actor,c.target))
    assert.ok(c.state.world.door("gate",true,c.actor,c.state.combatants,50))
    assert.ok(canSee(c,c.actor,c.target))
    dropObject(c,c.actor,{sourceId:gem,name:"gem"})
    assert.ok(!canSee(c,c.actor,c.target) && freeHand(c.actor))
    assert.ok(!effect(c.actor,gem))
})

check("audit rows verify both devices, including the effect, not only import",()=>{
    const originals=[dust,gem].map(k=>item(k))
    const rows=exerciseItems(originals)
    assert.equal(rows.length,2)
    for(const r of rows)assert.ok(r.triggered && r.sourceIntact && r.costVerified && r.restrictionsVerified,JSON.stringify(r))
    for(const i of originals)Object.values(i.system.activities)[0].disabled=true
    assert.ok(exerciseItems(originals).every(r=>!r.triggered))
})

check("the gem and true seeing restore natural truesight in either activation and expiry order",()=>{
    const key="true-seeing"
    for(const gemFirst of [true,false])for(const endGem of [true,false]){
        const c=setup(gem,{items:[item(gem),item(key,"spells")]})
        const {actor}=c
        actor.senses.truesight=25
        actor.spellSlots={6:{value:1,max:1}}
        actor.pools["materials:true-seeing"]=1
        const spell=find(actor,key)
        assert.ok(spell)
        assert.ok(c.use(.2,gemFirst?c.action:spell))
        next(c)
        assert.ok(c.use(.2,gemFirst?spell:c.action))
        assert.ok(effect(actor,key) && effect(actor,gem))
        detach(c,effect(actor,endGem?gem:key))
        assert.equal(actor.senses.truesight,120)
        detach(c,effect(actor,endGem?key:gem))
        assert.equal(actor.senses.truesight,25)
        assert.equal(actor.srd.handsUsed,0)
    }
})

check("antimagic temporarily suppresses the stone and the dust on a creature and an object",()=>{
    for(const key of [gem,dust]){
        const c=setup(key,{objects:[free(2,3)]})
        const {actor,state,target}=c
        target.invisible=key===gem
        const obj=state.srdObjects[0]
        const active=expected=>{
            if(key===gem)assert.equal(canSee(c,actor,target),expected)
            else {
                assert.equal(canSee(c,target,actor),!expected)
                assert.equal(canSee(c,target,obj),!expected)
            }
        }
        assert.ok(c.use())
        active(true)
        const stored=effect(actor,key)
        assert.ok(stored?.magical)
        const mage=field(c,2)
        active(false)
        assert.ok(actor.srdEffects.includes(stored) && !stored.removed)
        assert.ok(!effect(actor,key))
        mage.position=pos(12)
        c.sim.moved(state,mage,c.roller,c.roundStats,10)
        active(true)
        assert.equal(effect(actor,key),stored)
        assert.equal(actor.resourcesUsed,1)
    }
})

check("stone use depends on a known gap in vision, never on a hidden token or a solid wall",()=>{
    for(const reason of ["memory","hidden","day","wall","blind","unaware","fog"]){
        const c=setup(gem,{walls:reason==="wall"?[wall]:[]})
        const {actor,target,sim,state}=c
        if(reason!=="day")target.invisible=true
        if(reason==="hidden")target.hidden=true
        if(reason==="blind")actor.conditions.push({id:"blinded"})
        if(reason==="fog")attach({...c,actor:target},target,{zone:{kind:"fog",position:pos(4),radius:10},remaining:3})
        if(reason!=="unaware")actor.memory.set(target.id,{position:{...target.position}})
        assert.equal(c.score()>0,reason==="memory",reason)
        if(reason==="memory"){
            assert.ok(sim.playTurn(state,actor,dice(.2),c.roundStats))
            assert.ok(actor.srdViewing && canSee(c,actor,target))
            next(c)
            assert.equal(c.score(),0)
        }
    }
})

check("a dust decision values nearby allies, accounts for collateral and never uses an unseen adversary as evidence",()=>{
    const alone=setup(dust)
    const group=setup(dust,{extra:[fighter("mate","party",[],{position:pos(2)})]})
    assert.ok(group.score()>alone.score() && alone.score()>0)
    const withEnemy=setup(dust,{x:3})
    assert.equal(withEnemy.score(),0)
    const distant=setup(dust,{x:15})
    distant.target.hidden=true
    assert.equal(distant.score(),0)
    assert.ok(group.sim.playTurn(group.state,group.actor,dice(.2),group.roundStats))
    assert.ok(effect(group.actor,dust))
    const special=setup(dust)
    special.target.senses.truesight=120
    assert.equal(special.score(),0)
})

check("when the dust breaks, stronger unrelated concealment remains",()=>{
    const c=setup(dust)
    const {actor,target,sim,state}=c
    actor.activeEffects.push({kind:"greater-invisibility"})
    assert.ok(c.use())
    sim.resolveAttackDamage(state,actor,target,attack(60),dice(.01),c.roundStats)
    assert.ok(!effect(actor,dust))
    assert.ok(!canSee(c,target,actor))
    actor.activeEffects=[]
    assert.ok(canSee(c,target,actor))
})

check("faerie fire reveals creatures under the dust without removing the layer",()=>{
    const c=setup(dust,{extra:[fighter("mate","party",[],{position:pos(2)})]})
    assert.ok(c.use())
    const mage=fighter("mage","enemy",["faerie-fire"],{position:pos(4),engaged:true})
    const {actor,state}=c
    const newcomer=fighter("new","party",[],{position:pos(1,3),engaged:true})
    state.combatants.push(mage,newcomer)
    state.world.setTokens(state.combatants)
    attachWorld(state,newcomer)
    attachWorld(state,mage)
    for(const t of state.combatants.filter(t=>t.team==="party"))mage.memory.set(t.id,{id:t.id,position:{...t.position}})
    assert.ok(resolveSrdAction({...c,actor:mage,action:find(mage,"faerie-fire"),roller:dice(0)}))
    assert.ok(effect(actor,dust))
    assert.ok(canSee(c,mage,actor))
    c.sim.endConcentration(state,mage,{reason:"test"})
    assert.ok(!canSee(c,mage,actor))
})

check("configured charges, duration and radius belong to the declared instance",()=>{
    const second=item(gem)
    second.id="otherGem"
    const a=Object.values(second.system.activities)[0]
    a.duration.value="2"
    a.range.value="45"
    a.consumption.targets[0].value="2"
    const c=setup(gem,{items:[item(gem),second]})
    const action=c.actor.actions.find(v=>v.sourceId===second.id && v.srd?.key===gem)
    assert.ok(c.use(.2,action))
    assert.equal(c.actor.srdItemCosts["uses:"+second.id],2)
    assert.equal(c.actor.senses.truesight,45)
    assert.equal(effect(c.actor,gem).remaining,20)
    assert.ok(!c.actor.srdItemCosts["uses:"+gem])
    end(c,20)
    assert.ok(!c.use(.2,action))
    assert.ok(c.use())
})

check("searching a lost contact cannot reveal its unseen new coordinates",()=>{
    for(const to of [4,28]) {
        const c=setup(gem)
        c.actor.memory.set(c.target.id,{id:c.target.id,position:pos(4)})
        c.target.position=pos(to)
        c.target.invisible=true
        assert.equal(c.score(),21)
        assert.ok(c.sim.playTurn(c.state,c.actor,dice(.2),c.roundStats))
        assert.equal(c.actor.resourcesUsed,1)
        assert.ok(!c.actor.memory.has(c.target.id) || c.state.world.canSee(c.actor,c.target))
        assert.equal(canSee(c,c.actor,c.target),to===4)
    }
})

check("true seeing remains with a transformed caster but the gem stays out of the beast form",()=>{
    for(const dispelled of [true,false]){
        const c=setup(gem,{items:[item(gem),item("polymorph","spells"),item("true-seeing","spells")]})
        const t=c.actor
        t.senses.truesight=15
        t.spellSlots={4:{value:1,max:1},6:{value:1,max:1}}
        t.pools["materials:true-seeing"]=1
        for(const key of ["true-seeing",gem,"polymorph"]){
            assert.ok(c.use(.2,find(t,key)))
            next(c)
        }
        assert.ok(t.srdForm && !t.srdViewing && !effect(t,gem))
        assert.equal(t.senses.truesight,120)
        if(dispelled){
            detach(c,effect(t,"true-seeing"))
            assert.equal(t.senses.truesight,0)
        }
        detach(c,t.srdForm)
        assert.equal(t.senses.truesight,dispelled?15:120)
        assert.ok(!t.srd.handsUsed && !t.srdViewing)
        if(!dispelled)detach(c,effect(t,"true-seeing"))
        assert.equal(t.senses.truesight,15)
    }
})

check("true sight only bypasses mirror image within its actual range",()=>{
    const c=setup(gem)
    const {target,actor}=c
    assert.ok(c.use())
    const image=attach({...c,actor:target},target,{key:"mirror-image",images:3})
    for(const x of [25,26]){
        target.position=pos(x)
        assert.ok(canSee(c,actor,target))
        const hit=srdEvent({...c,actor,roller:dice(.95)},"preventHit",{target,attackTotal:28})
        assert.equal(!!hit,x===26)
    }
    assert.equal(image.images,2)
})

check("a free object keeps its own dust on pickup and on a second drop, without inheriting its owner's effects",()=>{
    for(const expiresWhileHeld of [false,true]){
        const c=setup(dust)
        const {actor,state,target}=c
        actor.senses.truesight=120
        const weapon={name:"first",sourceId:"first"}
        const first=dropObject(c,actor,weapon)
        assert.ok(c.use())
        assert.ok(!canSee(c,target,first))
        recoverObject(c)
        assert.equal(state.srdObjects.length,0)
        detach(c,effect(actor,dust))
        if(expiresWhileHeld)detach(c,effect(first,dust))
        const again=dropObject(c,actor,weapon)
        assert.equal(canSee(c,target,again),expiresWhileHeld)
        assert.ok(canSee(c,target,dropObject(c,actor,{name:"second",sourceId:"second"})))
        if(!expiresWhileHeld) {
            const layer=effect(again,dust)
            assert.equal(layer.remaining,40)
            detach(c,layer)
            assert.ok(canSee(c,target,again))
        }
    }
})

check("prepared remaining uses win over an unadjusted spent count for the open packet",()=>{
    const doc=item(dust)
    Object.assign(doc.system.uses,{value:0,spent:0})
    doc.system.quantity=2
    const c=setup(dust,{items:[doc]})
    assert.ok(c.use())
    next(c)
    assert.ok(!c.use())
    assert.equal(c.actor.resourcesUsed,1)
})
