import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {resolveSrdAction,srdActionScore,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {detach,has,rememberAuras} from "../../scripts/srd/core.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"

const dragon="Adult Red Dragon", key="frightful-presence"
const adapt=d=>FoundryActorAdapter.fromActor(d,{team:"enemy"})
const pick=a=>a.actions.find(t=>t.srd?.key===key)
const force=(c,n)=>c.roller.d20Result=()=>({value:n,rolls:[n],mode:"normal"})
const hasFear=t=>has(t,"frightened")
const phases=(c,who=c.target)=>{
    const next={...c,actor:who}
    srdEvent(next,"start")
    srdEvent(next,"end")
}
const single=async(extra=[])=>{
    const c=await encounter(dragon,"Frightful Presence",extra)
    c.actor.actionSlotsRemaining=1
    assert.ok(c.action && c.action.srd?.key===key)
    return c
}

check("all 21 original multiattacks begin with one presence saving throw, while each strike and the single price are kept",async()=>{
    const {monsters}=await readPacks(["monsters"])
    const entries=monsters.filter(d=>d.items.some(i=>i.system.identifier===key))
    assert.equal(entries.length,21)
    for(const d of entries) {
        const c=await encounter(d.name,"Multiattack")
        const {action,actor,target}=c, fear=pick(actor)
        assert.ok(fear?.executable && !fear.disabled,d.name)
        assert.equal(fear.saveAbility,"wis")
        assert.equal(fear.saveDC,8+actor.proficiencyBonus+actor.abilityMods.cha,d.name)
        assert.equal(fear.range,120)
        assert.equal(fear.actionSlot,"action")
        assert.equal(fear.costs.length,0)
        assert.equal(srdActionScore({...c,action:fear}),0)
        actor.actionSlotsRemaining=2
        const n=d.name==="Tarrasque"?5:3
        assert.equal(action.attacks.length,n)
        c.attack(2,...Array(n).fill(1))
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(actor.actionUses[fear.name],1,d.name)
        assert.equal(actor.actionUses[action.name],1)
        assert.equal(actor.resourcesUsed,0)
        assert.equal(c.modes.length,n+1,d.name)
        assert.ok("autoFail" in c.modes[0] && "criticalOnHit" in c.modes[1])
        assert.ok(hasFear(target))
        assert.equal(target.currentHP,120)
        assert.equal(target.conditions.find(c=>c.id==="frightened").sourceActionId,fear.id)
        assert.equal(target.conditions.find(c=>c.id==="frightened").sourceCombatantId,actor.id)
    }
})

check("standalone presence reaches aware enemies, respects distance, immunity, involvement and party, then expires",async()=>{
    const ally=fighter("a","enemy"), immune=fighter("immune","party",[],{conditionImmunities:["frightened"]})
    const bystander=fighter("wait","party",[],{engaged:false})
    const other=fighter("other","party"), away=fighter("far","party",[],{position:{x:40,y:1}})
    const blind=fighter("absent","party",[],{srdIsolated:true})
    blind.srdIsolated=true
    bystander.engaged=false
    const c=await single([ally,other,bystander,immune,away,blind])
    const {actor,target,action,state}=c
    actor.position={x:1,y:1}
    target.position={x:20,y:1}
    other.position={x:21,y:1}
    for(const a of [bystander,immune,blind]) a.position={x:20,y:4}
    assert.deepEqual(srdTargets(c).map(t=>t.id).sort(),[target.id,other.id].sort())
    assert.ok(srdActionScore(c)>0)
    assert.ok(resolveSrdAction(c))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.actionUses[action.name],1)
    assert.ok(hasFear(target) && hasFear(other))
    for(const t of [ally,immune,away,bystander,blind])assert.ok(!hasFear(t))
    assert.equal(bystander.engaged,false)
    assert.equal(srdTargets(c).length,0)
    assert.ok(!resolveSrdAction(c))
    assert.equal(actor.actionUses[action.name],1)
    for(let turn=0;turn<9;turn++)phases(c)
    assert.ok(hasFear(target))
    phases(c)
    assert.ok(!hasFear(target) && hasFear(other))
    assert.ok(!srdTargets(c).includes(target))
    state.round+=14400
    assert.ok(srdTargets(c).includes(target))
})

check("fear and its immunity are independent for two dragons and two copies, suppression is not removal",async()=>{
    const other=await monster(dragon,{id:"other",position:{x:3,y:1}})
    const c=await single([other]),{target,actor}=c
    const second={...c,actor:other,action:pick(other)}
    assert.ok(resolveSrdAction(c))
    assert.ok(resolveSrdAction(second))
    const rows=target.srdEffects.filter(e=>e.key===key)
    assert.equal(rows.length,2)
    detach(c,rows.find(e=>e.actor===actor))
    assert.ok(hasFear(target))
    assert.ok(!srdTargets(c).includes(target))
    assert.ok(!srdTargets(second).includes(target))
    force(c,20)
    phases(c)
    assert.ok(!hasFear(target))
    assert.ok(!srdTargets(second).includes(target))
    const fresh=await single()
    force(fresh,20)
    assert.ok(resolveSrdAction(fresh))
    assert.ok(!hasFear(fresh.target))
    assert.ok(!srdTargets(fresh).includes(fresh.target))
    const immune=await single()
    immune.target.srd.features["aura-of-courage"]=true
    immune.state.auraSources=[immune.target]
    rememberAuras(immune.state,immune.target)
    assert.equal(srdTargets(immune).length,0)
})

