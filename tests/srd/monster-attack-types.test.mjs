import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {item} from "./duel.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {isWeapon} from "../../scripts/srd/core.mjs"
import {magicalAttack} from "../../scripts/combat/damage-traits.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {spaceCanTarget} from "../../scripts/scene/space-guards.mjs"

const monk=["deflect-attacks","martial-arts",item("monks-focus",{uses:{max:4,spent:0}})]
const cases=[
    ["Will-o'-Wisp","Shock","msak",5,"2d8",4],
    ["Specter","Life Drain","msak",5,"3d6",4],
    ["Lich","Paralyzing Touch","msak",5,"3d6",12],
    ["Efreeti","Hurl Flame","rsak",120,"5d6",7],
    ["Horned Devil","Hurl Flame","rsak",150,"4d6",7],
    ["Barbed Devil","Hurl Flame","rsak",150,"3d6",5]
]
const ordinary=(a,name)=>a.actions.find(t=>t.name===name && t.actionSlot==="action" && t.type==="attack")
function spellStrike(attack,type,label) {
    assert.ok(attack.tags.includes(type),label+" "+attack.tags)
    assert.ok(attack.tags.includes(type==="msak"?"melee":"ranged"),label)
    assert.ok(!isWeapon(attack),label)
    assert.ok(magicalAttack(attack),label)
    assert.ok(!attack.tags.includes("spell"),label)
}
check("native magic attacks keep their actual modifiers to hit and omit only the implicit damage modifier",async()=>{
    for(const [name,ability,type,range,damageFormula,bonus] of cases) {
        const actor=await monster(name), a=ordinary(actor,ability)
        assert.ok(a.executable,name)
        assert.equal(a.damageFormula,damageFormula,name)
        assert.equal(a.attackBonus,bonus,name)
        assert.equal(a.range,range,name)
        assert.ok(!a.requiresSpellSlot && !a.consumesSpellSlot && !a.srd?.ammunition,name)
        for(const part of [a,...a.attacks]) spellStrike(part,type,name)
    }
})
check("these hits never spend Deflect Missiles, even on a monk with a free hand, ki and a clear line of fire",async()=>{
    for(const [name,ability] of cases) {
        const c=await encounter(name,ability,[],monk)
        const action=ordinary(c.actor,ability)
        const left=srdEvent(c,"beforeDamage",{target:c.target,action,attackPart:action.attacks[0],damage:1})
        assert.equal(left,1,name)
        assert.equal(c.target.reactionAvailable,true,name)
        assert.equal(c.target.pools["uses:monks-focus"],4,name)
    }
})
check("a legendary touch keeps the paralysis save and cost, double Hurl Flame works through Wind Wall, ordinary arrows do not",async()=>{
    const lich=await monster("Lich")
    const touch=lich.actions.find(a=>a.actionSlot==="legendary"&&a.name==="Paralyzing Touch")
    spellStrike(touch,"msak","Lich")
    assert.equal(touch.hitSave.condition,"paralyzed")
    assert.equal(touch.legendaryCost,1)
    const efreeti=await monster("Efreeti")
    const pair=efreeti.actions.find(a=>a.name==="Multiattack (Hurl Flame)")
    assert.equal(pair.components.length,2)
    for(const part of [pair,...pair.components,...pair.attacks]) spellStrike(part,"rsak",part.name)
    const c=verticalScene(["wind-wall"],{x:8})
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
    c.target.position.x=13
    const through=action=>spaceCanTarget(c.actor,c.target,action)
    assert.ok(through(pair))
    assert.ok(through(pair.components[0]))
    assert.ok(!through(ordinary(await monster("Scout"),"Longbow")))
    const duel=await encounter("Efreeti","Multiattack (Hurl Flame)",[],monk)
    assert.equal(duel.attack(18,18),20)
    assert.ok(duel.target.reactionAvailable)
})
check("prepared attack modes, actor-specific damage and a roll with an explicit modifier are authoritative",async()=>{
    const doc=await rawMonster("Efreeti")
    const source=doc.items.find(i=>i.system.identifier==="hurl-flame")
    const a=Object.values(source.system.activities).find(a=>a.type==="attack")
    source.name="Иная способность"
    source.system.damage.base.custom={enabled:true,formula:"2d6 + @mod + 1"}
    a.getActionType=()=>"msak"
    a.getAttackData=()=>({parts:["17"]})
    doc.system.bonuses={msak:{damage:"2"},rwak:{damage:"4"}}
    const out=ordinary(Adapter.fromActor(doc,{team:"enemy"}),source.name)
    spellStrike(out,"msak",out.name)
    assert.equal(out.attackBonus,17)
    assert.ok(/^2d6\s*\+\s*3\s*\+\s*1\s*\+\s*2$/.test(out.damageFormula),out.damageFormula)
})
check("the Manticore's physical tail spike is catchable without duplicating the SRD 24-spike stock",async()=>{
    const c=await encounter("Manticore","Tail Spike",[],monk)
    const {actor,target,action}=c
    actor.position.x=4
    assert.ok(action.tags.includes("projectile"))
    assert.ok(action.attacks[0].tags.includes("projectile"))
    assert.ok(!actor.srd.ammoKinds?.length)
    assert.equal(action.costs.length,1)
    const [{key,remaining}]=action.costs
    assert.equal(remaining,24)
    assert.equal(srdEvent(c,"beforeDamage",{target,action,attackPart:action.attacks[0],damage:1}),0)
    assert.equal(target.reactionAvailable,false)
    assert.equal(target.pools["uses:monks-focus"],3)
    c.action=actor.actions.find(a=>a.name==="Multiattack (Tail Spike)")
    assert.ok(c.action.components.every(t=>t.tags.includes("projectile")))
    c.attack(1,1,1)
    assert.equal(actor.pools[key],21)
})
check("all nine spell-classified attacks outside spell items are accounted for, including unbound templates",async()=>{
    const {monsters}=await readPacks(["monsters"])
    const found=[]
    for(const d of monsters) for(const i of d.items) {
        if(i.type==="spell" || !Object.values(i.system.activities??{}).some(a=>
            a.type==="attack" && a.attack.type.classification==="spell"))continue
        const a=await monster(d.name)
        const actions=a.actions.filter(t=>t.sourceId===i._id && t.type==="attack")
        found.push(d.name)
        if (d.name==="Lamia") {
            assert.ok(!actions.some(t=>isWeapon(t) || t.damageFormula))
            continue
        }
        assert.ok(actions.length,d.name)
        for(const action of actions){
            spellStrike(action,i.system.identifier==="hurl-flame"?"rsak":"msak",d.name)
            if(d.name==="Arcane Hand") assert.ok(!action.executable)
            if(d.name==="Arcane Sword") assert.equal(action.damageFormula,"3d10")
        }
    }
    assert.deepEqual(found.sort(),[...cases.map(row=>row[0]),"Lamia","Arcane Hand","Arcane Sword"].sort())
})

