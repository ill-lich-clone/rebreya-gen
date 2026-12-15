import test from "node:test"
import assert from "node:assert/strict"

import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {TestActor} from "../heroes/test-actor.mjs"
import {readPacks,heroPackMap,packDirectory} from "../heroes/srd-fixture.mjs"
import {loadHeroCatalog,buildHero} from "../../scripts/heroes/hero-factory.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {before,after} from "node:test"
import {existsSync} from "node:fs"
const run=existsSync(packDirectory)?test:test.skip
let catalog
before(async()=>{
    if(!existsSync(packDirectory))return
    globalThis.CONFIG={Actor:{documentClass:TestActor}}
    globalThis.game={user:{isGM:true},system:{id:"dnd5e"},packs:heroPackMap(await readPacks())}
    catalog=await loadHeroCatalog()
})
after(()=>{delete globalThis.game;delete globalThis.CONFIG})
const raw=(key,extra={},classId="fighter",level=5)=>buildHero(catalog,{classId,level,choices:{
    originSource:key.startsWith("dndsu-")?"dndsu":"rebreya",race:key,...extra}})
const importHero=doc=>Adapter.fromActor(doc,{team:"party",trial:true})
import {dndsuRaces} from "../../scripts/origins/dndsu.mjs"
const classes=["barbarian","bard","cleric","druid","fighter","monk","paladin","ranger","rogue","sorcerer","warlock","wizard"]
function simulate(payload){
    const result=new EncounterSimulator(payload).runOnce(0)
    assert.ok(result.winner && result.rounds>0)
    return [result.winner,result.rounds,...[...result.party,...result.enemies].map(t=>[t.hp,t.actionUses])]
}
async function replay(row,classId,extra={},level=6){
    const doc=await raw(row.id,{...row.mythic&&{mythic:"yes"},...extra},classId,level)
    const hero=importHero(doc)
    assert.equal(hero.srd.origins.id,row.id)
    assert.ok(hero.actions.every(a=>!a.srd?.originKey || hero.srd.origins.rules[a.srd.originKey]))
    hero.position={x:0,y:0}
    const foe=Adapter.fromManualRow({name:"Оппонент",id:"foe",attackBonus:8,maxHP:69,damageFormula:"2d6+4",ac:15},"enemy")
    foe.position={x:2,y:0}
    const payload={version:2,combatants:[hero,foe],options:{seed:"source-"+row.id,maxRounds:4,useDeathSaves:true}}
    const snapshot=JSON.stringify(payload)
    const expected=simulate(payload)
    assert.deepEqual(simulate(readPreset(snapshot,true)),expected)
    assert.equal(JSON.stringify(payload),snapshot)
}
for(const [name,source] of [["DnD.su",dndsuRaces],["Rebreya",rebreyaRaces]]){
    run(name+" level 6 rotating through all 12 classes. Save, fight, restore, replay",async()=>{
        const errors=[]
        for(const [i,r] of source.entries()){
            const preferred=classes[i%classes.length]
            const cls=r.classes && !r.classes.includes(preferred)?r.classes[0]:preferred
            try {await replay(r,cls)}
            catch(e){errors.push(r.id+" "+r.name+" "+cls+" "+e.stack?.slice(0,270))}
        }
        assert.deepEqual(errors,[])
    })
}
