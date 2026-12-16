import test from "node:test"
import assert from "node:assert/strict"
import {fighter,setup} from "./duel.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {canSee,effect,has} from "../../scripts/srd/core.mjs"
import {srdActionScore,resolveSrdAction,srdEvent} from "../../scripts/srd/effects.mjs"
import {moveObject} from "../../scripts/srd/telekinesis.mjs"

const key="faerie-fire"
const pos=(x,y=2)=>({x,y,elevation:0,levelId:"base"})
const body=(id,x,props={},team="enemy",keys=[])=>fighter(id,team,keys,{position:pos(x),...props})
const mark=t=>effect(t,key)
function battle(opts={}) {
    const c=verticalScene([key],{globalLight:false,x:6,...opts})
    const {actor,sim,state,roller,roundStats}=c
    actor.senses={darkvision:120}
    const light=(x,y)=>state.world.illumination({position:pos(x,y)})
    const move=(t,x,y)=>{
        t.position=pos(x,y)
        sim.moved(state,t,roller,roundStats,5)
    }
    const cast=(t,name,patch)=>{
        const action=t.actions.find(a=>a.srd?.key===name)
        if (patch) Object.assign(action.srd,patch)
        state.srdTurn++
        t.actionSlotsRemaining=1
        return resolveSrdAction({...c,actor:t,action})
    }
    return {...c,light,move,cast}
}

function mode(c,target=c.target) {
    const m={},action=attack()
    srdEvent(c,"attackMode",{action,target,attackPart:action,mode:m})
    return !!m.advantage
}

test("a moving outline lights ten feet, stays behind a closed door and vanishes with concentration",()=>{
    const c=battle({walls:[{id:"gate",c:[700,0,700,1500],door:1,ds:0,move:20,sight:20,light:20}]})
    const {actor,target,sim,state,light,move}=c
    const original=structuredClone(state.scene)
    assert.equal(light(6),"dark")
    assert.ok(resolveSrdAction(c))
    assert.ok(mark(target))
    assert.equal(light(6),"dim")
    assert.equal(light(4),"dim")
    assert.equal(light(3),"dark")
    assert.equal(light(7),"dark")
    assert.ok(state.world.door("gate",true,target))
    assert.equal(light(7),"dim")
    move(target,12)
    assert.equal(light(6),"dark")
    assert.equal(light(12),"dim")
    sim.endConcentration(state,actor,{reason:"test"})
    assert.equal(light(12),"dark")
    assert.ok(!mark(target))
    assert.deepEqual(state.scene,original)
})

test("an invisible bystander is outlined without deleting the source or revealing GM-hidden tokens",()=>{
    for(const props of [{conditions:[{id:"invisible"}]},{invisible:true},
        {activeEffects:[{kind:"greater-invisibility",attackersDisadvantage:true,attackAdvantage:true}]}]){
        const bystander=body("shade",7),secret=body("secret",5,{hidden:true})
        Object.assign(bystander,props)
        const c=battle({extra:[bystander,secret]})
        const {actor,sim,state}=c
        assert.ok(!canSee(c,actor,bystander))
        assert.ok(resolveSrdAction(c))
        assert.ok(mark(bystander))
        assert.ok(canSee(c,actor,bystander))
        assert.ok(mode(c,bystander))
        assert.ok(!canSee(c,actor,secret))
        assert.ok(!mode(c,secret))
        sim.endConcentration(state,actor,{reason:"test"})
        assert.ok(!canSee(c,actor,bystander))
        if (props.conditions) assert.ok(has(bystander,"invisible"))
    }
})