import {spaceAllowed} from "../../scripts/scene/space-guards.mjs"
check("innate magic inside or entering antimagic is suppressed, not countered as a levelled spell",async()=>{
    const efreeti=await monster("Efreeti")
    const attacks=[ordinary(efreeti,"Hurl Flame"),efreeti.actions.find(a=>a.components.some(t=>t.name==="Hurl Flame"))]
    for (const key of ["antimagic-field","globe-of-invulnerability"]) {
        const c=verticalScene([key],{x:8})
        const {actor,target,sim,state}=c
        assert.ok(sim.resolveTurnAction(state,actor,c.action,c.roller,c.roundStats))
        for(const action of attacks) {
            assert.equal(spaceAllowed(actor,action),key!=="antimagic-field",key+" inside")
            assert.equal(spaceCanTarget(target,actor,action),key!=="antimagic-field",key+" into field")
            assert.ok(spaceAllowed(target,action))
        }
        assert.ok(spaceAllowed(actor,ordinary(efreeti,"Scimitar")))
    }
})
check("a single Hurl Flame and the pair cannot pass orange, but can cross the exposed yellow layer",async()=>{
    const efreeti=await monster("Efreeti")
    const c=verticalScene(["prismatic-wall"],{x:8})
    c.action.srd.wallPath=[[5.5,0],[5.5,12]]
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
    const {prism}=c.state.srdZones.find(e=>e.key==="prismatic-wall").zone
    const shot=ordinary(efreeti,"Hurl Flame")
    for(const layer of [1,2,3]) {
        prism.layer=layer
        for(const action of [shot,efreeti.actions.find(a=>a.components.some(t=>t.name==="Hurl Flame"))])
            assert.equal(spaceCanTarget(c.target,c.actor,action),layer>=3,"layer "+layer)
    }
})
