import test, { before } from "node:test"
import { existsSync } from "node:fs"
import { packDirectory, readPacks } from "../heroes/srd-fixture.mjs"
import { FoundryActorAdapter as Adapter } from "../../scripts/foundry-actor-adapter.mjs"
import { EncounterSimulator, SimulationState, DiceRoller } from "../../scripts/combat-simulator.mjs"

const check = existsSync(packDirectory) ? test : test.skip
let packs
before(async () => { if (existsSync(packDirectory)) packs = await readPacks(["items","spells"]) })
function item(key, pack="items") {
    const i=structuredClone(packs[pack].find(x=>x.system.identifier===key))
    i._stats.compendiumSource="Compendium.dnd5e."+pack+".Item."+i._id
    i.id=key
    Object.assign(i.system,{equipped:true,attuned:true,identified:true,quantity:1,prepared:1})
    return i
}
function owner(items,klass="fighter",type="character") {
    return Adapter.fromActor({id:"user",name:"user",type,items:[...items,{type:"class",system:{identifier:klass,levels:5}}],
        system:{attributes:{hp:{value:25,max:25}}}}, {team:"party",source:{position:{x:0,y:0}}})
}
const devices=a=>a.actions.filter(x=>x.tags.includes("magicItem"))
function trial(actor, ...others) {
    const sim=new EncounterSimulator({combatants:[actor,...others]})
    const state=new SimulationState({combatants:sim.combatants,options:sim.options})
    state.round=1
    return {actor,sim,state,roller:new DiceRoller(()=>.1),roundStats:sim.createRoundStats(state)}
}
function monster(id,kind,traits={}) {
    return Adapter.fromActor({id,type:"npc",name:id,items:[],system:{
        identifier:id,details:{type:{value:kind}},attributes:{hp:{max:30,value:30},movement:{swim:traits.swim??0}},
        abilities:{int:{value:traits.int??10,mod:Math.floor(((traits.int??10)-10)/2)}}}},
        {team:"enemy",source:{position:{x:2,y:0}}})
}
export { check, packs, item, owner, devices, trial, monster }
