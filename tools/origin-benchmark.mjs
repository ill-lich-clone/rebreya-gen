// CPU milliseconds per build and per duel, median of five batches after warm-up.
import {TestActor} from "../tests/heroes/test-actor.mjs"
import {readPacks,heroPackMap} from "../tests/heroes/srd-fixture.mjs"
import {loadHeroCatalog,heroChoices,buildHero} from "../scripts/heroes/hero-factory.mjs"
import {FoundryActorAdapter as Adapter} from "../scripts/foundry-actor-adapter.mjs"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {createHash} from "node:crypto"
globalThis.CONFIG={Actor:{documentClass:TestActor}}
globalThis.game={system:{id:"dnd5e"},user:{isGM:false},packs:heroPackMap(await readPacks())}
const catalog=await loadHeroCatalog()
for(const key of game.packs.keys()) if(!["dnd5e.spells","dnd5e.items"].includes(key)) game.packs.delete(key)
const median=xs=>+xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)].toFixed(3)
const t=()=>process.cpuUsage()
const ms=start=>{let r=process.cpuUsage(start);return (r.user+r.system)/1000}
let hero
const factory=[],combat=[]
const participant=t=>[t.currentHP,t.maxHP,t.actionUses,t.resourceUses,t.damageDealt,t.healingDone,t.lifeState,t.position]
for(let n=0;n<6;n++){
  const a=t()
  for(const cls of catalog.classes) for(const level of [1,5,11,20]){
    const opts={classId:cls.id,level}
    heroChoices(catalog,opts)
    const actor=await buildHero(catalog,opts)
    const model=Adapter.fromActor(actor,{team:"party",source:{position:{x:2,y:1}}})
    if(level===5&&cls.id==="fighter")hero=model
  }
  if(n)factory.push(ms(a)/48)
}
const enemy=Adapter.fromManualRow({id:"foe",name:"Страж",maxHP:48,ac:14,attackBonus:5,damageFormula:"1d8+4",damageType:"slashing"},"enemy")
enemy.position={x:3,y:1}
const sim=new EncounterSimulator({combatants:[hero,enemy],options:{seed:"origins-cpu",useDeathSaves:true,showDebugRun:false,maxRounds:8}})
const hash=createHash("sha256")
for(let n=0;n<6;n++){
  const a=t()
  for(let i=0;i<60;i++){
    const r=sim.runOnce(i)
    hash.update(JSON.stringify([r.rounds,r.party.map(participant),r.enemies.map(participant),r.winner]))
  }
  if(n)combat.push(ms(a)/60)
}
console.log(JSON.stringify({builds:factory.length*48,fights:combat.length*60,buildCPU:median(factory),battleCPU:median(combat),digest:hash.digest("hex")}))
