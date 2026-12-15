import test from "node:test"
import assert from "node:assert/strict"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {has,effect,attach,detach,rememberAuras} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"

const charm="fey-charm",gaze="death-glare",horror="horrific-appearance"
const dryad=(props={})=>fey("dryad",charm,props)
const hag=(props={})=>fey("sea-hag",gaze,props)
function fey(name,key,props) {
    const c=power(name,key,props)
    const {state,actor,target,action}=c
    rememberAuras(state,actor)
    Object.assign(target.srd,{kind:"humanoid"})
    target.saveBonuses.wis=-30
    const phase=(phase,t=target,roller=dice(.35))=>srdEvent({...c,actor:t,roller},phase)
    return {...c,start:(...a)=>phase("start",...a),end:(...a)=>phase("end",...a),
        cast:(n=.5)=>!!action && c.use(n)}
}

test("dryad charms only a visible beast or humanoid in range, without changing sides or controlling a turn",()=>{
    const c=dryad()
    const {actor,action,target,state,sim}=c
    assert.ok(action && action.saveDC===14 && action.range===30 && action.saveAbility==="wis")
    assert.ok(c.score()>0)
    target.srd.kind="undead"
    assert.ok(!c.cast())
    target.srd.kind="beast"
    target.conditions.push({id:"blinded"})
    assert.ok(!c.cast())
    target.conditions=[]
    target.position.x=10
    assert.ok(!c.cast())
    target.position.x=5
    assert.ok(c.cast())
    assert.ok(has(target,"charmed") && !target.srdOrder && !target.srdControlled)
    assert.equal(effect(target,charm).remaining,14400)
    assert.equal(target.team,"enemy")
    assert.ok(!sim.canTarget(state,target,actor,attack()))
    assert.equal(actor.actionSlotsRemaining,0)
})

test("charm ends for a bonus action and never consumes a second action",()=>{
    const c=dryad()
    assert.ok(c.cast())
    const release=c.actor.actions.find(a=>a.srd?.key==="fey-charm-release")
    assert.ok(release && release.actionSlot==="bonus")
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,release,dice(.5),c.roundStats))
    assert.ok(!has(c.target,"charmed") && c.actor.bonusSpent && !c.actor.actions.includes(release))
    assert.equal(c.actor.actionSlotsRemaining,0)
})

test("harm by an ally allows a new save, with immunity only for that dryad and only after success",()=>{
    const ally=fighter("ally","party")
    ally.position={x:3,y:3,elevation:0,levelId:"base"}
    const c=dryad({extra:[ally]})
    const {sim,state,actor,target,roundStats}=c
    assert.ok(c.cast())
    const hurt=(source,action=attack())=>sim.applyDamage(state,source,target,action,1,roundStats,{roller:dice(.55)})
    target.saveBonuses.wis=30
    hurt(ally,{...attack(),environmental:true})
    assert.ok(has(target,"charmed"))
    hurt(target)
    assert.ok(has(target,"charmed"))
    hurt(ally)
    assert.ok(!has(target,"charmed"))
    c.next()
    target.saveBonuses.wis=-30
    assert.ok(!c.cast())
    state.round+=14400
    assert.ok(c.cast())
    actor.dead=true
    srdEvent({...c,roller:dice(.5)},"drop")
    assert.ok(!has(target,"charmed"))
})

test("a miss against the charmed creature is also a hostile act",()=>{
    const ally=fighter("other","party")
    ally.position={x:3,y:3,elevation:0,levelId:"base"}
    const c=dryad({extra:[ally]})
    assert.ok(c.cast())
    c.target.saveBonuses.wis=30
    c.target.AC=50
    c.sim.resolveAttackDamage(c.state,ally,c.target,attack(),dice(.3),c.roundStats)
    assert.ok(!has(c.target,"charmed"))
    assert.equal(c.target.currentHP,c.target.maxHP)
})

test("a successful save and a charm immunity keep the dryad from wasting actions",()=>{
    const c=dryad()
    c.target.conditionImmunities.push("charmed")
    assert.ok(!c.cast())
    c.target.conditionImmunities=[]
    c.target.saveBonuses.wis=30
    assert.ok(c.cast())
    c.next()
    c.target.saveBonuses.wis=-30
    assert.equal(c.score(),0)
    assert.ok(!c.cast() && !has(c.target,"charmed"))
    const second=dryad().actor
    second.id="second"
    second.position={...c.actor.position,y:4}
    c.state.combatants.push(second)
    c.state.world.setTokens(c.state.combatants)
    const a=second.actions.find(v=>v.srd?.key===charm)
    assert.ok(c.sim.resolveTurnAction(c.state,second,a,dice(.3),c.roundStats))
    assert.ok(effect(c.target,charm)?.actor===second)
})

