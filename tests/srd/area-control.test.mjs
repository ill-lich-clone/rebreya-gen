import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"
import {srdTargets,srdActionScore,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {selectTargets} from "../../scripts/srd/targets.mjs"

function arena(key,points,meta) {
    const extra=points.slice(1).map(([x,y],i)=>fighter("probe-"+i,"enemy",[],{position:{x,y,levelId:"base"}}))
    const c=verticalScene(meta?[key,"font-of-magic",meta]:[key],{x:16,extra})
    if (meta) c.action=c.actor.actions.find(a=>a.srd?.key===key && a.srd.metamagic===meta)
    c.actor.position={x:12,y:6,levelId:"base"}
    c.actor.actionSlotsRemaining=1
    const subjects=[c.target,...extra]
    for (const [i,t] of subjects.entries()) {
        const [x,y,patch]=points[i]
        t.engaged=true
        t.position={x,y,levelId:"base"}
        t.saveBonuses.wis=0
        Object.assign(t,patch)
    }
    c.state.world.setTokens(c.state.combatants)
    return {...c,subjects}
}

const select=c=>selectTargets({...c,up:0},srdTargets(c))

for(const [key,immune] of [["hypnotic-pattern","charmed"],["fear","frightened"]]){
    test(key+" chooses a useful direction over protected targets without paying twice",()=>{
        const block={conditionImmunities:[immune]}
        const c=arena(key,[[16,6,block],[16,5,block],[8,6]])
        const {actor,subjects:[a,b,t]}=c
        const slots=actor.spellSlots[3].value
        assert.deepEqual(select(c).map(x=>x.id),[t.id])
        assert.ok(srdActionScore(c)>0)
        assert.ok(resolveSrdAction(c))
        assert.ok(!has(a,immune) && !has(b,immune) && has(t,immune))
        assert.equal(actor.spellSlots[3].value,slots-1)
        assert.ok(actor.concentration?.id)
    })

    test(key+" ignores a crowd that is much more likely to resist, even if unseen units are present",()=>{
        const strong={saveBonuses:{wis:15}}
        const c=arena(key,[[16,6,strong],[16,5,strong],[16,7,{hidden:true}],[8,6]])
        assert.deepEqual(select(c).map(t=>t.id),[c.subjects[3].id])
        const baseline=srdActionScore(c)
        c.subjects[2].position.x=8
        c.state.world.setTokens(c.state.combatants)
        assert.equal(srdActionScore(c),baseline)
        assert.ok(resolveSrdAction(c))
        assert.ok(has(c.subjects[2],immune))
        assert.ok(has(c.subjects[3],immune))
    })
}

test("blinded, already affected, immune and warded enemies alone do not consume Hypnotic Pattern",()=>{
    for(const patch of [{conditions:[{id:"blinded"}]},{conditionImmunities:["charmed"]},
        {conditionImmunities:["incapacitated"]},{srdEffects:[{key:"mind-blank"}]},
        {srdEffects:[{key:"hypnotic-pattern"}]}]){
        const c=arena("hypnotic-pattern",[[17,5,patch]])
        const initial=c.actor.spellSlots[3].value
        assert.equal(srdActionScore(c),0)
        assert.ok(!resolveSrdAction(c))
        assert.equal(c.actor.spellSlots[3].value,initial)
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
})

test("Slow chooses the best six known foes and leaves allies and bystanders alone",()=>{
    const points=[[16,3,{team:"neutral"}],[16,4,{hidden:true}],[16,5,{engaged:false}],[16,6,{team:"party"}],
        [16,7,{srdEffects:[{key:"slow"}]}],[16,8,{saveBonuses:{wis:12}}],
        ...Array.from({length:6},(_,i)=>[17,3+i])]
    const c=arena("slow",points)
    const choices=select(c)
    assert.deepEqual(choices.map(t=>t.id),c.subjects.slice(-6).map(t=>t.id))
    assert.ok(resolveSrdAction(c))
    assert.ok(c.subjects.slice(-6).every(t=>effect(t,"slow") && t.srdSlowed))
    assert.ok(c.subjects.slice(0,6).every(t=>!t.srdSlowed))
    assert.equal(c.subjects[0].team,"neutral")
    assert.equal(c.subjects[2].engaged,false)
})

test("a seventh enemy does not inflate a Slow cube, and allied bodies cost no selective targets",()=>{
    const weaker=Array.from({length:7},(_,i)=>[20,3+i,{saveBonuses:{wis:1}}])
    const stronger=Array.from({length:6},(_,i)=>[3,3+i])
    const c=arena("slow",[...weaker,...stronger,[3,9,{team:"party"}]])
    const known=new Set(),original=c.sim.saveRollMode.bind(c.sim)
    c.sim.saveRollMode=(t,...args)=>{
        assert.ok(!known.has(t.id),t.id)
        known.add(t.id)
        return original(t,...args)
    }
    assert.deepEqual(select(c).map(t=>t.id),c.subjects.slice(7,13).map(t=>t.id))
    assert.equal(known.size,13)
})

test("a group that cannot fail its saves costs neither slot nor action",()=>{
    const c=arena("slow",[[18,5,{saveBonuses:{wis:30}}]])
    assert.equal(srdActionScore(c),0)
    const before=c.actor.spellSlots[3].value
    assert.equal(resolveSrdAction(c),false)
    assert.equal(c.actor.spellSlots[3].value,before)
    assert.equal(c.actor.actionSlotsRemaining,1)
})

test("Heightened Spell ignores the blinded bystander who never saves against Hypnotic Pattern",()=>{
    const c=arena("hypnotic-pattern",[[16,5,{conditions:[{id:"blinded"}]}],[16,6]],"heightened-spell")
    const modes=[]
    c.roller.d20=mode=>{modes.push(!!mode.disadvantage);return 7}
    const initial=c.actor.pools["uses:font-of-magic"]
    assert.ok(srdActionScore(c)>0)
    assert.ok(resolveSrdAction(c))
    assert.deepEqual(modes,[true])
    assert.equal(c.actor.pools["uses:font-of-magic"],initial-3)
    assert.ok(!has(c.target,"charmed") && has(c.subjects[1],"charmed"))
})

test("a chosen Heightened target with no pattern save costs no points or action",()=>{
    const c=arena("hypnotic-pattern",[[16,5,{conditions:[{id:"blinded"}]}],[16,6]],"heightened-spell")
    c.action.srd.savingTargetId=c.target.id
    const initial=c.actor.pools["uses:font-of-magic"]
    assert.equal(srdActionScore(c),0)
    assert.equal(resolveSrdAction(c),false)
    assert.equal(c.actor.pools["uses:font-of-magic"],initial)
    assert.equal(c.actor.actionSlotsRemaining,1)
})

test("Careful Spell compares the protected group with a lone enemy before choosing a cube",()=>{
    const c=arena("hypnotic-pattern",[[16,5],[16,6],[16,7,{team:"party"}],[8,6]],"careful-spell")
    const [a,b,ally,other]=c.subjects
    const initial=c.actor.pools["uses:font-of-magic"]
    assert.ok(srdActionScore(c)>0)
    assert.deepEqual(select(c).map(t=>t.id),[a.id,b.id,ally.id])
    assert.ok(resolveSrdAction(c))
    assert.ok(has(a,"charmed") && has(b,"charmed"))
    assert.ok(!has(ally,"charmed") && !has(other,"charmed"))
    assert.equal(c.actor.pools["uses:font-of-magic"],initial-1)
})

test("Careful placement respects its Charisma limit and explicit recipients",()=>{
    const c=arena("hypnotic-pattern",[[16,5],[16,6],[17,5,{team:"party",currentHP:1}],
        [17,6,{team:"party"}],[8,5],[8,6,{team:"party"}]],"careful-spell")
    const [a,b,ally,extra,other,covered]=c.subjects
    c.actor.abilityMods.cha=1
    assert.deepEqual(select(c).map(t=>t.id),[other.id,covered.id])
    c.actor.abilityMods.cha=2
    assert.deepEqual(select(c).map(t=>t.id),[a.id,b.id,ally.id,extra.id])
    c.action.srd.protectIds=[covered.id]
    assert.deepEqual(select(c).map(t=>t.id),[other.id,covered.id])
})

test("a spell frame points inside the actual area without computing a second placement",()=>{
    for (const key of ["hypnotic-pattern","fireball","call-lightning","shatter","slow"]){
        const run=record=>{
            const trio=[2,3,4].map((y,i)=>fighter("group"+i,"enemy",[],{position:{x:12,y,elevation:0,levelId:"base"}}))
            const c=verticalScene([key],{x:2,extra:trio})
            const {actor,target,sim,state,action,roller,roundStats}=c
            target.currentHP=1
            state.options.showDebugRun=record
            assert.equal(srdTargets(c)[0],target)
            let decisions=0,placed
            const decide=sim.chooseTargets.bind(sim)
            sim.chooseTargets=(...args)=>{
                decisions++
                placed=decide(...args)
                return placed
            }
            assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
            const selected=placed.map(t=>t.id)
            assert.ok(!selected.includes(target.id) && selected.length===3,key)
            if (record){
                const frames=state.events.filter(e=>e.type==="action" && e.actorId===actor.id)
                assert.equal(frames.length,1)
                assert.ok(selected.includes(frames[0].targetId),key)
            }
            assert.equal(target.currentHP,1)
            return {decisions,selected,hp:trio.map(t=>t.currentHP),resources:actor.resourcesUsed}
        }
        assert.deepEqual(run(true),run(false),key)
    }
})
