import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {rawMonster,monster} from "./monster-fixture.mjs"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"

const ally=()=>fighter("flanker","enemy",[],{position:{x:1,y:2}})
const map=d=>FoundryActorAdapter.fromActor(d,{team:"enemy"})
const card=(d,key="sneak-attack")=>d.items.find(i=>i.system.identifier===key)
const pool="uses:jdlkJyxonR6N7bjE"
function hit(c,mode={}) {
    const {action,target}=c
    return srdEvent(c,"attack",{target,action,attackPart:action.attacks[0],...mode})
}

check("a spy pays for the first qualifying hit, never a miss or the second hit of multiattack",async()=>{
    const c=await encounter("Spy","Multiattack",[ally()])
    const {actor,state,target,roller,sim,roundStats}=c
    assert.equal(c.attack(1,1),0)
    assert.equal(actor.pools[pool],1)
    assert.equal(c.attack(1,17),8)
    assert.equal(actor.pools[pool],0)
    assert.equal(actor.resourceUses[pool],1)
    assert.equal(c.attack(17,17),8)
    assert.equal(actor.resourcesUsed,1)
    assert.ok(!actor.actions.some(a=>a.sourceId==="jdlkJyxonR6N7bjE"))
    srdEvent(c,"start")
    assert.equal(actor.pools[pool],1)
    assert.equal(c.attack(17,17),12)
    assert.equal(actor.resourceUses[pool],2)
    const before=target.currentHP
    srdEvent({...c,actor:target},"start")
    roller.d20Result=()=>({value:16,rolls:[16],mode:"normal"})
    sim.resolveOpportunityAttacks(state,target,target.position,{x:0,y:1},roller,roundStats)
    assert.equal(actor.reactionAvailable,false)
    assert.equal(before-target.currentHP,8)
    assert.equal(actor.resourceUses[pool],3)
    assert.equal(actor.pools[pool],0)
    assert.equal(hit(c,{advantage:true}).length,0)
})

check("2014 allied hit damage follows the weapon hit and crit, resistance and poison remain separate",async()=>{
    for(const [name,weapon,base,critical,type] of [
        ["Spy","Shortsword",8,14,"piercing"],
        ["Assassin","Shortsword",13,23,"piercing"],
        ["Hobgoblin","Longsword",7,13,"slashing"]
    ]) {
        const c=await encounter(name,weapon,[ally()])
        c.target.immunities=["poison"]
        assert.equal(c.attack(17),base,name)
        c.state.srdTurn++
        assert.equal(c.attack(20),critical,name)
        c.state.srdTurn++
        c.target.resistances=[type]
        assert.equal(c.attack(17),Math.floor(base/2),name)
        assert.equal(c.actor.resourcesUsed,3)
    }
})

check("NPC sneak attack needs advantage or an active ally and no disadvantage, martial advantage needs the ally",async()=>{
    for(const [name,weapon,sneak] of [["Spy","Hand Crossbow",true],["Assassin","Light Crossbow",true],["Hobgoblin","Longbow",false]]){
        const a=ally(),c=await encounter(name,weapon,[a])
        for(const delta of [{dead:true},{currentHP:0},{team:"party"},{team:"neutral"},{engaged:false},
            {srdIsolated:true},{srdUncontrolled:true},{conditions:[{id:"incapacitated"}]},{position:{x:1,y:3}}]){
            const snapshot={...a}
            Object.assign(a,delta)
            assert.deepEqual(hit(c),[],name+JSON.stringify(delta))
            for (const key of Object.keys(delta)) {
                if (Object.hasOwn(snapshot,key)) a[key]=snapshot[key]
                else delete a[key]
            }
        }
        c.state.world={lineOfEffect:()=>false,distance:()=>5}
        assert.deepEqual(hit(c),[])
        c.state.world=null
        const action={type:"attack",tags:["melee","msak","spell"],attacks:[{tags:["spell"]}]}
        assert.deepEqual(hit({...c,action},{advantage:true}),[])
        assert.equal(c.actor.resourcesUsed,0)
        assert.equal(hit(c,{disadvantage:true}).length,sneak?0:1)
        c.state.srdTurn++
        a.engaged=false
        assert.equal(hit(c,{advantage:true}).length,sneak?1:0)
        c.state.srdTurn++
        a.engaged=true
        assert.deepEqual(hit(c),[{formula:name==="Assassin"?"4d6":"2d6",type:"piercing"}])
    }
})