check("a bite, reaction, legendary attack and breath never use the multiattack's presence",async()=>{
    for (const name of ["Bite","Tail Attack","Fire Breath: Exhale Fire"]) {
        const c=await encounter(dragon,name)
        assert.ok(c.action && pick(c.actor))
        c.attack(1)
        assert.ok(!hasFear(c.target))
        assert.equal(c.actor.actionUses[pick(c.actor).name],undefined)
    }
    const c=await encounter(dragon,"Multiattack")
    pick(c.actor).disabled=true
    c.attack(1,1,1)
    assert.equal(c.modes.length,3)
    assert.ok(!hasFear(c.target))
})

check("a real wall, GM hiding and lack of awareness prevent presence, loss of sight removes only disadvantage",async()=>{
    const raw=verticalScene([],{x:7})
    const t=raw.target,f=raw.actor
    Object.assign(t,await monster(dragon),{id:t.id,position:t.position,memory:t.memory,engaged:true})
    const c={...raw,actor:t,target:f,action:pick(t)}, {sim,state}=c
    assert.ok(c.action)
    f.hidden=true
    assert.equal(srdTargets(c).length,0)
    f.hidden=false
    f.conditions.push({id:"blinded"})
    assert.equal(srdTargets(c).length,0)
    f.memory.set(t.id,{position:{...t.position}})
    assert.ok(srdTargets(c).includes(f))
    f.conditions=[]
    const s=attack(30), chance=()=>sim.estimatedAttackChance(state,f,t,s,true,()=>false)
    const before=chance()
    assert.ok(resolveSrdAction(c))
    assert.ok(hasFear(f))
    assert.ok(chance()<before)
    assert.equal(checkMode(c,f,"str").disadvantage,true)
    assert.equal(sim.allowsApproach(f,t,{...f.position,x:f.position.x+1}),false)
    t.hidden=true
    assert.equal(chance(),before)
    assert.equal(checkMode(c,f,"str").disadvantage,false)
    assert.ok(hasFear(f))
    force(c,20)
    phases(c)
    assert.ok(!hasFear(f))
    const blocked=verticalScene([],{x:7,walls:[{id:"wall",c:[400,0,400,1500],move:20,sight:20,sound:20,light:20}]})
    const u=blocked.target
    Object.assign(u,await monster(dragon),{id:u.id,position:u.position,memory:u.memory,engaged:true})
    u.memory.set(blocked.actor.id,{position:blocked.actor.position})
    blocked.actor.memory.set(u.id,{position:u.position})
    assert.deepEqual(srdTargets({...blocked,actor:u,action:pick(u)}),[])
})

check("2014 presence respects a prepared DC, localized name and rejects forged, disabled or separately priced activities",async()=>{
    const d=await rawMonster(dragon)
    const feat=d=>d.items.find(i=>i.system.identifier===key)
    const activity=d=>Object.values(feat(d).system.activities)[0]
    feat(d).name="Ужасающее присутствие"
    activity(d).save.dc.value=23
    const before=structuredClone(d)
    assert.equal(pick(adapt(d))?.saveDC,23)
    assert.deepEqual(d,before)
    for (const patch of [
        n=>n.system.source.rules="2024",
        n=>n._stats.compendiumSource="Compendium.other.monsters.Actor."+n.id,
        n=>feat(n).system.source.rules="2024",
        n=>feat(n)._stats.compendiumSource="Compendium.other.monsters.Actor.X.Item.Y",
        n=>feat(n).id=feat(n)._id="someOtherItem",
        n=>activity(n).disabled=true,
        n=>activity(n).activation.type="bonus",
        n=>activity(n).consumption.targets.push({type:"itemUses",value:"2"}),
        n=>activity(n).damage.parts.push({number:1,denomination:8,types:["cold"]}),
        n=>feat(n).system.uses.max=1
    ]){
        const test=structuredClone(d)
        patch(test)
        assert.ok(!pick(adapt(test)),String(patch))
    }
    const m=d.items.find(i=>i.system.identifier==="multiattack")
    m._stats.compendiumSource="Compendium.other.features.Item.A"
    assert.ok(!adapt(d).actions.find(a=>a.sourceId===m.id)?.srd?.presenceId)
})

