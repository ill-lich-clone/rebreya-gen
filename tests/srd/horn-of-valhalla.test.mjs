import assert from "node:assert/strict"
import {check,owner,devices} from "./device-fixture.mjs"
import {prepared,activate} from "./summoning-item-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {srdActionScore,srdEvent} from "../../scripts/srd/effects.mjs"
import {profileFor,instantiate} from "../../scripts/srd/summon-catalog.mjs"
import {CombatantModel,EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {callOptions} from "../../scripts/srd/summoning.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"

const horn=metal=>metal+"-horn-of-valhalla"
const kinds=[["silver",2],["brass",3,"sim"],["bronze",4,"med"],["iron",5,"mar"]]
function proficient(doc,weaponProf=[],armorProf=[]) {
    return FoundryActorAdapter.fromActor({id:"horn-user",type:"character",name:"owner",items:[doc],
        system:{attributes:{hp:{value:60,max:60}},traits:{weaponProf:{value:weaponProf},armorProf:{value:armorProf}}}},
        {team:"party",source:{position:{x:0,y:0}}})
}

function group(metal,{valid=true,prof,scene,roll=0}={}) {
    const key=horn(metal),doc=prepared(key)
    const weapon=prof ?? (valid?["mar","sim"]:["greataxe","dagger"]),armor=valid?new Set(["med"]):["light","hide"]
    const user=proficient(doc,weapon,armor)
    return activate(key,{user,doc,scene,roll})
}

check("a Berserker comes from the SRD actor with Reckless, no invented attacks and no new spell choices",async()=>{
    const m=await rawMonster("Berserker"),p=profileFor(m._id)
    assert.ok(p)
    assert.equal(p.kind,"humanoid")
    assert.equal(p.key,"berserker")
    const copy=instantiate(CombatantModel,p,"berserker","party")
    assert.equal(copy.maxHP,67)
    assert.equal(copy.AC,13)
    assert.equal(copy.srd.monster.reckless,"Reckless")
    const axe=copy.actions.find(a=>a.type==="attack")
    assert.equal(axe.attackBonus,5)
    assert.match(axe.damageFormula,/1d12\s*\+\s*3/)
    for(const spell of ["conjure-animals","conjure-fey","conjure-elemental","conjure-celestial"])
        assert.ok(!callOptions(spell,9)?.profiles.some(p=>p.key==="berserker"))
    m.items.find(i=>i.system.identifier==="reckless").name="Безрассудство"
    m.system.identifier="translated"
    const actual=FoundryActorAdapter.fromActor(m,{team:"party"})
    assert.equal(actual.srd.monster.reckless,"Безрассудство")
    m._stats={compendiumSource:"Compendium.other.monsters.Actor."+m._id}
    assert.ok(!FoundryActorAdapter.fromActor(m,{team:"party"}).srd.monster?.reckless)
})

check("the four actual horn formulas roll a spirit count, never damage or a random choice while deciding",()=>{
    for(const [metal,n] of kinds) for(const roll of [0,.999]) {
        const c=group(metal,{roll})
        const {actor,action,foe,state}=c
        const before=JSON.stringify(c.doc)
        const old=actor.concentration={id:"old"}
        const [part]=Object.values(c.doc.system.activities)[0].damage.parts
        assert.deepEqual([part.number,part.denomination,Number(part.bonus)],[n,4,n])
        assert.equal(action.range,60)
        assert.ok(!actor.actions.some(a=>a.sourceId===action.sourceId && a!==action && a.executable))
        assert.equal(action.type,"srd")
        assert.ok(srdActionScore(c)>0)
        assert.equal(c.rolls(),0)
        assert.ok(c.use(),metal)
        const amount=n*(roll===0?2:5)
        assert.equal(c.rolls(),n)
        assert.equal(c.party().length,amount)
        assert.equal(foe.currentHP,foe.maxHP)
        assert.equal(actor.damageDealt,0)
        assert.equal(actor.pools["uses:"+horn(metal)],0)
        assert.ok(actor.concentration===old)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.bonusSpent,false)
        assert.equal(new Set(c.party().map(t=>t.initiative)).size,1)
        assert.equal(new Set(c.party().map(t=>t.id)).size,amount)
        for (const t of c.party()) {
            assert.equal(t.team,"party")
            assert.equal(t.summonSize,amount)
            assert.equal(t.summonProfile,"berserker")
            assert.equal(t.srdCommand.remaining,600)
            assert.ok(t.srdCommand.ordered && !t.srdCommand.concentrationId)
            assert.ok(c.sim.distance(state,actor,t)<=60)
        }
        c.next()
        assert.ok(!c.use())
        assert.equal(JSON.stringify(c.doc),before)
    }
})

