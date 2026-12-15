import test from "node:test"
import assert from "node:assert/strict"
import {prepare} from "./summon-fixture.mjs"
import {activate} from "./summoning-item-fixture.mjs"
import {check} from "./device-fixture.mjs"
import {fighter} from "./duel.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"
import {frameLabel} from "../../scripts/combat/controls.mjs"
import {attach,detach,srdCanTarget} from "../../scripts/srd/core.mjs"
import {srdAllowed,srdEvent,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {orderFollowers} from "../../scripts/srd/summon-control.mjs"

const animals="conjure-animals", fey="conjure-woodland-beings", anti="antimagic-field"
const pos=(x,y=2,elevation=0)=>({x,y,elevation,levelId:"base"})
const pair={count:2,profile:"wolf"}
function castField(c,key=anti,actor=c.target) {
    const action=actor.actions.find(a=>a.srd?.key===key)
    actor.actionSlotsRemaining=1
    assert.ok(resolveSrdAction({...c,actor,action}))
    return c.state.srdZones.find(e=>e.key===key && e.actor===actor)
}
function silence(c,anchor=c.target) {
    const action=c.target.actions.find(a=>a.srd?.key==="silence")
    return attach({...c,actor:c.target,action},c.target,{zone:{position:{...anchor.position},kind:"silence",radius:20}})
}

test("arriving dryads cannot hear orders, take thunder damage or cast vocal spells in Silence before their turn",()=>{
    for (const map of [true,false]) {
        const c=prepare(fey,{count:2,profile:"dryad",scene:{x:9,enemy:["silence"]}})
        if (!map) c.state.world=null
        const field=silence(c)
        assert.ok(c.cast())
        const members=c.party()
        assert.equal(members.length,2)
        for (const t of members) {
            assert.equal(t.srdSilenced,true)
            assert.equal(t.srdCommand.ordered,false)
            const entangle=t.actions.find(a=>a.srd?.key==="entangle")
            assert.ok(entangle?.srd.vocal && !srdAllowed(t,entangle))
            assert.equal(srdEvent(c,"beforeDamage",{target:t,damage:4,action:{damageType:"thunder"}}),0)
        }
        detach(c,field)
        orderFollowers(c)
        for (const t of members) {
            assert.equal(t.srdSilenced,false)
            assert.ok(t.srdCommand.ordered)
            assert.ok(srdAllowed(t,t.actions.find(a=>a.srd?.key==="entangle")))
        }
    }
})

test("a mental order still reaches an animated object inside Silence",()=>{
    const tiles=[{id:"pot",x:800,y:300,width:100,height:100,flags:{"rebreya-gen":{object:{weight:3,size:"tiny"}}}}]
    const c=prepare("animate-objects",{scene:{x:9,enemy:["silence"],tiles}})
    silence(c)
    assert.ok(c.cast())
    assert.equal(c.party().length,1)
    assert.equal(c.party()[0].srdSilenced,true)
    assert.equal(c.party()[0].srdCommand.ordered,true)
    assert.equal(c.actor.bonusSpent,true)
})

test("a watcher notices arriving summons even if their caster is out of sight and there was no movement",()=>{
    for(const see of [true,false]) {
        const watcher=fighter("watcher","enemy",[],{position:pos(9,6)})
        const walls=[{id:"screen",c:[700,320,700,1500],move:20,sight:20,sound:20}]
        if (!see) walls.push({id:"other",c:[700,400,2400,400],move:20,sight:20,sound:20})
        const c=prepare(animals,{...pair,scene:{x:9,walls},extra:[watcher]})
        const {state,sim}=c
        assert.equal(sim.getWinner(state),null)
        assert.ok(!watcher.engaged)
        assert.ok(c.cast(true))
        assert.equal(c.party().some(t=>state.world.canSense(watcher,t)),see)
        sim.getWinner(state)
        assert.equal(watcher.engaged,see)
        if (see) assert.ok(c.party().some(t=>watcher.memory.has(t.id)))
        assert.ok(!state.visibilityDirty)
    }
})

test("new actors share existing ward registration before their first turn and only entrants are registered",()=>{
    const c=prepare(fey,{profile:"dryad",count:2,scene:{x:8,enemy:[anti]}})
    const field=castField(c)
    c.target.position=pos(18)
    assert.ok(c.cast())
    const [t]=c.party(), spell=t.actions.find(a=>a.srd?.key==="entangle")
    assert.ok(srdAllowed(t,spell))
    c.target.position={...t.position,x:t.position.x+1}
    assert.ok(!srdAllowed(t,spell))
    c.target.position=pos(18)
    assert.ok(srdAllowed(t,spell))
    let visits=0
    const base=c.state.combatants
    c.state.combatants=new Proxy(base,{get:(rows,k)=>k===Symbol.iterator?function*(){
        for (const row of rows) {visits++;yield row}
    }:rows[k]})
    for(const t of base) field.onPhase({...c,actor:t},"start",field)
    assert.equal(visits,0)
})

const enclosure=[[100,200,500,200],[100,300,500,300],[100,200,100,300],[500,200,500,300]]
    .map((c,i)=>({id:"wall"+i,c,move:20,sight:20,light:20}))
const loose=(x,y,bones=false)=>({id:"source",x:x*100,y:y*100,width:100,height:100,
    flags:{"rebreya-gen":{object:{weight:10,size:"med",bones}}}})
test("a group and a hound seek unwarded space instead of materialising inside an active field",()=>{
    for (const key of [animals,"faithful-hound"]) {
        const c=prepare(key,{...(key===animals?pair:{}),scene:{x:9,enemy:[anti]}})
        castField(c)
        assert.ok(c.cast())
        const members=key===animals ? c.party() : [...c.state.srdHounds].map(e=>e.hound)
        assert.equal(members.length,key===animals?2:1)
        for(const t of members) assert.ok(c.sim.distance(c.state,c.target,t)>10)
    }
})
test("no usable space means no action, voice, RNG or concentration loss, even at the start of a long cast",()=>{
    for (const key of [animals,"conjure-fey","faithful-hound"]) {
        const c=prepare(key,{...(key===animals?pair:{}),scene:{x:4,enemy:[anti],walls:enclosure},
            rng:()=>{throw Error("invalid cast drew a creature")}})
        const {actor}=c
        castField(c)
        actor.concentration={id:"other"}
        actor.hidden=true
        const before=structuredClone(actor.spellSlots)
        assert.ok(!c.cast(),key)
        assert.deepEqual(actor.spellSlots,before)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.ok(actor.hidden && !actor.srdCasting)
        assert.equal(actor.concentration?.id,"other")
    }
})
test("Animate Objects and Animate Dead cannot start against an object inside the field",()=>{
    for (const key of ["animate-objects","animate-dead"]) {
        const c=prepare(key,{scene:{x:4,tiles:[loose(2,2,key==="animate-dead")],enemy:[anti]}})
        const entry=castField(c)
        const before=structuredClone(c.actor.spellSlots)
        assert.ok(!c.cast(),key)
        assert.deepEqual(c.actor.spellSlots,before)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.state.srdObjects.length,1)
        detach(c,entry)
        assert.ok(key==="animate-dead"?c.finish():c.cast(),key)
    }
})
test("instant undead stay real but renewal into antimagic cannot be paid",()=>{
    const c=prepare("animate-dead",{scene:{x:4,tiles:[loose(2,2,true)],enemy:[anti]}})
    assert.ok(c.finish())
    const [z]=c.party()
    c.next()
    const entry=castField(c)
    const link=z.srdCommand
    link.remaining=12
    c.action.srd.summonMode="renew"
    assert.ok(!c.cast())
    assert.ok(!z.srdIsolated && z.engaged && !z.dead && link===z.srdCommand)
    assert.equal(link.remaining,12)
    detach(c,entry)
    assert.ok(c.finish())
    assert.equal(link.remaining,14400)
})
check("a magical bag cannot roll or consume a charge while its owner stands inside the field",()=>{
    const c=activate("bag-of-tricks-grey",{scene:{x:2}})
    const mage=fighter("field","enemy",[anti],{position:{...c.foe.position}})
    c.state.combatants.push(mage)
    const entry=castField(c,anti,mage)
    const before={...c.actor.pools}
    c.actor.hidden=true
    assert.ok(!srdAllowed(c.actor,c.action))
    assert.ok(!c.use())
    assert.equal(c.rolls(),0)
    assert.deepEqual(c.actor.pools,before)
    assert.ok(c.actor.hidden)
    detach(c,entry)
    assert.ok(c.use())
    assert.equal(c.rolls(),1)
})

