import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"
import {has} from "../../scripts/srd/core.mjs"

const context=(key="goat",x=6,opts={})=>{
    const c=power(key,"",{x,...opts})
    const {sim,state,actor,target,roundStats}=c
    target.AC=8
    const step=(x,y=2,cost=5,teleport=false)=>travelStep(sim,state,actor,{...actor.position,x,y,cost,teleport},dice(.65),roundStats,()=>100)
    const walk=n=>{for(let i=0;i<n;i++)assert.ok(step(actor.position.x+1))}
    const hit=(roll=.55,save=false,name="Ram")=>{
        const a=actor.actions.find(a=>a.name===name)
        const r=dice(roll)
        const hp=target.currentHP
        const saved=sim.saveRollMode.bind(sim)
        let checks=0
        sim.saveRollMode=(t,ability,...args)=>{checks++;return saved(t,ability,...args)}
        target.saveBonuses={str:save?40:-30,con:save?40:-30}
        target.abilityMods.str=target.abilityMods.con=save?40:-30
        sim.resolveAttackDamage(state,actor,target,a,r,roundStats)
        sim.saveRollMode=saved
        return [hp-target.currentHP,checks,has(target,"prone")]
    }
    return {...c,walk,step,hit}
}

test("nine charges, four pounces and four trampling charges are linked to the real attacks",()=>{
    const kinds="elk unicorn rhinoceros giant-boar giant-sea-horse giant-elk boar giant-goat goat panther tiger lion saber-toothed-tiger mammoth warhorse triceratops elephant".split(" ")
    for (const [i,kind] of kinds.entries()) {
        const {actor}=context(kind,10)
        const trait=actor.srd.monster?.charge
        assert.ok(trait,kind)
        assert.ok(trait.dc>=10 && actor.actions.some(a=>a.sourceId===trait.hit && a.type==="attack"),kind)
        if (i<9) assert.ok(trait.parts?.length && !trait.bonus,kind)
        else assert.ok(actor.actions.some(a=>a.sourceId===trait.bonus && a.type==="attack"),kind)
        assert.ok(!actor.actions.some(a=>a.sourceId===trait.id && a.type==="save"))
    }
})

test("20 feet of straight travel, hit, miss, save and crit use different parts of the charge",()=>{
    const run=(roll,save)=>{
        const c=context()
        c.walk(4)
        return c.hit(roll,save)
    }
    assert.deepEqual(run(.55,false),[7,1,true])
    assert.deepEqual(run(.55,true),[7,1,false])
    assert.deepEqual(run(.01,false),[0,0,false])
    const crit=context()
    crit.state.options.useCriticalHits=true
    crit.walk(4)
    assert.deepEqual(crit.hit(.99),[17,1,true])
})

test("a corner, a teleport, an unrelated move, a new turn or 20 feet paid for only 10 do not enable charge",()=>{
    const corner=context()
    corner.step(2,3)
    corner.step(3,2)
    corner.walk(2)
    assert.deepEqual(corner.hit(),[4,0,false])
    const blink=context()
    blink.step(5,2,20,true)
    assert.deepEqual(blink.hit(),[4,0,false])
    const sideways=context("goat",5)
    sideways.target.position.y=3
    sideways.walk(4)
    assert.deepEqual(sideways.hit(),[4,0,false])
    const old=context()
    old.walk(4)
    old.state.turn={actor:old.actor}
    assert.deepEqual(old.hit(),[4,0,false])
    const slow=context("goat",4)
    slow.step(2,2,10)
    slow.step(3,2,10)
    assert.deepEqual(slow.hit(),[4,0,false])
})

test("a tiger chooses Claw on approach, bites a fallen enemy only with a free bonus action",()=>{
    const c=context("tiger",8)
    const {actor,target,sim,state,roundStats}=c
    target.abilityMods.str=-20
    target.saveBonuses={str:-20}
    sim.runTurn(state,actor,dice(.6),roundStats)
    assert.equal(actor.actionUses.Claw,1)
    assert.equal(actor.actionUses.Bite,1)
    assert.ok(has(target,"prone") && actor.bonusSpent)
    for (const [spent,save] of [[true,false],[false,true]]) {
        const r=context("tiger",7)
        r.walk(4)
        r.actor.bonusSpent=spent
        assert.deepEqual(r.hit(.6,save,"Claw"),[8,1,!save])
        assert.equal(r.actor.actionUses.Bite,undefined)
    }
})

