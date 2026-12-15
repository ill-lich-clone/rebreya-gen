import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"

const check=existsSync(packDirectory)?test:test.skip
let docs
async function item(key,patch={}) {
    docs ??= (await readPacks(["items"])).items
    const doc=structuredClone(docs.find(i=>i.system.identifier===key))
    doc.id=doc._id
    doc._stats={compendiumSource:"Compendium.dnd5e.items.Item."+doc.id}
    Object.assign(doc.system,{quantity:1,proficient:1,equipped:true,attuned:true,identified:true},patch)
    return doc
}
function user(items) {
    return imported({id:"test",type:"character",items,system:{details:{level:5},
        attributes:{prof:3,hp:{value:100,max:100},ac:{calc:"default"}},abilities:{str:{mod:2},dex:{mod:2}}}})
}
function encounter(items,ranged=false) {
    const ctx=trial(user(items))
    const {actor,sim,state,target,roller,roundStats}=ctx
    const a=actor.actions.find(a=>a.sourceId===items[0].id && a.type==="attack" && (!ranged || a.tags.includes("ranged")))
    assert.ok(a)
    if (ranged) target.position.x=5
    roller.die=()=>3
    const hit=(value,other=target)=>{
        roller.d20Result=()=>({value,rolls:[value],mode:"normal"})
        const hp=other.currentHP
        sim.resolveAttackDamage(state,actor,other,a,roller,roundStats,a.attacks[0])
        return hp-other.currentHP
    }
    return {...ctx,a,hit}
}

export {check,item,user,encounter}
