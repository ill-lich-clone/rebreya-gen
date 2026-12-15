import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {fighter} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {save} from "../../scripts/srd/core.mjs"

check("pack tactics needs another active ally within 5 ft of the target and a clear path",async()=>{
    const ally=fighter("friend","enemy",[],{position:{x:1,y:2}})
    const c=await encounter("Wolf","Bite",[ally])
    const predict=()=>c.sim.estimatedAttackChance(c.state,c.actor,c.target,c.action,false)
    const actual=()=>{c.attack(1);return c.modes.at(-1).advantage}
    assert.equal(predict(),.84)
    assert.equal(actual(),true)
    ally.conditions.push({id:"incapacitated"})
    assert.equal(actual(),false)
    assert.equal(predict(),.6)
    ally.conditions=[]
    ally.engaged=false
    assert.equal(actual(),false)
    ally.engaged=true
    ally.position={x:3,y:1}
    assert.equal(actual(),false)
    ally.position={x:1,y:2}
    c.state.world={lineOfEffect:()=>false,distance:()=>5}
    assert.equal(predict(),.6)
    c.state.world=null
    c.state.options.useAdvantage=false
    assert.equal(actual(),false)
    assert.equal(predict(),.6)
})
check("2014 sources and IDs drive pack tactics independently from the displayed name",async()=>{
    const doc=await rawMonster("Wolf")
    const feat=doc.items.find(i=>i.system.identifier==="pack-tactics")
    feat.name="Особенность"
    const asActor=()=>FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    assert.ok(asActor().srd.monster?.packTactics)
    feat.system.source.rules="2024"
    assert.ok(!asActor().srd.monster?.packTactics)
    feat.name="Pack Tactics"
    feat.system.source.rules="2014"
    feat.system.identifier="custom"
    assert.ok(!asActor().srd.monster?.packTactics)
})
check("magic resistance applies to spells and magical effects, not venom or ordinary hazards",async()=>{
    const c=await encounter("Imp","Sting")
    const mode=action=>{
        let result
        c.roller.d20=m=>{result=m;return 14}
        save({...c,actor:c.target,action},c.actor,"con",12)
        return !!result.advantage
    }
    assert.equal(mode({tags:["poison"]}),false)
    assert.equal(mode({tags:["spell"]}),true)
    assert.equal(mode({tags:["magicEffect"]}),true)
    assert.equal(mode({tags:["magicWeapon"]}),false)
    c.state.options.useAdvantage=false
    assert.equal(mode({tags:["spell"]}),false)
})
check("magic weapons bypass only nonmagical physical defenses on a real strike",async()=>{
    const a=await monster("Flesh Golem")
    assert.ok(a.actions.find(x=>x.name==="Slam").tags.includes("magicWeapon"))
    const c=await encounter("Flesh Golem","Slam")
    c.target.srd.magicBypass={dr:true}
    c.target.resistances=["bludgeoning"]
    const normal=c.attack(17)
    c.target.srd.magicBypass={dr:false}
    const reduced=c.attack(17)
    assert.equal(normal,8)
    assert.equal(reduced,4)
})
