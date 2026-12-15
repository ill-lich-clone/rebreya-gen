// Construct one ordinary v2 import per step from the installed 2014 SRD.
// The first two files are the exact original controls, including their seed.
import {readFileSync,mkdirSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {withMediumPacks} from "./combat-medium.mjs"
import {rawMonster} from "../tests/srd/monster-fixture.mjs"
import {buildHero} from "../scripts/heroes/hero-factory.mjs"
import {FoundryActorAdapter} from "../scripts/foundry-actor-adapter.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {readPreset} from "../scripts/combat/preset.mjs"

const road=name=>JSON.parse(readFileSync(new URL("../docs/combat-five/"+name+".json",import.meta.url)))
const group=(n,name)=>Array(n).fill(name)
export const opponents=[
    [2,group(5,"Spy")],
    [4,[...group(3,"Ogre"),...group(2,"Berserker")]],
    [6,["Mage",...group(2,"Knight"),...group(2,"Veteran")]],
    [8,["Air Elemental","Water Elemental","Fire Elemental","Earth Elemental","Air Elemental"]],
    [10,[...group(2,"Young Red Dragon"),...group(2,"Veteran")]],
    [12,[...group(2,"Archmage"),...group(2,"Fire Elemental"),"Knight"]],
    [14,["Mummy Lord",...group(2,"Vampire"),...group(2,"Wraith")]],
    [18,["Adult Red Dragon",...group(2,"Fire Giant")]],
    [20,[...group(2,"Lich"),...group(2,"Iron Golem")]]
]

function unit(doc,id,party,position){
    const team=party?"party":"enemy"
    const model=FoundryActorAdapter.fromActor(doc,{team,source:{position},trial:party})
    return Object.assign(model,{id,baseId:id,tokenId:id,position,start:true,...(party?{hero:true}:{})})
}
async function build(catalog,raw,level,names){
    const combatants=[]
    for(const {id,position} of raw.combatants.filter(a=>a.hero)){
        const doc=await buildHero(catalog,{classId:id,level,choices:{weaponKit:"level"}})
        combatants.push(unit(doc,id,true,{...position}))
    }
    const formation=[[14,7],[14,3],[14,11],[18,5],[18,9]]
    for(const [i,name] of names.entries()){
        const [x,y]=formation[i]
        combatants.push(unit(await rawMonster(name),"npc"+i,false,{x,y,elevation:0,levelId:"base"}))
    }
    const tokens=combatants.map(a=>({id:a.id,name:a.name,disposition:a.hero?1:-1,
        x:a.position.x*100,y:a.position.y*100,elevation:0,width:a.size.width,height:a.size.height}))
    const scene=captureScene({id:"road",width:2600,height:1500,grid:{type:1,size:100,distance:5,units:"ft"},
        tokens,walls:[],lights:[],levels:[{id:"base",elevation:{bottom:0,top:100}}],
        environment:{globalLight:{enabled:true,bright:true}}})
    scene.name="Уровень "+level+" · "+names.join(" + ")
    const json=JSON.stringify({version:2,workerCount:"0",combatants,scene,
        options:{...raw.options,seed:"party-levels:main-v1"}})
    readPreset(json,true)
    return JSON.parse(json)
}

export async function buildProgression(levels=Array.from({length:20},(_,i)=>i+1),overrides={}){
    return withMediumPacks(async catalog=>{
        const base=road("open"),result={}
        for(const level of levels){
            if(!Number.isInteger(level)||level<1||level>20)throw Error("Invalid party level")
            if(level===1)Object.assign(result,{open:base,goblins:road("goblins")})
            else result["level-"+level]=await build(catalog,base,level,
                overrides[level]??opponents.find(([max])=>level<=max)[1])
        }
        return result
    })
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
    const folder=join(process.argv[2],"inputs")
    mkdirSync(folder,{recursive:true})
    const inputs=await buildProgression()
    for(const [name,raw] of Object.entries(inputs))
        writeFileSync(join(folder,name+".json"),JSON.stringify(raw)+"\n",{flag:"wx"})
}
