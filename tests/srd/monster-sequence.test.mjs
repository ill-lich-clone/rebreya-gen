import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {rawMonster,monster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"

const sequences=actor=>actor.actions.filter(a=>a.components?.length && a.actionSlot==="action")
const groups=actor=>sequences(actor).map(a=>a.components.map(p=>p.name).join("+"))
check("adjacent links split at OR instead of joining every possible attack",async()=>{
    for(const [name,expected] of [
        ["Scout",["Shortsword+Shortsword","Longbow+Longbow"]],
        ["Manticore",["Bite+Claw+Claw","Tail Spike+Tail Spike+Tail Spike"]],
        ["Centaur",["Pike+Hooves","Longbow+Longbow"]],
        ["Merrow",["Bite+Claws","Bite+Harpoon"]],
        ["Efreeti",["Scimitar+Scimitar","Hurl Flame+Hurl Flame"]],
        ["Medusa",["Snake Hair+Shortsword+Shortsword","Longbow+Longbow"]]
    ]){
        const actor=await monster(name)
        assert.deepEqual(groups(actor).sort(),expected.sort(),name)
        assert.equal(new Set(sequences(actor).map(a=>a.id)).size,expected.length)
    }
})
check("a replacement, conditional follow-up or form cannot silently add an attack",async()=>{
    for(const [name,max] of [["Wight",2],["Werewolf",2],["Wererat",2],["Oni",2],["Wyvern",2],
        ["Vampire",2],["Drider",3],["Shambling Mound",2],["Chimera",3],["Horned Devil",3]]) {
        const actor=await monster(name)
        const choices=sequences(actor)
        assert.ok(choices.length,name)
        for (const x of choices) assert.ok(x.components.length<=max,name+" "+x.components.length)
    }
    assert.ok(groups(await monster("Gladiator")).some(s=>s.split("+").length===3))
    assert.ok(groups(await monster("Lizardfolk")).every(s=>new Set(s.split("+")).size===2))
})
check("the scout uses exactly one pair, choosing by distance",async()=>{
    for(const [distance,weapon] of [[1,"Shortsword"],[8,"Longbow"]]){
        const c=await encounter("Scout","Multiattack")
        c.actor.position.x=c.target.position.x+distance
        c.state.options.useTacticalVariance=false
        c.action=c.sim.immediateAction(c.state,c.actor)
        assert.deepEqual(c.action.components.map(p=>p.name),[weapon,weapon])
        c.attack(18,18)
        assert.equal(c.modes.length,2)
    }
})
check("authored edits to the SRD scout do not resurrect the old sequence",async()=>{
    const doc=await rawMonster("Scout")
    const source=doc.items.find(i=>i.system.identifier==="multiattack")
    const bow=doc.items.find(i=>i.system.identifier==="longbow")
    source.system.description.value="<p>It makes three [[/item ."+bow.id+"]]{longbow} attacks.</p>"
    const actor=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    assert.deepEqual(groups(actor),["Longbow+Longbow+Longbow"])
})

check("translated alternatives keep exactly two ranged attacks for a captain, gladiator and scout",async()=>{
    for(const name of ["Bandit Captain","Gladiator","Scout"]) {
        const doc=await rawMonster(name)
        const seq=doc.items.find(i=>i.system.identifier==="multiattack")
        seq.name="Мультиатака"
        seq.system.description.value=seq.system.description.value
            .replace("makes three melee attacks","совершает три рукопашные атаки")
            .replace("makes two ranged attacks","совершает две дальнобойные атаки")
            .replace("two ranged attacks","две дальнобойные атаки")
            .replace(/\bor\b/ig,"или").replace(/\btwo\b/g,"две").replace(/\bone\b/g,"одну")
        const translated=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
        const expected=groups(await monster(name)).sort()
        assert.deepEqual(groups(translated).sort(),expected,name)
        assert.ok(sequences(translated).some(a=>a.components.length===2 && a.components.every(x=>x.tags.includes("ranged"))))
    }
})
