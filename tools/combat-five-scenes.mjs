// Build importable v2 snapshots from copies of the installed SRD 2014
// packs. No world documents or custom stat blocks are needed.
import {mkdirSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {withMediumPacks} from "./combat-medium.mjs"
import {rawMonster} from "../tests/srd/monster-fixture.mjs"
import {buildHero} from "../scripts/heroes/hero-factory.mjs"
import {FoundryActorAdapter} from "../scripts/foundry-actor-adapter.mjs"
import {SimulationOptions} from "../scripts/combat-simulator.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {refreshHands} from "../scripts/srd/objects.mjs"
import {readFive} from "./combat-five.mjs"

const party=["fighter","rogue","cleric","ranger","wizard"]
const patrol=["Scout","Scout","Scout","Bandit","Bandit"]
const formation=[[6,7],[5,4],[5,10],[3,3],[3,9]]
const terrain=[
    [16,2,16,4],[16,6.5,16,7],[16,11,16,13],
    [13,5,13,6],[13,9,13,10]
]

function unit(doc,id,team,[x,y]){
    const position={x,y,elevation:0,levelId:"base"}
    const trial=team==="party"
    const model=FoundryActorAdapter.fromActor(doc,{team,source:{position},trial})
    return Object.assign(model,{id,baseId:id,tokenId:id,position,start:true,...(trial?{hero:true}:{})})
}

function archer(actor) {
    // A sentry has readied the bow before initiative. Its ordinary shield
    // stays in inventory, just as after paying to remove it during combat.
    const shield=actor.srd.archerShield
    if(!shield || !actor.srd.carriesShield || shield.bonus!==2)throw Error("Unexpected goblin loadout")
    actor.AC-=shield.bonus
    Object.assign(actor.srd,{carriesShield:false,shieldBonus:0,metalShield:false})
    refreshHands(actor)
}

function snapshot(combatants,ambush,seed){
    const tokens=combatants.map(t=>({id:t.tokenId,name:t.name,disposition:t.team==="party"?1:-1,
        x:t.position.x*100,y:t.position.y*100,elevation:0,width:t.size.width,height:t.size.height}))
    const walls=ambush?terrain.map((line,i)=>({id:"wall"+i,c:line.map(v=>v*100),sight:20,sound:20,light:20,move:20,door:0,ds:0})):[]
    const lights=ambush?[{id:"torch",x:500,y:750,config:{bright:20,dim:40}}]:[]
    const scene=captureScene({id:ambush?"camp":"road",width:2600,height:1500,
        grid:{type:1,size:100,distance:5,units:"ft"},tokens,walls,lights,
        levels:[{id:"base",elevation:{bottom:0,top:100}}],environment:{globalLight:{enabled:!ambush,bright:true}}})
    scene.name=ambush?"5 × 5 · Гоблины у костра":"5 × 5 · Засада на дороге"
    const options=new SimulationOptions({iterations:100,enemyTacticalIntelligence:5,partyTacticalIntelligence:5,seed})
    const out=JSON.parse(JSON.stringify({version:2,workerCount:"0",combatants,scene,options}))
    readFive(JSON.stringify(out))
    return out
}

export async function fiveScenes(seed="rebreya-5v5:control-01") {
    return withMediumPacks(async catalog=>{
        const heroes=new Map()
        const build=async (positions,ambush)=>{
            const combatants=[]
            for (const [i,id] of party.entries()) {
                if(!heroes.has(id))heroes.set(id,await buildHero(catalog,{classId:id,level:1,choices:{weaponKit:"level"}}))
                combatants.push(unit(heroes.get(id),id,"party",formation[i]))
            }
            for(const [i,point] of positions.entries()){
                const actor=unit(await rawMonster(ambush?"Goblin":patrol[i]),"npc"+i,"enemy",point)
                if(ambush)archer(actor)
                combatants.push(actor)
            }
            return snapshot(combatants,ambush,seed)
        }
        const open=await build([[14,7],[14,4],[14,10],[15,5],[15,9]],false)
        const goblins=await build([[15,7],[18,4],[16,10],[17,5],[17,9]],true)
        const control=structuredClone(goblins)
        control.scene.walls=[]
        control.scene.name+=" · Без стен"
        return {open,goblins,control}
    })
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
    const [, ,folder,seed]=process.argv
    if(!folder)throw Error("Usage: combat-five-scenes.mjs output-directory [seed]")
    const samples=await fiveScenes(seed)
    mkdirSync(folder,{recursive:true})
    for (const [name,data] of Object.entries(samples))
        writeFileSync(join(folder,name+".json"),JSON.stringify(data)+"\n",{flag:"wx"})
}
