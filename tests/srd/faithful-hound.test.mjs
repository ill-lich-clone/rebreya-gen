import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {effect,detach,attach} from "../../scripts/srd/core.mjs"
import {srdEvent,srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"

const key="faithful-hound"
const position=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const wall=(x,extra={})=>({id:"door",door:1,ds:1,c:[100*x,0,100*x,1500],move:20,sight:20,sound:20,...extra})
function trial(options={}) {
    const c=verticalScene([key],options)
    const {actor,target,action,state,sim,roller,roundStats}=c
    actor.actionSlotsRemaining=1
    state.options.showDebugRun=true
    const cast=(a=action)=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    const get=()=>effect(actor,key)
    const barks=()=>state.events?.filter(t=>t.type==="bark").length ?? 0
    const next=(t=actor,r=roller)=>srdEvent({...c,actor:t,roller:r,action:null},"start")
    const move=(t,x,y=2)=>{
        t.position=position(x,y)
        sim.moved(state,t,roller,roundStats,5)
    }
    return {...c,cast,get,barks,move,next}
}
const reset=actor=>{
    actor.actionSlotsRemaining=1
    actor.turnSpellCast={}
}

test("a stationary hound is cast in a visible free space and stays outside initiative and attack targets",()=>{
    const c=trial(),{state,actor,target,action,sim}=c
    const before=state.combatants.slice()
    assert.ok(srdActionScore(c)>0)
    assert.ok(c.cast())
    const e=c.get()
    assert.ok(e?.hound)
    assert.equal(e.remaining,4800)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.spellSlots[4].value,1)
    assert.ok(!actor.concentration)
    assert.ok(state.combatants.every((t,i)=>t===before[i]) && state.combatants.length===2)
    assert.ok(sim.distance(state,e.hound,actor)<=action.range)
    assert.ok(sim.distance(state,e.hound,target)<=5)
    assert.ok(state.world.canSee(actor,e.hound))
    assert.ok(state.world.canPlace(e.hound,e.hound.position,state.combatants))
    const start=structuredClone(e.hound.position)
    c.move(target,14)
    c.next()
    assert.deepEqual(e.hound.position,start)
    assert.equal(target.currentHP,target.maxHP)
})

test("no visible free square means no spell, no noise, no action and no slot, even during resolution",()=>{
    const c=trial()
    c.actor.conditions.push({id:"blinded"})
    c.actor.sneaking=true
    assert.equal(srdTargets(c).length,0)
    assert.equal(srdActionScore(c),0)
    assert.ok(!c.cast())
    assert.ok(c.actor.sneaking)
    c.actor.conditions=[]
    c.state.world.placement=()=>()=>false
    assert.ok(!c.cast())
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.spellSlots[4].value,2)
    assert.equal(c.get(),undefined)
    assert.equal(c.barks(),0)
})

test("exactly 100 feet, a closed door and movement on another turn are distinct from breaking the tether",()=>{
    const c=trial({x:2,walls:[wall(5)]})
    assert.ok(c.cast())
    const e=c.get()
    assert.ok(e?.hound)
    const {x,y}=e.hound.position
    c.move(c.actor,5,y)
    assert.ok(changeDoor(c.sim,c.state,c.actor,"door",false))
    c.move(c.actor,x+20,y)
    c.next()
    assert.ok(c.get()===e)
    assert.ok(c.target.currentHP<c.target.maxHP)
    c.state.turn.actor=c.target
    c.move(c.actor,x+21,y)
    assert.equal(c.get(),undefined)
    assert.ok(!c.actor.actions.includes(e.follow))
})

test("an action dismisses just one hound, without another slot or concentration",()=>{
    const c=trial()
    assert.ok(c.cast())
    const one=c.get()
    assert.equal(one.follow?.srd.key,"dismiss-hound")
    assert.equal(srdActionScore(c),0)
    reset(c.actor)
    assert.ok(c.cast())
    const two=c.actor.srdEffects.find(e=>e.key===key && e!==one)
    assert.ok(two && !one.removed)
    reset(c.actor)
    assert.ok(c.cast(one.follow))
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.spellSlots[4].value,0)
    assert.ok(!c.actor.actions.includes(one.follow))
    assert.ok(c.get()===two)
    reset(c.actor)
    assert.ok(!c.cast(one.follow))
    assert.equal(c.actor.actionSlotsRemaining,1)
    two.remaining=1
    c.next()
    assert.ok(!c.get() && !c.actor.actions.includes(two.follow))
})

test("the AI does not buy a static guard too far from an enemy to bite",()=>{
    const c=trial({x:23})
    assert.equal(srdActionScore(c),0)
    assert.ok(c.cast())
    assert.ok(c.get())
    assert.equal(c.barks(),0)
})