test("one humanoid and three beasts are independent charm limits",()=>{
    const c=dryad()
    assert.ok(c.cast())
    for (let n=0;n<4;n++) {
        const t=fighter("beast"+n,"enemy")
        t.srd.kind="humanoid"
        t.saveBonuses.wis=-30
        t.engaged=true
        t.position={...c.target.position,y:n+3}
        c.state.combatants.push(t)
        c.state.world.setTokens(c.state.combatants)
        c.next()
        assert.ok(!c.cast())
        t.srd.kind="beast"
        assert.equal(c.cast(),n<3)
        assert.equal(has(t,"charmed"),n<3)
    }
    assert.equal(c.state.combatants.filter(t=>has(t,"charmed")).length,4)
    c.target.srdBanished=true
    c.end()
    assert.ok(!has(c.target,"charmed"))
})

test("horror applies only on the observer's turn, end save has disadvantage while the hag remains visible",()=>{
    const c=hag()
    const {target,action,actor}=c
    assert.ok(action && action.range===30 && action.saveDC===11)
    assert.ok(!c.cast() && c.score()===0)
    c.start()
    assert.ok(has(target,"frightened") && c.score()>0)
    const modes=[]
    const r=dice(.25)
    r.d20=mode=>{modes.push(!!mode.disadvantage);return 1}
    c.end(target,r)
    assert.ok(has(target,"frightened"))
    actor.invisible=true
    c.start()
    c.end(target,r)
    assert.deepEqual(modes,[true,false])
    assert.ok(!c.cast())
    target.saveBonuses.wis=50
    c.end()
    assert.ok(!has(target,"frightened"))
    target.saveBonuses.wis=-30
    actor.invisible=false
    c.start()
    assert.ok(!has(target,"frightened"))
})

test("horror respects sight, distance, type, immunity and includes the summoner's allies",()=>{
    const c=hag()
    const {target}=c
    target.srd.kind="beast"
    c.start()
    assert.ok(!has(target,"frightened"))
    target.srd.kind="humanoid"
    target.conditions=[{id:"blinded"}]
    c.start()
    assert.ok(!has(target,"frightened"))
    target.conditions=[]
    target.position.x=10
    c.start()
    assert.ok(!has(target,"frightened"))
    target.position.x=5
    target.team=c.actor.team
    target.srd.avertGaze=false
    c.start()
    assert.ok(has(target,"frightened"))
    detach(c,effect(target,horror))
    c.start()
    assert.ok(!has(target,"frightened"))
})

test("averting eyes affects only attacks against that hag until next turn, not surprise",()=>{
    const c=hag()
    const {target,actor}=c
    target.srd.avertGaze=true
    const rollMode=t=>{
        const mode={}
        srdEvent({...c,roller:dice(.5),actor:target},"attackMode",{target:t,action:attack(),mode})
        return !!mode.disadvantage
    }
    c.start()
    assert.ok(!has(target,"frightened") && rollMode(actor))
    assert.ok(!rollMode(fighter("other","party")))
    target.conditions.push({id:"surprised"})
    c.start()
    assert.ok(has(target,"frightened"))
})

test("Death Glare needs mutual sight, respects Death Ward and zero HP follows normal death-save settings",()=>{
    const c=hag()
    const {target,actor,state}=c
    actor.team="enemy"
    target.team="party"
    state.options.useDeathSaves=true
    target.conditions.push({id:"frightened",sourceCombatantId:"somebody"})
    target.conditions.push({id:"blinded"})
    assert.ok(!c.cast())
    target.conditions.pop()
    const ward=attach({...c,actor:target,action:{id:"ward",srd:{key:"death-ward"}}},target,{key:"death-ward"})
    assert.ok(c.cast() && ward.removed)
    assert.equal(target.currentHP,target.maxHP)
    c.next()
    assert.ok(c.cast())
    assert.ok(!target.dead && target.currentHP===0 && target.lifeState==="unstable")
    assert.equal(target.deathFailures,0)
})

