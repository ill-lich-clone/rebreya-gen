import { test } from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { srdEvent, srdActionScore } from "../../scripts/srd/effects.mjs"
import { effect } from "../../scripts/srd/core.mjs"
import { setup,fighter } from "./duel.mjs"
const fey={type:"feat",id:"fey",name:"Происхождение",_stats:{compendiumSource:"Compendium.dnd5e.races.Item.cnTbpPPeGW7vGjOV"},system:{identifier:"custom"}}
function battle(manual,extras=[]) {
    const ctx=setup(["sleep"],[],extras)
    if(manual) {
        ctx.action=new CombatActionModel({id:"sleep-device",name:"Отдых",type:"damage",
            tags:["sleep","spell"],damageFormula:"10",range:90,targetCount:20})
        ctx.actor.actions=[ctx.action]
    }
    ctx.target.currentHP=10
    const {sim,state,actor,action,roller,roundStats}=ctx
    ctx.cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    return ctx
}
for (const manual of [true,false]) {
    const label=manual?"tagged sleep":"2014 sleep"
    test(label+" does not remove life or HP and ends on damage, even when a different caster caused unconsciousness",()=>{
        const ctx=battle(manual)
        const {target,actor,sim,state,roller,roundStats}=ctx
        assert.ok(ctx.cast())
        assert.equal(target.currentHP,10)
        assert.equal(target.dead,false)
        assert.equal(sim.canAct(target),false)
        assert.ok(effect(target,"sleep"))
        assert.equal(state.srdWakeable.size,1)
        target.conditions.push({id:"unconscious",sourceActionId:"other",sourceCombatantId:"other"})
        sim.applyDamage(state,actor,target,{type:"damage",name:"Tick"},1,roundStats,{roller})
        assert.equal(target.currentHP,9)
        assert.deepEqual(target.conditions.map(c=>c.sourceActionId),["other"])
        assert.equal(state.srdWakeable.size,0)
    })
    test(label+" skips immune creatures and expires on time",()=>{
        const elf=fighter("elf","enemy",[fey]),dead=fighter("undead","enemy"),charm=fighter("immune","enemy")
        const ctx=battle(manual,[elf,dead,charm])
        elf.currentHP=dead.currentHP=charm.currentHP=2
        dead.srd.kind="undead"
        charm.conditionImmunities=["charmed"]
        assert.ok(ctx.cast())
        for(const t of [elf,dead,charm]) {
            assert.equal(t.currentHP,2)
            assert.ok(ctx.sim.canAct(t))
        }
        assert.ok(effect(ctx.target,"sleep"))
        for(let i=1;i<=10;i++){
            srdEvent(ctx,"start")
            srdEvent(ctx,"end")
            assert.equal(ctx.sim.canAct(ctx.target),i===10,String(i))
        }
    })
}
test("magic sleep without an eligible target is not chosen, and predicted budget respects aggregate HP",()=>{
    const ctx=battle(false)
    ctx.target.conditionImmunities=["charmed"]
    assert.equal(srdActionScore(ctx),0)
    ctx.target.conditionImmunities=[]
    ctx.target.currentHP=50
    assert.equal(srdActionScore(ctx),0)
    ctx.target.currentHP=5
    assert.ok(srdActionScore(ctx)>0)
})
test("Fey Ancestry recognizes source and charm component, not the display name",()=>{
    const ctx=setup(["hypnotic-pattern","modify-memory","charm-person","fear"],[fey])
    for(const action of ctx.actor.actions) {
        const mode={}
        srdEvent({...ctx,actor:ctx.target},"saveMode",{mode,action,ability:"wis",caster:ctx.actor})
        assert.equal(!!mode.advantage,action.srd.key!=="fear",action.srd.key)
    }
    const fake=fighter("fake","enemy",[{...fey,_stats:{},system:{identifier:"fey-ancestry"}}])
    const mode={}
    srdEvent({...ctx,actor:fake},"saveMode",{mode,action:ctx.action,ability:"wis",caster:ctx.actor})
    assert.ok(!mode.advantage)
})

for(const key of ["sleep","eyebite"])test(key+" only persists after a fall that dealt no damage",()=>{
    for(const height of [20,5]){
        const c=key==="sleep"?battle(false):setup(["eyebite"])
        const {actor,target,sim,state,action,roller,roundStats}=c
        actor.actionSlotsRemaining=1
        target.flying=true
        target.movement.fly=40
        target.position.elevation=height
        state.roller=roller
        const hp=target.currentHP
        assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
        assert.equal(target.position.elevation,0)
        assert.equal(target.currentHP<hp,height>5)
        assert.equal(target.conditions.some(t=>t.id==="unconscious"),height===5)
        assert.equal(!!effect(target,key),height===5)
        assert.equal(!!state.srdWakeable?.size,height===5)
        if(key==="eyebite") {
            assert.ok(actor.concentration && effect(actor,key)?.follow)
            assert.equal(effect(actor,key).bound?.size ?? 0,height===5?1:0)
        }
    }
})