test("the passphrase is per cast and is never printed, a spoken word suppresses only the bark",()=>{
    const c=trial()
    c.action.srd.houndPassword="Шалфей"
    c.target.srd.spokenPassword="Шалфей"
    assert.ok(c.cast())
    assert.equal(c.barks(),0)
    assert.ok(!JSON.stringify(c.state.events).includes("Шалфей"))
    c.action.srd.houndPassword="Город"
    c.next()
    assert.ok(c.target.currentHP<c.target.maxHP)
    c.move(c.target,19)
    c.move(c.target,5)
    assert.equal(c.barks(),0)
    c.move(c.target,19)
    c.target.srdSilenced=true
    c.move(c.target,5)
    assert.equal(c.barks(),1)
    c.move(c.target,6)
    c.next(c.target)
    assert.equal(c.barks(),1)
    c.move(c.target,20)
    c.target.srdSilenced=false
    c.target.srd.spokenPassword="Город"
    c.move(c.target,5)
    assert.equal(c.barks(),2)
})

test("a Tiny enemy can be bitten without triggering the alarm, a Small arrival triggers it once",()=>{
    const c=trial()
    c.target.srd.sizeRank=0
    assert.ok(c.cast())
    assert.equal(c.barks(),0)
    c.next()
    assert.ok(c.target.currentHP<c.target.maxHP)
    const {x,y}=c.get().hound.position
    c.move(c.target,x+7,y)
    c.target.srd.sizeRank=1
    c.move(c.target,x+6,y)
    assert.equal(c.barks(),1)
    c.move(c.target,x+5,y)
    assert.equal(c.barks(),1)
})

test("a barking hound alerts local listeners, excludes the deaf, and supplies no hidden actor ID",()=>{
    const c=trial({x:5})
    const guard=fighter("guard","enemy",[],{position:position(18)})
    const deaf=fighter("deaf","enemy",[],{position:position(19)})
    deaf.conditions.push({id:"deafened"})
    for(const t of [guard,deaf]) {
        t.engaged=t.participated=false
        c.state.combatants.push(t)
    }
    c.state.world.setTokens(c.state.combatants)
    const see=c.state.world.canSense
    c.state.world.canSense=(observer,source)=>[guard,deaf].includes(observer) ? false : see(observer,source)
    assert.ok(c.cast())
    assert.equal(c.barks(),1)
    assert.ok(guard.engaged && guard.rally)
    assert.ok(!guard.memory?.size)
    assert.ok(!deaf.engaged)
})

test("invisibility, an illusion and mirror images do not fool the hound, but the Ethereal Plane prevents bites",()=>{
    const c=trial()
    c.target.srd.sizeRank=0
    assert.ok(c.cast())
    const e=c.get()
    c.target.srd.sizeRank=2
    c.target.conditions.push({id:"invisible"})
    c.target.etherealPlane=true
    attach({...c,actor:c.target},c.target,{key:"mirror-image",images:3})
    attach({...c,actor:c.target},c.target,{key:"minor-illusion",zone:{kind:"illusion",position:{...e.hound.position},radius:10}})
    c.next()
    assert.equal(c.barks(),1)
    assert.equal(c.target.currentHP,c.target.maxHP)
    c.target.etherealPlane=false
    c.next()
    assert.ok(c.target.currentHP<c.target.maxHP)
    assert.equal(effect(c.target,"mirror-image").images,3)
    assert.equal(c.barks(),1)
})

test("the bite uses the current roller and the guard's view, and doubles dice on a critical hit",()=>{
    const c=trial()
    assert.ok(c.cast())
    const e=c.get(), p=e.hound.position
    c.actor.conditions.push({id:"blinded"})
    c.next(c.target)
    c.next(c.actor,new DiceRoller(()=>0))
    assert.equal(c.target.currentHP,c.target.maxHP)
    let advantage
    const r=new DiceRoller(()=>.999)
    r.d20Result=mode=>{advantage=mode.advantage;return {value:20,rolls:[20]}}
    c.next(c.actor,r)
    assert.equal(c.target.maxHP-c.target.currentHP,64)
    assert.equal(advantage,true)
    assert.equal(c.actor.actionSlotsRemaining,0)
    c.target.senses={truesight:30}
    r.d20Result=mode=>{advantage=mode.advantage;return {value:10,rolls:[10]}}
    c.next(c.actor,r)
    assert.equal(advantage,false)
    assert.equal(c.target.maxHP-c.target.currentHP,96)
    assert.ok(p===e.hound.position)
})