function move(c,t,point) {
    t.position={...point}
    srdEvent({...c,actor:t,movedFeet:5},"move")
}
function pack({actor="wolf",count=1,extra=[],scene,spell=animals}={}) {
    const c=prepare(spell,{profile:actor,count,scene:{x:10,enemy:[anti],...scene},extra})
    c.state.options.showDebugRun=true
    assert.ok(c.action.srd.castTurns>1?c.finish():c.cast())
    c.next()
    return c
}
const suppressed=t=>t.srdSuppressed && t.srdIsolated && !t.engaged && !t.dead && t.currentHP>0
const back=t=>!t.srdSuppressed && !t.srdIsolated && t.engaged && !t.dead

test("the sphere hides a pack without killing it, preserves all resources and returns the same bodies exactly once",()=>{
    const c=pack({actor:"ape",count:2})
    const {state,actor,target,sim}=c
    const snapshot=t=>[t.id,t.initiative,t.currentHP,t.position,t.team,t.srdCommand?.ordered,t.turns,
        t.summonProfile,t.pools["npc:thrown"],t.summonGroup]
    const group=c.party()
    assert.equal(group.length,2)
    const before=structuredClone(group.map(snapshot))
    const link=actor.concentration.id
    const field=castField(c)
    for(const t of group) {
        assert.ok(suppressed(t))
        assert.ok(!sim.canAct(t))
        assert.ok(!state.world.canSee(actor,t))
        assert.ok(!srdCanTarget(target,t,t.actions[0]))
        assert.ok(state.world.canPlace(actor,t.position,state.combatants))
        assert.ok(!sim.runTurn(state,t,c.roller,c.roundStats))
        assert.ok(!t.fellToZero && !t.deathRound)
    }
    move(c,target,target.position)
    assert.equal(actor.concentration.id,link)
    assert.equal(state.events.filter(e=>e.type==="suppressSummon").length,2)
    const last=state.events.findLast(e=>e.type==="suppressSummon")
    assert.ok(last.tokens.filter(t=>t.summonedById===actor.id).every(t=>t.excluded))
    assert.match(frameLabel(last),/преграда магии/i)
    move(c,target,pos(16))
    assert.ok(group.every(back))
    assert.deepEqual(group.map(snapshot),before)
    assert.equal(state.events.filter(e=>e.type==="restoreSummon").length,2)
    const returned=state.events.findLast(e=>e.type==="restoreSummon")
    assert.ok(returned.tokens.filter(t=>t.summonedById===actor.id).every(t=>!t.excluded))
    detach(c,field)
    assert.equal(state.events.filter(e=>e.type==="restoreSummon").length,2)
})