test("actual and expected attacks require sight of the lit creature and respect the advantage switch",()=>{
    const c=battle()
    const {actor,target,sim,state,roller,roundStats}=c
    const strike=attack()
    strike.attackBonus=0
    const chance=()=>sim.estimatedAttackChance(state,actor,target,strike,true,()=>false)
    const roll=roller.d20Result.bind(roller)
    const modes=[]
    roller.d20Result=m=>{modes.push([m.advantage,m.disadvantage]);return roll(m)}
    const hit=()=>sim.resolveAttackDamage(state,actor,target,strike,roller,roundStats)
    // Only the attacker has darkvision initially. Both the actual roll and
    // the forecast already have advantage, before an outline is applied.
    assert.ok(Math.abs(chance()-.64)<1e-8)
    hit()
    assert.deepEqual(modes[0],[true,false])
    target.senses={darkvision:120}
    assert.equal(chance(),.4)
    assert.ok(resolveSrdAction(c))
    actor.senses={}
    target.senses={darkvision:120}
    assert.ok(mode(c))
    assert.ok(Math.abs(chance()-.64)<1e-8)
    modes.length=0
    hit()
    assert.deepEqual(modes[0],[true,false])
    actor.conditions.push({id:"blinded"})
    assert.ok(!mode(c))
    assert.ok(Math.abs(chance()-.16)<1e-8)
    actor.senses={blindsight:60}
    assert.ok(mode(c))
    state.options.useAdvantage=false
    assert.ok(!mode(c))
    assert.equal(chance(),.4)
})

test("arena-only attacks also suppress the benefits of continuing greater invisibility",()=>{
    const foe=body("shade",3,{activeEffects:[{kind:"greater-invisibility",attackersDisadvantage:true,attackAdvantage:true}]})
    const c=setup([key],[],[foe])
    const {actor,sim,state}=c
    actor.position.x=10
    assert.ok(resolveSrdAction(c))
    assert.ok(mark(foe))
    assert.ok(canSee(c,actor,foe))
    assert.ok(mode(c,foe))
    const strike=attack()
    strike.attackBonus=0
    const chance=(a,b)=>sim.estimatedAttackChance(state,a,b,strike,true,()=>false)
    assert.ok(Math.abs(chance(actor,foe)-.64)<1e-8)
    assert.equal(chance(foe,actor),.4)
    sim.endConcentration(state,actor,{reason:"test"})
    assert.ok(!canSee(c,actor,foe))
})

test("a loose object in the selected cube glows without a save, moves independently and can be dispelled",()=>{
    const tile=(x,id)=>({id,x:x*100,y:200,width:100,height:100,flags:{"rebreya-gen":{object:{weight:1,hp:5}}}})
    const c=battle({tiles:[tile(7,"gem"),tile(11,"far")],enemy:["dispel-magic"]})
    const {actor,target,state,cast,light}=c
    target.saveBonuses.dex=7
    c.roller.d20=()=>20
    assert.ok(resolveSrdAction(c))
    const gem=state.srdObjects.find(o=>o.id==="tile:gem")
    assert.ok(!mark(target))
    assert.ok(mark(gem))
    assert.ok(!mark(state.srdObjects.find(o=>o.id==="tile:far")))
    assert.ok(actor.concentration)
    assert.equal(light(7),"dim")
    assert.ok(moveObject(c,{object:gem,position:pos(12)}))
    assert.equal(light(7),"dark")
    assert.equal(light(12),"dim")
    target.senses={darkvision:120}
    assert.ok(cast(target,"dispel-magic",{objectId:gem.id}))
    assert.ok(!mark(gem))
    assert.equal(light(12),"dark")
    assert.ok(!actor.concentration)
})

test("one cast and the loss of concentration each publish one zone update for the whole group",()=>{
    const extra=[body("a",5),body("b",7)]
    const c=battle({extra})
    const {sim,state,actor,target}=c
    let updates=0
    const set=state.world.setZones
    state.world.setZones=list=>{updates++;set(list)}
    assert.ok(resolveSrdAction(c))
    assert.ok([target,...extra].every(mark))
    assert.equal(updates,1)
    sim.endConcentration(state,actor,{reason:"test"})
    assert.equal(updates,2)
    assert.ok(![target,...extra].some(mark))
})