test("a closed door prevents discovery until opened, and bars the next bite when shut",()=>{
    const c=trial({x:16,walls:[wall(6)]})
    assert.ok(c.cast())
    const e=c.get()
    e.hound.position=position(5)
    c.move(c.actor,5,3)
    assert.ok(changeDoor(c.sim,c.state,c.actor,"door",false))
    c.move(c.target,6)
    c.next()
    assert.equal(c.barks(),0)
    assert.equal(c.target.currentHP,c.target.maxHP)
    assert.ok(changeDoor(c.sim,c.state,c.actor,"door",true))
    assert.equal(c.barks(),1)
    c.next()
    const hp=c.target.currentHP
    assert.ok(hp<c.target.maxHP)
    assert.ok(changeDoor(c.sim,c.state,c.actor,"door",false))
    c.next()
    assert.equal(c.target.currentHP,hp)
    assert.ok(c.get()===e)
})

test("the hound itself is invisible except to its maker or observers with a suitable sense",()=>{
    const c=trial()
    assert.ok(c.cast())
    const h=c.get().hound, world=c.state.world
    assert.ok(world.canSee(c.actor,h))
    assert.ok(!world.canSee(c.target,h))
    c.target.senses={seeInvisibility:30}
    assert.ok(world.canSee(c.target,h))
})

test("the hound is a listener to ordinary speech, cannot bark through Silence and is not a secret detector",()=>{
    const c=trial({x:14})
    assert.ok(c.cast())
    const h=c.get().hound
    c.target.hidden=true
    c.move(c.target,h.position.x+1,h.position.y)
    c.next()
    assert.equal(c.barks(),0)
    assert.equal(c.target.currentHP,c.target.maxHP)
    c.target.hidden=false
    const silence=attach(c,c.target,{key:"silence",zone:{kind:"silence",position:h.position,radius:15}})
    c.next()
    assert.equal(c.barks(),0)
    assert.ok(c.target.currentHP<c.target.maxHP)
    detach(c,silence)
    c.next()
    assert.equal(c.barks(),1)
})

test("valid and invalid cast words never turn a password into a target selector or cost",()=>{
    const c=trial()
    c.action.srd.houndPassword={value:"not a word"}
    assert.ok(!c.cast())
    assert.equal(c.actor.spellSlots[4].value,2)
})

test("a natural twenty always hits but obeys the critical switch and adamantine",()=>{
    for(const mode of ["adamantine","disabled","normal"]) {
        const c=trial()
        assert.ok(c.cast())
        c.state.options.useCriticalHits=mode!=="disabled"
        c.target.srd.stopCritical=mode==="adamantine"
        c.target.AC=49
        c.next(c.actor,new DiceRoller(()=>.999))
        const loss=mode==="normal"?64:32
        assert.equal(c.target.maxHP-c.target.currentHP,loss,mode)
        assert.equal(c.actor.damageDealt,loss)
        const event=c.state.events.find(e=>e.type==="damage")
        assert.equal(event.actorId,c.actor.id)
        assert.equal(!!event.critical,mode==="normal")
    }
})

test("a critical bite suppresses Undead Fortitude and the summoner gets credit once",()=>{
    const c=trial()
    assert.ok(c.cast())
    c.target.currentHP=10
    c.target.srd.monster={undeadFortitude:true}
    c.target.saveBonuses.con=99
    c.next(c.actor,new DiceRoller(()=>.999))
    assert.ok(c.target.dead)
    assert.equal(c.actor.kills,1)
    assert.equal(c.roundStats.partyDamage,c.actor.damageDealt)
})

test("a defender that sees the hound can Dodge and use Uncanny Dodge, even with the caster out of sight",()=>{
    const c=trial()
    assert.ok(c.cast())
    c.target.srd.features["uncanny-dodge"]=true
    c.target.senses={seeInvisibility:5}
    c.target.activeEffects.push({kind:"dodge",attackersDisadvantage:true})
    c.actor.conditions.push({id:"invisible"})
    const r=new DiceRoller(()=>.5)
    let penalty
    const attack=mode=>{penalty=mode?.disadvantage;return 13}
    r.d20=attack
    r.d20Result=mode=>({value:attack(mode),rolls:[13]})
    c.next(c.actor,r)
    assert.ok(penalty)
    assert.equal(c.target.maxHP-c.target.currentHP,10)
    assert.ok(!c.target.reactionAvailable)
    c.target.reactionAvailable=true
    c.target.senses={}
    c.next(c.actor,r)
    assert.ok(!penalty)
    assert.ok(c.target.reactionAvailable)
    assert.equal(c.target.maxHP-c.target.currentHP,30)
})

test("an invulnerable hound is not a way to retaliate against its hidden caster",()=>{
    const c=trial({enemy:["hellish-rebuke"]})
    assert.ok(c.cast())
    c.target.senses={truesight:60}
    c.actor.hidden=true
    c.next()
    assert.ok(c.target.currentHP<c.target.maxHP)
    assert.ok(c.actor.hidden)
    assert.equal(c.actor.currentHP,c.actor.maxHP)
    assert.equal(c.target.spellSlots[1].value,2)
    assert.ok(c.target.reactionAvailable)
})