test("movement of just one body across a stationary edge releases grips and cannot receive a new order",()=>{
    const c=pack({count:2})
    const [one,two]=c.party()
    const actual={...one.position}
    move(c,c.target,pos(15))
    const field=castField(c)
    assert.ok(back(one) && back(two))
    one.srdCommand.ordered=false
    const grip=one.srdHold=attach({...c,actor:one,action:one.actions[0]},c.target,
        {key:"grapple",condition:"grappled",onDetach:()=>delete one.srdHold})
    move(c,one,pos(13))
    assert.ok(suppressed(one))
    assert.ok(grip.removed && !one.srdHold)
    assert.ok(back(two))
    orderFollowers(c)
    assert.ok(!one.srdCommand.ordered)
    detach(c,field)
    assert.ok(back(one))
    assert.deepEqual(one.position,pos(13))
    assert.notDeepEqual(one.position,actual)
    orderFollowers(c)
    assert.ok(one.srdCommand.ordered)
})
test("a wall, a real door, elevation and separate overlapping fields govern each cell independently",()=>{
    const gate={id:"gate",c:[1000,0,1000,1500],move:20,sight:20,door:1,ds:1}
    const mage=fighter("ward","enemy",[anti],{position:pos(12)})
    const c=pack({scene:{walls:[gate]},extra:[mage]})
    const [t]=c.party()
    const closer=castField(c)
    assert.ok(suppressed(t))
    assert.ok(changeDoor(c.sim,c.state,c.target,"gate",false))
    assert.ok(back(t))
    assert.ok(changeDoor(c.sim,c.state,c.target,"gate",true))
    assert.ok(suppressed(t))
    move(c,mage,pos(14))
    const other=castField(c,anti,mage)
    move(c,mage,pos(10,1))
    detach(c,closer)
    assert.ok(suppressed(t))
    move(c,mage,pos(10,1,30))
    assert.ok(back(t))
    move(c,mage,pos(10,1))
    assert.ok(suppressed(t))
    detach(c,other)
    assert.ok(back(t))
})
test("a suppressed summon never returns after concentration has ended or its timer expires",()=>{
    for(const expires of [true,false]){
        const c=pack()
        const [t]=c.party()
        const field=castField(c)
        assert.ok(suppressed(t))
        if (expires) {
            t.srdCommand.remaining=1
            srdEvent(c,"start")
        } else c.sim.endConcentration(c.state,c.actor,{reason:"test"})
        detach(c,field)
        assert.ok(t.dead && !t.engaged && t.excluded && !t.srdCommand && !t.srdSuppressed)
        assert.equal(c.state.events.filter(e=>e.type==="restoreSummon").length,0)
        assert.equal(c.state.events.filter(e=>e.type==="dismiss").length,1)
        assert.equal(c.actor.kills??0,0)
    }
})