check("source, activation and recovery are required, authored dice and depleted use stay local",async()=>{
    const raw=await rawMonster("Spy")
    const i=card(raw)
    i.name="Скрытая атака"
    const activity=Object.values(i.system.activities)[0]
    activity.damage.parts[0].number=3
    i.system.uses.spent=1
    const source=structuredClone(raw)
    const c=await encounter("Spy","Shortsword",[ally()])
    const a=map(raw),b=map(raw)
    assert.deepEqual(hit({...c,actor:a}),[])
    srdEvent({...c,actor:a},"start")
    assert.equal(a.pools[pool],1)
    assert.deepEqual(hit({...c,actor:a}),[{formula:"3d6",type:"piercing"}])
    assert.equal(b.pools[pool],0)
    assert.equal(b.resourcesUsed,0)
    assert.deepEqual(raw,source)
    for(const set of [
        n=>n.system.source.rules="2024",
        n=>n._stats.compendiumSource="Compendium.forged.monsters.Actor."+n.id,
        (_,i)=>i._id=i.id="other",
        (_,i)=>i.system.identifier="homebrew",
        (_,i)=>i._stats.compendiumSource="Compendium.other.monsterfeatures.Item.9uKShqfuA73duQsT",
        (_,i)=>i.system.source.rules="2024",
        (_,i)=>i.system.uses.recovery[0].period="lr",
        (_,i)=>i.system.uses.max="2",
        (_,i,t)=>t.disabled=true,
        (_,i,t)=>t.activation.type="action",
        (_,i,t)=>t.consumption.targets[0].value="2",
        (_,i,t)=>t.consumption.targets[0].target="other",
        (_,i,t)=>t.consumption.targets.push({type:"itemUses",target:"other",value:"1"})
    ]){
        const doc=structuredClone(raw),i=card(doc)
        i.system.uses.spent=0
        set(doc,i,Object.values(i.system.activities)[0])
        assert.deepEqual(hit({...c,actor:map(doc)}),[],String(set))
    }
})

check("the spy can dash, disengage or hide once using Cunning Action",async()=>{
    for(const disengage of [false,true]) {
        const spy=await monster("Spy")
        const {sim}=await encounter("Guard","Spear")
        assert.ok(sim.bonusMovement(spy,disengage))
        assert.equal(spy.bonusSpent,true)
        assert.ok(!spy.turnActionSpent)
        assert.equal(!!spy.disengaged,disengage)
        assert.ok(!sim.bonusMovement(spy,!disengage))
    }
    const c=verticalScene([],{globalLight:false,x:7})
    const s=c.target
    Object.assign(s,await monster("Spy"),{id:s.id,position:s.position,engaged:true})
    c.roller.d20=()=>19
    assert.ok(c.sim.tryHide(c.state,s,c.roller))
    assert.ok(s.bonusSpent && !s.turnActionSpent)
    assert.ok(!c.sim.bonusMovement(s))
    for(const patch of [
        d=>d.system.source.rules="2024",
        d=>d._stats.compendiumSource="Compendium.other.monsters.Actor."+d.id,
        (_,i)=>i.system.uses.max="2",
        (_,i,a)=>a.disabled=true,
        (_,i)=>i._stats.compendiumSource="Compendium.other.monsterfeatures.Item.J36uxDWfbkflPV7k",
        (_,i,a)=>a.activation.type="action",
        (_,i,a)=>a.consumption.targets.push({type:"itemUses",value:"1"})
    ]){
        const d=await rawMonster("Spy"),i=card(d,"cunning-action")
        patch(d,i,Object.values(i.system.activities)[0])
        assert.equal(c.sim.bonusMovement(map(d)),false,String(patch))
    }
})