test("a mammoth cannot stomp a standing target, then gains exactly one stomp on a failed save",()=>{
    const c=context("mammoth",8)
    const {sim,state,actor,target}=c
    const stomp=actor.actions.find(a=>a.name==="Stomp")
    assert.ok(stomp)
    assert.equal(sim.chooseAction(state,actor)?.name,"Gore")
    c.walk(4)
    assert.equal(sim.canTarget(state,actor,target,stomp),false)
    c.hit(.65,false,"Gore")
    assert.ok(has(target,"prone"))
    assert.equal(sim.canTarget(state,actor,target,stomp),true)
    assert.equal(actor.actionUses.Stomp,1)
    assert.ok(actor.bonusSpent)
})

test("the installed save, edited damage and identifiers survive localization without accepting a foreign feat",
    {skip:!existsSync(packDirectory)},async()=>{
        const m=await rawMonster("Goat")
        const i=m.items.find(i=>i.system.identifier==="charge")
        const act=Object.values(i.system.activities)[0]
        i.system.identifier="local"
        i.name="Разбег"
        i.system.description.value=""
        act.save.dc={calculation:"",formula:"17"}
        act.save.ability=["dex"]
        act.damage.parts[0].number=3
        const read=()=>FoundryActorAdapter.fromActor(m).srd.monster?.charge
        assert.equal(read()?.dc,17)
        assert.equal(read()?.ability,"dex")
        assert.equal(read()?.parts[0].formula,"3d4")
        m._stats={compendiumSource:"Compendium.other.monsters.Actor."+m.id}
        assert.ok(!read())
        delete m._stats.compendiumSource
        act.disabled=true
        assert.ok(!read())
    })

test("a large trampler chooses a straight lane for the bonus attack but never runs through a wall",()=>{
    const run=walls=>{
        const c=context("mammoth",8,{walls})
        c.target.saveBonuses={con:-20,str:-20}
        c.target.abilityMods.con=-20
        c.sim.runTurn(c.state,c.actor,dice(.6),c.roundStats)
        return c
    }
    const clear=run([])
    assert.equal(clear.actor.actionUses.Gore,1)
    assert.equal(clear.actor.actionUses.Stomp,1)
    assert.ok(has(clear.target,"prone"))
    assert.equal(clear.actor.movementSpent,20)
    const blocked=run([{id:"stone",c:[500,0,500,1500],move:1,sight:1,light:1,sound:1}])
    assert.equal(blocked.target.currentHP,120)
    assert.ok(blocked.actor.position.x<=2)
})

test("an eligible attack in a real multiattack still gets its damage only once",()=>{
    const c=context("unicorn",7)
    const {sim,state,actor,target,roundStats}=c
    const attack=actor.actions.find(a=>a.components.length)
    c.walk(4)
    target.saveBonuses={str:-20}
    target.abilityMods.str=-20
    assert.ok(attack)
    assert.ok(sim.resolveTurnAction(state,actor,attack,dice(.6),roundStats))
    assert.ok(has(target,"prone"))
    assert.equal(120-target.currentHP,31)
})

test("on approach the declared enemy is the only one eligible for the charge",()=>{
    const c=context("mammoth",8)
    const {actor,sim,state,target,roundStats}=c
    actor.movementSpent=actor.diagonalSteps=0
    const gore=actor.actions.find(a=>a.name==="Gore")
    assert.ok(sim.prepareMovementForAction(state,actor,gore,dice(.6),roundStats))
    assert.equal(actor.movementSpent,20)
    const other={...target,id:"other",position:{...target.position,y:3},conditions:[],saveBonuses:{con:-100}}
    state.combatants.push(other)
    state.world.setTokens(state.combatants)
    assert.ok(sim.canTarget(state,actor,other,gore))
    sim.resolveAttackDamage(state,actor,other,gore,dice(.6),roundStats)
    assert.ok(!has(other,"prone"))
    assert.equal(actor.actionUses.Stomp,undefined)
})

test("a different active save cannot replace a disabled charge or death burst in the same document",
    {skip:!existsSync(packDirectory)},async()=>{
        for(const [key,feature,flag] of [["Goat","charge","charge"],["Magmin","death-burst","burst"]]) {
            const m=await rawMonster(key)
            const i=m.items.find(i=>i.system.identifier===feature)
            const a=Object.values(i.system.activities)[0]
            i.system.activities.other={...a,id:"other",_id:"other"}
            a.disabled=true
            assert.ok(!FoundryActorAdapter.fromActor(m).srd.monster?.[flag])
        }
    })