test("a released elemental returns hostile and continues counting its own expiry even while absent",()=>{
    for(const timeout of [true,false]) {
        const c=pack({actor:"air-elemental",spell:"conjure-elemental"})
        const [t]=c.party()
        const link=t.srdCommand
        link.remaining=timeout?1:4
        const field=castField(c)
        assert.ok(suppressed(t))
        c.sim.endConcentration(c.state,c.actor,{reason:"released"})
        assert.ok(!t.srdCommand && t.srdUncontrolled && t.team==="enemy")
        c.next()
        assert.ok(!c.sim.runTurn(c.state,t,c.roller,c.roundStats))
        assert.equal(link.remaining,timeout?0:3)
        detach(c,field)
        if (timeout) assert.ok(t.dead && !t.engaged && !t.srdSuppressed)
        else assert.ok(back(t) && t.team==="enemy" && t.srdUncontrolled)
    }
})
test("an occupied return point uses the nearest free square without crossing walls",()=>{
    const c=pack()
    const [t]=c.party()
    const original={...t.position}
    const field=castField(c)
    assert.ok(suppressed(t))
    move(c,c.target,original)
    detach(c,field)
    assert.ok(back(t))
    assert.notDeepEqual(t.position,original)
    assert.equal(c.sim.distance(c.state,c.target,t),5)
    assert.ok(c.state.world.canPlace(t,t.position,c.state.combatants))
})
test("there is no escape through a solid wall when the only possible space is filled",()=>{
    const walls=[[900,100,1200,100],[900,200,1200,200],[900,100,900,200],[1200,100,1200,200]]
        .map((c,i)=>({id:"wall"+i,c,move:20}))
    const c=pack({scene:{walls}})
    const [t]=c.party()
    move(c,t,pos(9,1))
    const mage=c.target
    move(c,mage,pos(10,1))
    const blocked=fighter("blocked","enemy",[],{position:pos(11,1)})
    c.state.combatants.push(blocked)
    const field=castField(c)
    assert.ok(suppressed(t))
    move(c,c.actor,pos(10,1))
    move(c,mage,pos(9,1))
    detach(c,field)
    assert.ok(suppressed(t))
    move(c,blocked,pos(13,1))
    assert.ok(back(t))
    assert.deepEqual(t.position,pos(11,1))
})
test("suppression preserves a reserved animated object until the original spell ends",()=>{
    const c=prepare("animate-objects",{scene:{x:9,enemy:[anti],tiles:[loose(8,2)]}})
    const item=c.state.srdObjects[0]
    assert.ok(c.cast())
    const [t]=c.party()
    const field=castField(c)
    assert.ok(suppressed(t))
    assert.equal(c.state.srdObjects.length,0)
    c.sim.endConcentration(c.state,c.actor,{reason:"test"})
    assert.equal(c.state.srdObjects.length,1)
    detach(c,field)
    assert.ok(t.dead && !t.srdSuppressed)
    assert.equal(c.state.srdObjects.length,1)
    assert.ok(c.state.srdObjects[0]===item)
})