check("wrong proficiencies cannot trick the AI, a forced blast produces spirits hostile to their summoner",()=>{
    for (const [metal,n] of kinds.slice(1)) {
        const c=group(metal,{valid:false})
        const {actor,state,sim}=c
        actor.concentration={id:"old"}
        assert.equal(srdActionScore(c),0)
        assert.ok(c.use())
        assert.equal(c.party().length,2*n)
        assert.equal(actor.concentration.id,"old")
        const other=owner([])
        other.position={x:0,y:1}
        other.currentHP=1
        other.id="second"
        state.combatants.push(other)
        const [t]=c.party()
        for (const t of c.party()) {
            assert.ok(t.srdUncontrolled && !t.srdCommand)
            assert.equal(t.team,"enemy")
            assert.equal(t.beforeLoss.team,"party")
            assert.equal(t.beforeLoss.turns,0)
        }
        t.position={x:1,y:0}
        const attack=t.actions.find(a=>a.type==="attack")
        assert.ok(sim.chooseTargets(state,t,attack)[0]===actor)
        assert.ok(sim.chooseMovementTarget(state,t,attack)===actor)
        const e=t.srdEffects.find(e=>e.key===horn(metal))
        e.remaining=1
        c.next()
        srdEvent({...c,actor:t},"end")
        assert.ok(t.dead && t.excluded)
    }
    assert.ok(srdActionScore(group("silver",{valid:false}))>0)
    assert.ok(srdActionScore(group("iron",{prof:new Set(["all"])}))>0)
    assert.equal(srdActionScore(group("iron",{prof:["sim"]})),0)
})

check("the horn cannot be blown in silence or with no free space, but a small room admits a partial group",()=>{
    const c=group("silver",{scene:{width:500,height:100,x:4}})
    c.actor.srdSilenced=true
    assert.ok(!c.use())
    assert.equal(c.rolls(),0)
    delete c.actor.srdSilenced
    assert.ok(c.use())
    assert.equal(c.party().length,3)
    assert.equal(c.rolls(),2)
    assert.equal(new Set(c.party().map(t=>t.position.x)).size,3)
    assert.ok(c.party().every(t=>c.state.world.canPlace(t,t.position,c.state.combatants)))
    const full=group("silver",{scene:{width:200,height:100,x:1}})
    assert.ok(!full.use())
    assert.ok(!full.rolls() && full.actor.actionSlotsRemaining===1)
    const doc=prepared(horn("silver"))
    Object.values(doc.system.activities)[0].damage.parts[0].number=999
    assert.ok(!devices(owner([doc])).some(a=>a.srd?.key===horn("silver")))
})

check("Reckless grants the berserker advantage only on its turn, and to attackers until its following turn",async()=>{
    const c=group("silver")
    assert.ok(c.use())
    const {foe,sim,state,roller,roundStats}=c
    const [t]=c.party(),axe=t.actions.find(a=>a.type==="attack")
    t.position={x:1,y:0}
    const modes=[]
    const roll=roller.d20Result.bind(roller)
    roller.d20Result=mode=>{modes.push(!!mode?.advantage);return roll(mode)}
    c.next()
    c.turn(t)
    assert.ok(t.activeEffects.some(e=>e.kind==="reckless-attack"))
    assert.ok(modes[0])
    assert.ok(t.actionUses.Reckless===1)
    state.turn={actor:foe,sim,state,roller,roundStats}
    modes.length=0
    sim.resolveAttackDamage(state,t,foe,axe,roller,roundStats,{...axe,opportunity:true})
    assert.equal(modes[0],false)
    modes.length=0
    sim.resolveAttackDamage(state,foe,t,foe.actions.find(a=>a.type==="attack"),roller,roundStats)
    assert.equal(modes[0],true)
    sim.refreshStartOfTurnDefenses(t)
    assert.ok(!t.activeEffects.some(e=>e.kind==="reckless-attack"))
})

check("a seeded series verifies metal, disposition, size and a single clock even for the largest group",()=>{
    const c=group("iron",{scene:{x:9}})
    const sim=new EncounterSimulator({combatants:c.state.combatants,scene:c.state.scene,options:{maxRounds:2,seed:"horn",useInitiative:false}})
    const inputs=expectedParticipants(sim)
    const result=sim.runOnce(1)
    assert.ok(validResult(result,2,inputs))
    assert.deepEqual(sim.runOnce(1),result)
    assert.ok(result.summons.length>=10 && result.summons.length<=25)
    const extra=structuredClone(result)
    extra.summons[1].turns=100
    assert.ok(!validResult(extra,2,inputs))
    const small=structuredClone(result)
    small.summons.pop()
    for(const t of small.summons) t.summonSize--
    assert.ok(!validResult(small,2,inputs))
    const [first]=result.summons
    first.beforeLoss={team:"party",turns:0,damageDealt:0,damageTaken:0,healingDone:0}
    first.team="enemy"
    result.enemies.push(result.summons.shift())
    assert.ok(!validResult(result,2,inputs))
})