test("two casters keep independent light and advantage on a shared target",()=>{
    const ally=body("other-caster",1,{position:pos(1,4),senses:{darkvision:120}},"party",[key])
    const c=battle({extra:[ally]})
    const {actor,sim,state,target,cast,light}=c
    assert.ok(resolveSrdAction(c))
    assert.equal(srdActionScore({...c,actor:ally,action:ally.actions.find(a=>a.srd?.key===key)}),0)
    const fresh=body("newcomer",7,{engaged:true})
    state.combatants.push(fresh)
    state.world.setTokens(state.combatants)
    assert.ok(cast(ally,key))
    assert.equal(target.srdEffects.filter(e=>e.key===key).length,2)
    sim.endConcentration(state,actor,{reason:"test"})
    assert.equal(mark(target)?.actor,ally)
    assert.equal(light(6),"dim")
    assert.ok(mode(c))
    sim.endConcentration(state,ally,{reason:"test"})
    assert.ok(!mark(target) && !mode(c))
    assert.equal(light(6),"dark")
})

test("Dispel Magic on one creature leaves the other outline and its concentration in place",()=>{
    const other=body("other",7)
    const c=battle({extra:[other],enemy:["dispel-magic"]})
    const {actor,target,cast,move,light}=c
    assert.ok(resolveSrdAction(c))
    move(other,14)
    assert.ok(cast(target,"dispel-magic",{targetId:target.id}))
    assert.ok(!mark(target))
    assert.ok(mark(other))
    assert.equal(light(6),"dark")
    assert.equal(light(14),"dim")
    assert.ok(actor.concentration)
})

test("contact with Darkness ends all lights from the same low-level spell, including distant carriers",()=>{
    for (const level of [1,3]){
        const other=body("other",7)
        const c=battle({extra:[other],enemy:["darkness"]})
        const {actor,target,cast,move,light}=c
        for(let i=1;i<level;i++) actor.spellSlots[i].value=0
        assert.ok(resolveSrdAction(c))
        assert.equal(mark(other).level,level)
        move(other,16)
        assert.ok(cast(target,"darkness",{lightPoint:pos(6)}))
        assert.equal(!!mark(target),level>2)
        assert.equal(!!mark(other),level>2)
        assert.equal(light(16),level>2?"dim":"dark")
        assert.equal(!!actor.concentration,level>2)
    }
})

test("a moving antimagic field suppresses the outline until the carrier leaves it",()=>{
    const mage=body("disruptor",17,{senses:{darkvision:120}},"enemy",["antimagic-field"])
    const c=battle({extra:[mage]})
    const {actor,target,cast,move,sim,state,light}=c
    assert.ok(resolveSrdAction(c))
    target.invisible=true
    assert.ok(cast(mage,"antimagic-field"))
    assert.ok(canSee(c,actor,target))
    const initial=mark(target)
    move(mage,7)
    assert.ok(!canSee(c,actor,target))
    assert.ok(!mode(c))
    assert.equal(light(6),"dark")
    move(target,12)
    assert.ok(canSee(c,actor,target))
    assert.ok(mode(c))
    assert.equal(light(12),"dim")
    move(target,6)
    assert.ok(!mode(c))
    sim.endConcentration(state,mage,{reason:"test"})
    assert.equal(mark(target),initial)
    assert.ok(mode(c))
    assert.equal(light(6),"dim")
})

test("the caster ignores a group with unbeatable saves without wasting a slot or action",()=>{
    const c=battle()
    c.target.saveBonuses.dex=30
    const initial=c.actor.spellSlots[1].value
    assert.equal(srdActionScore(c),0)
    assert.ok(!resolveSrdAction(c))
    assert.equal(c.actor.spellSlots[1].value,initial)
})