test("an early return from Banishment goes straight into suppression when a new sphere covers the origin",async()=>{
    const {banish}=await import("../../scripts/srd/planes.mjs")
    for (const map of [true,false]) {
        const c=pack()
        if (!map) c.state.world=null
        const [t]=c.party()
        const exile=attach({...c,actor:c.target},t,{key:"banishment",remaining:10})
        banish(c,exile)
        assert.ok(t.srdIsolated && !t.srdSuppressed)
        const field=castField(c)
        assert.ok(!t.srdSuppressed)
        detach(c,exile)
        assert.ok(suppressed(t))
        assert.ok(!c.sim.canAct(t))
        detach(c,field)
        assert.ok(back(t))
    }
})
test("vacating the only return cell by dismissing its occupier retries without requiring movement",async()=>{
    const {bindGroup}=await import("../../scripts/srd/summon-control.mjs")
    const walls=[[900,100,1100,100],[900,200,1100,200],[900,100,900,200],[1100,100,1100,200]]
        .map((c,i)=>({id:"wall"+i,c,move:20}))
    const c=pack({scene:{walls}})
    const [t]=c.party()
    move(c,t,pos(9,1))
    move(c,c.target,pos(10,1))
    const field=castField(c)
    assert.ok(suppressed(t))
    const visitor=fighter("temporary","party",[],{position:pos(9,1)})
    c.state.combatants.push(visitor)
    bindGroup(c,[visitor])
    detach(c,field)
    assert.ok(suppressed(t))
    detach(c,visitor.srdCommand)
    assert.ok(back(t))
    assert.deepEqual(t.position,pos(9,1))
})
test("a hound inside a later sphere waits for its release without biting or using a second slot",()=>{
    const mage=fighter("ward","enemy",[anti],{position:pos(12)})
    const c=prepare("faithful-hound",{scene:{x:6},extra:[mage]})
    c.roller.d20=()=>19
    assert.ok(c.cast())
    const [{hound}]=c.state.srdHounds
    move(c,mage,pos(hound.position.x-2,hound.position.y))
    const field=castField(c,anti,mage)
    assert.ok(c.sim.distance(c.state,hound,mage)<=10)
    assert.ok(c.sim.distance(c.state,mage,c.target)>10)
    const hp=c.target.currentHP
    c.next()
    srdEvent(c,"start")
    assert.equal(c.target.currentHP,hp)
    detach(c,field)
    c.next()
    srdEvent(c,"start")
    assert.ok(c.target.currentHP<hp)
    assert.equal(c.actor.spellSlots[4].value,1)
})

test("a returning group shares one placement lookup and still reserves each restored body",()=>{
    const c=pack({count:8})
    const {state}=c
    const field=castField(c)
    const group=c.party().filter(suppressed)
    assert.ok(group.length>=3)
    // A second interval of suppression may leave the old origin occupied.
    const blocker=fighter("visitor","enemy",[],{position:{...group[0].position}})
    state.combatants.push(blocker)
    let lookups=0
    const place=state.world.placement
    state.world.placement=(...args)=>{++lookups;return place(...args)}
    detach(c,field)
    assert.equal(lookups,1)
    for (const t of group) {
        assert.ok(back(t))
        assert.ok(state.world.canPlace(t,t.position,state.combatants),t.id)
    }
})