test("a control spell by an ally allows exactly one new save even without damage",()=>{
    const ally=fighter("caster","party",["hold-person"])
    ally.position={x:3,y:3,elevation:0,levelId:"base"}
    const c=dryad({extra:[ally]})
    assert.ok(c.cast())
    const action=ally.actions.find(a=>a.srd?.key==="hold-person")
    ally.actionSlotsRemaining=1
    c.target.saveBonuses.wis=40
    const roller=dice(.4)
    let saves=0
    roller.d20=()=>{saves++;return 7}
    assert.ok(c.sim.resolveTurnAction(c.state,ally,action,roller,c.roundStats))
    assert.equal(saves,2)
    assert.ok(!has(c.target,"charmed"))
})

test("horror ends after ten turns, a successful initial save is remembered, and another hag is independent",()=>{
    const c=hag()
    c.start()
    c.end()
    for (let i=1;i<=9;i++) {
        c.start()
        assert.ok(has(c.target,"frightened"))
        c.end()
    }
    assert.ok(!has(c.target,"frightened"))
    const second=hag()
    second.target.saveBonuses.wis=20
    second.start()
    second.target.saveBonuses.wis=-30
    second.target.srd.avertGaze=false
    second.start()
    assert.ok(!has(second.target,"frightened"))
    c.actor.id="other"
    second.state.combatants.push(c.actor)
    rememberAuras(second.state,c.actor)
    second.start()
    assert.ok(effect(second.target,horror)?.actor===c.actor)
})

test("the actual spell creates a sudden threat and dismissal clears the hag or dryad's effects",async()=>{
    const {prepare}=await import("./summon-fixture.mjs")
    for(const profile of ["sea-hag","dryad"]) {
        const c=prepare("conjure-woodland-beings",{scene:{x:8},profile,count:1,slot:4})
        const {actor,state,target,sim,roundStats}=c
        assert.ok(c.cast())
        const [source]=c.party()
        target.saveBonuses.wis=-40
        if (profile==="sea-hag") {
            target.srd.avertGaze=true
            assert.ok(state.srdHags.has(source))
            srdEvent({...c,actor:target,roller:dice(.4)},"start")
            assert.ok(has(target,"frightened"))
        } else {
            source.actionSlotsRemaining=1
            const ability=source.actions.find(a=>a.srd?.key===charm)
            assert.ok(sim.resolveTurnAction(state,source,ability,dice(.4),roundStats))
            assert.ok(has(target,"charmed"))
        }
        sim.endConcentration(state,actor)
        assert.ok(source.excluded && !state.srdHags?.size)
        assert.ok(!has(target,"frightened") && !has(target,"charmed"))
    }
})

test("a full uncontrolled choice favors the gaze on a frightened enemy",()=>{
    const c=hag()
    c.start()
    assert.ok(has(c.target,"frightened"))
    c.sim.runTurn(c.state,c.actor,dice(.3),c.roundStats)
    assert.equal(c.actor.actionUses[c.action.name],1)
    assert.ok(c.target.currentHP===0)
})

for (const [name,expected] of [["sacred-flame",2],["acid-arrow",1],["monster-web",1]]) {
    test("one hostile act allows one charm save even without damage or after a partial miss — "+name,()=>{
        const ally=name==="monster-web" ? power("giant-spider",name).actor : fighter("other","party",[name])
        ally.id="attacker"
        ally.position={x:3,y:3,elevation:0,levelId:"base"}
        const c=dryad({extra:[ally]})
        assert.ok(c.cast())
        const ability=ally.actions.find(a=>a.srd?.key===name)
        const {target}=c
        target.AC=name==="monster-web"?1:60
        target.saveBonuses.dex=30
        target.saveBonuses.wis=-30
        const roller=dice(.5)
        let saves=0
        roller.d20=()=>{saves++;return 10}
        ally.actionSlotsRemaining=1
        assert.ok(c.sim.resolveTurnAction(c.state,ally,ability,roller,c.roundStats))
        if (name==="monster-web") assert.ok(has(target,"restrained"))
        assert.equal(target.currentHP<target.maxHP,name==="acid-arrow")
        assert.equal(saves,expected)
        assert.ok(has(target,"charmed"))
    })
}