test("previously suppressed lights meet Darkness again on both movement and withdrawal of the field",()=>{
    for (const moveAway of [true,false]) {
        const other=body("far",7)
        const mage=body("abjurer",17,{senses:{darkvision:120}},"enemy",["antimagic-field"])
        const shadow=body("shadow",11,{senses:{darkvision:120}},"enemy",["darkness"])
        const c=battle({extra:[mage,shadow,other]})
        const {actor,target,cast,move,sim,state,light}=c
        assert.ok(resolveSrdAction(c))
        const stored=mark(target)
        assert.ok(stored && mark(other))
        move(other,18)
        assert.ok(cast(mage,"antimagic-field"))
        move(mage,7)
        assert.ok(!mark(target) && stored.zone.dormant && target.srdEffects.includes(stored))
        assert.ok(cast(shadow,"darkness",{lightPoint:pos(11)}))
        assert.equal(light(11),"magicalDarkness")
        assert.equal(light(18),"dim")
        if (moveAway) move(mage,14)
        else sim.endConcentration(state,mage,{reason:"test"})
        assert.ok(!mark(target) && !mark(other))
        assert.ok(!actor.concentration && shadow.concentration)
        assert.equal(light(18),"dark")
    }
})

test("a suppressed outline cannot be targeted at a fictitious edge outside antimagic",()=>{
    const mage=body("abjurer",17,{senses:{darkvision:120}},"enemy",["antimagic-field"])
    const priest=body("priest",1,{position:pos(1,3),senses:{darkvision:120}},"enemy",["dispel-magic"])
    const c=battle({extra:[mage,priest]})
    const {target,cast,move}=c
    assert.ok(resolveSrdAction(c))
    assert.ok(cast(mage,"antimagic-field"))
    const stored=mark(target)
    const markId=stored.id
    move(mage,8)
    assert.ok(!mark(target) && stored.zone.dormant && target.srdEffects.includes(stored))
    const old=priest.spellSlots[3].value
    assert.equal(cast(priest,"dispel-magic",{effectId:markId}),false)
    assert.equal(priest.spellSlots[3].value,old)
    assert.ok(stored.zone.dormant && target.srdEffects.includes(stored))
    move(mage,17)
    assert.equal(mark(target)?.id,markId)
})

test("eight alternative attacks share one pair of sight checks per decision and never reuse it after blindness",()=>{
    const c=battle()
    const {actor,sim,state,target}=c
    assert.ok(resolveSrdAction(c))
    actor.actions=Array.from({length:8},(_,i)=>Object.assign(attack(),{id:"choice"+i,attackBonus:i}))
    actor.actionSlotsRemaining=1
    let seen=0,sees=0
    // Count both paths so a second, mutating check cannot go unnoticed.
    for (const key of ["canSee","previewSight"]) {
        const see=state.world[key]
        state.world[key]=(a,t,...args)=>{
            if (a===actor && t===target) sees++
            if (a===target && t===actor) seen++
            return see(a,t,...args)
        }
    }
    assert.ok(sim.chooseAction(state,actor,{immediate:actor.actions}))
    assert.equal(seen,1)
    assert.ok(sees<=2)
    actor.conditions.push({id:"blinded"})
    assert.ok(!mode(c))
    actor.senses={blindsight:60}
    assert.ok(sim.chooseAction(state,actor,{immediate:actor.actions}))
    assert.equal(seen,2)
    assert.ok(mode(c))
})

test("ordinary expiry removes the whole casting in one publication",()=>{
    const c=battle({extra:[body("a",5),body("b",7)]})
    const {sim,state,actor,target}=c
    assert.ok(resolveSrdAction(c))
    let updates=0
    const set=state.world.setZones
    state.world.setZones=list=>{updates++;set(list)}
    for(let i=0;i<10;i++) srdEvent(c,"start")
    assert.ok(!mark(target))
    assert.ok(!actor.concentration)
    assert.equal(updates,1)
})