check("only a visible Tarrasque gives disadvantage on the end save, not on the first roll",async()=>{
    for (const name of ["Tarrasque",dragon]) {
        const c=await encounter(name,"Frightful Presence")
        const {target,actor,roller}=c
        const modes=[]
        roller.d20Result=mode=>{modes.push(mode);return {value:2,rolls:[2],mode:"normal"}}
        target.srd.features.brave=true
        assert.ok(resolveSrdAction(c))
        assert.ok(hasFear(target))
        phases(c)
        actor.hidden=true
        phases(c)
        assert.deepEqual(modes.map(m=>!!m.disadvantage),[false,name==="Tarrasque",false])
        assert.ok(modes.every(m=>m.advantage))
    }
})

check("Heroism and Calm Emotions suppress existing fear without reviving removed or expired effects",async()=>{
    for(const spell of ["heroism","calm-emotions"]) {
        for(const end of ["early","save","duration"]) {
            const caster=fighter("support","party",[spell],{position:{x:1,y:2}})
            const c=await single([caster])
            caster.srd.kind="humanoid"
            caster.conditionImmunities=["frightened"]
            const {target}=c
            assert.ok(resolveSrdAction(c))
            assert.ok(hasFear(target))
            const suppression={...c,actor:caster,action:caster.actions.find(a=>a.srd?.key===spell)}
            assert.ok(resolveSrdAction(suppression))
            const active=target.srdEffects.find(e=>e.key===spell)
            assert.ok(active,spell)
            assert.ok(!hasFear(target))
            if (spell==="heroism") {
                srdEvent({...c,actor:target},"start")
                assert.equal(target.tempHP,caster.srd.mod)
            }
            if (end==="save") {
                force(c,20)
                phases(c)
            } else if (end==="duration") {
                for(let i=0;i<10;i++)phases(c)
            }
            detach(suppression,active)
            assert.equal(hasFear(target),end==="early",spell+" "+end)
            if (end!=="early") {
                assert.ok(!target.srdEffects.some(e=>e.key===key))
                assert.ok(!srdTargets(c).includes(target))
            }
        }
    }
})

check("an unseen presence prevents voluntary steps toward remembered cells, not an unseen moving token",async()=>{
    for(const actual of [8,22]) for(const mode of ["remembered","empty","ended","no-memory"]) {
        const hidden=fighter("hidden","enemy",[],{position:{x:actual,y:2,elevation:0,levelId:"base"}})
        const c=verticalScene([],{x:4,extra:[hidden],walls:[{id:"stone",c:[500,0,500,1500],move:20,sight:20,sound:20}]})
        const {actor,state,roller,sim,roundStats}=c
        hidden.engaged=true
        assert.equal(state.world.canSee(actor,hidden),false)
        if (mode!=="ended") actor.conditions.push({id:"frightened",sourceCombatantId:hidden.id})
        if(mode!=="no-memory") actor.memory.set(hidden.id,{id:hidden.id,size:hidden.size,
            position:{...hidden.position,x:mode==="empty"?2:14}})
        actor.actions=[attack(5)]
        actor.movementSpent=0
        assert.ok(state.world.canSee(actor,c.target))
        sim.prepareMovementForAction(state,actor,actor.actions[0],roller,roundStats)
        if (mode==="remembered") {
            assert.equal(actor.position.x,1,mode)
            assert.equal(actor.movementSpent,0)
        } else assert.equal(actor.position.x,3,mode)
    }
})

check("a disabled original sequence cannot lend its presence; the independent action remains",async()=>{
    const doc=await rawMonster(dragon)
    const sequence=doc.items.find(i=>i.system.identifier==="multiattack")
    const activity=Object.values(sequence.system.activities)[0]
    const id=activity._id
    activity._id="replaced"
    assert.equal(adapt(doc).actions.some(a=>a.srd?.presenceId),false)
    activity._id=id
    activity.disabled=true
    const npc=adapt(doc)
    assert.ok(pick(npc)?.executable)
    assert.equal(npc.actions.some(a=>a.sourceId===sequence.id && a.executable && !a.disabled),false)
    assert.equal(npc.actions.some(a=>a.srd?.presenceId),false)
    sequence.system.activities.other={...activity,_id:"other",disabled:false,activation:{type:"bonus",value:1}}
    assert.ok(!adapt(doc).actions.some(a=>a.sourceId===sequence.id && a.tags.includes("multiattack")))
    sequence.system.activities={}
    assert.ok(!adapt(doc).actions.some(a=>a.sourceId===sequence.id && a.tags.includes("multiattack")))
})

check("Countercharm consumes no turn for a presence the entire group has already resisted",async()=>{
    const bard=fighter("bard","party",["countercharm"])
    const c=await single([bard])
    const turn={...c,actor:bard,action:bard.actions.find(a=>a.srd?.key==="countercharm")}
    assert.ok(srdActionScore(turn)>0)
    c.roller.d20=()=>20
    assert.ok(resolveSrdAction(c))
    assert.equal(srdTargets(c).length,0)
    assert.equal(srdActionScore(turn),0)
    c.state.srdPresenceImmunity.get(c.actor).delete(c.target)
    assert.ok(srdActionScore(turn)>0)
})
