import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {item} from "./duel.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {recoverObject} from "../../scripts/srd/objects.mjs"
import {rollNpcStocks,remainingAmmo} from "../../scripts/combat/monster-ammunition.mjs"

check("all eight 2014 rock attacks use Strength when missing, have no free melee mode and observe size",async()=>{
    for (const [name,bonus,formula] of [
        ["Ape",5,"1d6 + 3"],["Giant Ape",9,"7d6 + 6"],["Storm Giant",14,"4d12 + 9"],
        ["Stone Giant",9],["Hill Giant",8],["Frost Giant",9],["Fire Giant",11],["Cloud Giant",12]
    ]) {
        const a=await monster(name)
        const rocks=a.actions.filter(x=>x.tags.includes("rock") && !x.components.length)
        assert.equal(rocks.length,1,name)
        const rock=rocks[0]
        assert.equal(rock.attackBonus,bonus,name)
        if (formula) assert.equal(rock.damageFormula,formula,name)
        assert.ok(rock.tags.includes("ranged") && rock.tags.includes("str"))
        assert.equal(rock.srd.ammunition[0].key,"npc:thrown")
        assert.equal(rock.tags.includes("oversized"),name!=="Ape")
        assert.equal(rock.attacks[0].tags.includes("oversized"),name!=="Ape")
    }
    const doc=await rawMonster("Giant Ape")
    const stone=doc.items.find(i=>i.system.identifier==="rock")
    Object.values(stone.system.activities)[0].attack.ability="dex"
    const imported=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    assert.equal(imported.actions.find(x=>x.name==="Rock").attackBonus,5)
})
check("a monk can reduce a boulder's damage but only throw back a small projectile",async()=>{
    for(const [name,caught] of [["Giant Ape",false],["Hill Giant",false],["Ape",true],["Scout",true]]) {
        const c=await encounter(name,name==="Scout"?"Longbow":"Rock",[],["deflect-attacks","martial-arts",item("monks-focus",{uses:{max:4,spent:0}})])
        c.actor.position.x=4
        const amount=srdEvent(c,"beforeDamage",{target:c.target,action:c.action,attackPart:c.action.attacks[0],damage:1})
        assert.equal(amount,0,name)
        assert.equal(c.target.reactionAvailable,false)
        assert.equal(c.target.pools["uses:monks-focus"],4-Number(caught),name)
    }
})
check("the last spear against an ice wall lands at the panel, can be recovered once, and cannot be used from afar",async()=>{
    const c=verticalScene(["wall-of-ice"],{x:9})
    const {actor,target,sim,state,action,roller,roundStats}=c
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    const entry=state.srdZones.find(e=>e.key==="wall-of-ice")
    const section=entry.zone.sections[4]
    Object.assign(target,await monster("Guard"),{id:"guard",position:{...target.position,x:12},engaged:true})
    const spear=target.actions.find(a=>a.srd?.thrownPool)
    const ctx={...c,actor:target,action:spear}
    state.turn=ctx
    state.options.showDebugRun=true
    rollNpcStocks(state,()=>0)
    const key=spear.srd.thrownPool
    target.pools[key]=1
    roller.d20=()=>1
    assert.ok(srdEvent(ctx,"attackWall",{entry,section,action:spear}))
    assert.equal(target.pools[key],0)
    assert.equal(target.actions.some(a=>a.sourceId===spear.sourceId),false)
    const object=state.srdObjects.find(o=>o.thrownPool===key)
    assert.equal(object.position.x,9)
    assert.equal(remainingAmmo(target).thrown.fired,1)
    assert.equal(state.events.filter(e=>e.type==="shot").length,1)
    recoverObject(ctx)
    assert.equal(target.pools[key],0)
    target.position.x=10
    section.hp=0
    state.world.setZones([entry.zone])
    recoverObject(ctx)
    recoverObject(ctx)
    assert.equal(target.pools[key],1)
    assert.ok(target.actions.includes(spear))
    assert.equal(remainingAmmo(target).thrown.fired,1)
})

check("shots at walls use the ordinary range of the thrown weapon and respect the roll setting",async()=>{
    for (const [x,enabled,disadvantage] of [[12,true,false],[15,true,true],[15,false,false]]) {
        const c=verticalScene(["wall-of-ice"],{x:9})
        const {sim,state,actor,action,roller,roundStats,target}=c
        assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
        const entry=state.srdZones.find(e=>e.key==="wall-of-ice")
        const section=entry.zone.sections[4]
        Object.assign(target,await monster("Guard"),{id:"guard",position:{...target.position,x},engaged:true})
        const spear=target.actions.find(a=>a.srd?.thrownPool)
        const ctx={...c,actor:target,action:spear}
        state.turn=ctx
        state.options.useAdvantage=enabled
        rollNpcStocks(state,()=>0)
        let rolled
        roller.d20=mode=>{rolled=!!mode?.disadvantage;return 1}
        assert.ok(srdEvent(ctx,"attackWall",{entry,section,action:spear}))
        assert.equal(rolled,disadvantage,"distance from panel x="+x)
        assert.equal(remainingAmmo(target).thrown.fired,1)
    }
})
check("a sparse NPC with a bow and no creature type still gets its ammunition pool",async()=>{
    const doc=await rawMonster("Scout")
    doc.items=doc.items.filter(i=>i.system.identifier==="longbow")
    doc.system.details={}
    assert.ok(doc.items.length)
    for (const weapon of doc.items) {
        weapon.system.properties=[]
        weapon.system.ammunition={}
    }
    const actor=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    const shot=actor.actions.find(a=>a.type==="attack")
    assert.equal(shot?.srd?.ammunition?.[0]?.stock,"arrows")
})
