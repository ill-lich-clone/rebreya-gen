import {validTattoo} from "./spell-tattoos.mjs"
import {validGem} from "./spell-gem.mjs"
import {originById,proficiency} from "./selection.mjs"
import {featById} from "./feats.mjs"
import {rebreyaFeatures,rebreyaRaces} from "./rebreya.mjs"

export const mainRaces=new Map(rebreyaRaces.map(r=>[r.mainId,r]))
const mainFeatures=new Map(rebreyaFeatures.map(p=>[p.mainId,p]))
const packs=new Map()
for(const [pack,kind,list] of [
    ["rebreya-races","race",rebreyaRaces],
    ["rebreya-race-features","raceFeature",rebreyaFeatures],
    ["rebreya-feats","feat",featById.values()]
]){
    for(const p of list)if(p.packId)packs.set(pack+"."+p.packId,{kind,row:p})
}

// Foundry may replace an embedded id on import. Accept explicit provenance or a
// known pack's complete UUID. A bare display name, slug or unrelated Item id is insufficient.
export function mainSource(item) {
    if(item.type!=="feat" && item.type!=="race")return
    const flag=item.flags?.["rebreya-main"]
    if(flag?.sourceType){
        const kind=flag.sourceType
        if(kind==="race" && item.type==="race" && mainRaces.has(flag.raceId))return {kind,row:mainRaces.get(flag.raceId)}
        if(kind==="feat" && item.type==="feat" && featById.has(flag.featId))return {kind,row:featById.get(flag.featId)}
        if(kind==="raceFeature" && item.type==="feat"){
            const row=mainFeatures.get(flag.featureId)
            if(row && row.raceId===flag.raceId)return {kind,row}
        }
        return
    }
    const uuid=item._stats?.compendiumSource || item.flags?.dnd5e?.sourceId || item.uuid
    const match=typeof uuid==="string" && /^Compendium\.world\.(rebreya-(?:races|race-features|feats))\.(?:Item\.)?([a-zA-Z0-9]{16})$/.exec(uuid)
    if(!match)return
    const source=packs.get(match[1]+"."+match[2])
    if(source && (source.kind==="race")===(item.type==="race"))return source
}

const byNode=new WeakMap(),byRef=new Map(),minimum=new WeakMap()
export const grantLevel=part=>minimum.get(part)??part.at??1
function index(p,root,path,level=1,parent){
    level=Math.max(level,p.at??1)
    if(p.raceId){
        parent=p.raceId
        minimum.set(p,level)
    }
    const refs=[]
    for(const [i,rule] of (p.effects??[]).entries()){
        const ref=path+"#"+i
        refs.push(ref)
        byRef.set(ref,{rule,root,node:p,level,parent})
    }
    if(refs.length){
        if(!byNode.has(p))byNode.set(p,new Map())
        byNode.get(p).set(root,refs)
    }
    for(const child of p.features??[])index(child,root,path+"/"+child.id,level,parent)
    for(const c of p.choices??[]){
        const at=Math.max(level,c.at??1)
        for(const o of c.options)index(o,root,path+"/"+c.id+"/"+o.id,at,parent)
        for(const o of c.enhanced??[])index(o,root,path+"/"+c.id+"/enhanced/"+o.id,at,parent)
    }
}
for(const p of originById.values())index(p,p,p.id)
for(const p of featById.values())if(p.status==="active")index(p,p,"feat/"+p.id)
export const originReference=(part,i,root)=>byNode.get(part)?.get(root)?.[i]
export const originDefinition=ref=>byRef.get(ref)
const plain=x=>x!==null && typeof x==="object" && !Array.isArray(x)
const allowed=new Set(["ref","owner","resource","taken","attribute"])
const attributes=new Set(["str","dex","con","int","wis","cha"])

function curseProgress(c,rules){
    if(!plain(c) || !rules?.["curse-eater"] || !Number.isInteger(c.tier) || c.tier<1 || c.tier>8 ||
        !Number.isInteger(c.without) || c.without>c.tier || c.without<c.tier-1)return false
    if(c.granted!==undefined && (!Array.isArray(c.granted) || c.granted.length>2 ||
        c.granted.some(k=>k!=="psychic" && k!=="necrotic")))return false
    if(c.without===c.tier || ![6,8].includes(c.tier))return !c.decrease && !c.loss && c.armor===undefined
    const valid=rows=>Array.isArray(rows) && rows.length<=6 && rows.every(k=>attributes.has(k)) && new Set(rows).size===rows.length
    return valid(c.decrease) && valid(c.loss) && c.loss.every(k=>c.decrease.includes(k)) &&
        Number.isInteger(c.armor) && c.armor>=0 && c.armor<=2
}
export function validOrigins(fighter) {
    const origin=fighter.srd?.origins
    const infusion=fighter.srd?.infusion
    if(infusion!==undefined && (!plain(infusion) || typeof infusion.id!=="string" || !infusion.id ||
        infusion.id.length>128 || !infusion.mode || infusion.mode!==origin?.rules?.infusions?.[0]?.mode))return false
    if(fighter.srd?.curseEater!=null && !curseProgress(fighter.srd.curseEater,origin?.rules))return false
    for(const action of Array.isArray(fighter.actions)?fighter.actions:[]){
        const reach=action?.srd?.turnReach
        if(action?.srd?.gem!==undefined && !validGem(fighter,action))return false
        if(action?.srd?.tattoo!==undefined && !validTattoo(fighter,action))return false
        if(reach!==undefined && (reach!==origin?.rules?.["long-limbed"]?.[0]?.reach ||
            action.type!=="attack" || !(action.reach>reach)))return false
    }
    if(origin===undefined)return true
    if(!plain(origin)||!plain(origin.rules)||!["rebreya","dndsu"].includes(origin.source))return false
    const race=originById.get(origin.id)
    if(!race && !(origin.id==="main" && origin.source==="rebreya"))return false
    if(race && origin.source!==(race.book?"dndsu":"rebreya"))return false
    if(origin.saveTraining!==undefined && (!Array.isArray(origin.saveTraining) || origin.saveTraining.length>6 ||
        !origin.saveTraining.every(id=>attributes.has(id))))return false
    if(origin.expertise!==undefined && (!Array.isArray(origin.expertise) || origin.expertise.length>2 ||
        !origin.expertise.every(id=>typeof id==="string" && id.length<=64)))return false
    if(origin.fishingWeapon!==undefined && (!origin.rules.fishing || typeof origin.fishingWeapon!=="string" ||
        !origin.fishingWeapon || !fighter.actions.some(a=>a.sourceId===origin.fishingWeapon && a.type==="attack")))return false
    if(origin.armor!==undefined && !["light","medium","heavy"].includes(origin.armor))return false
    if(origin.unlistedRace!==undefined && (race || origin.unlistedRace!=="дампир"))return false
    const level=Math.max(1,fighter.level||1)
    const seen=new Set(),counts=new Map()
    for(const [key,entries] of Object.entries(origin.rules)){
        if(!Array.isArray(entries) || !entries.length)return false
        for(const row of entries){
            if(!plain(row))return false
            const info=byRef.get(row.ref)
            if(!info || info.rule.key!==key || typeof row.owner!=="string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(row.owner))return false
            const stamp=row.owner+":"+row.ref
            if(seen.has(stamp))return false
            seen.add(stamp)
            const count=(counts.get(row.ref)??0)+1
            if(count>(info.root.limit??1))return false
            counts.set(row.ref,count)
            if(info.root.section?origin.source!=="rebreya":info.root!==race &&
                !(origin.id==="main" && info.parent && info.parent===info.root.mainId))return false
            if(info.root.requires?.races && !info.root.requires.races.includes(race?.mainId??origin.unlistedRace))return false
            if(!Number.isInteger(row.taken) || row.taken<(info.root.requires?.level??1) || row.taken>Math.min(20,level) ||
                info.level>level || info.node.after>level-row.taken || info.node.minPB>proficiency(level))return false
            if(row.attribute!==undefined && !attributes.has(row.attribute))return false
            if(row.resource!==undefined){
                if(typeof row.resource!=="string" || !/^origin:[a-zA-Z0-9_-]{1,64}(:[a-zA-Z0-9_-]+)?$/.test(row.resource))return false
                if(row.resource!=="origin:"+(info.rule.pool??row.owner))return false
                const count=fighter.pools?.[row.resource]
                if(!Number.isInteger(count) || count<0 || count>999)return false
            }
            if(Boolean(row.resource)!==Boolean(info.rule.uses))return false
            for(const k of Object.keys(row))if(!allowed.has(k)&&!Object.hasOwn(info.rule,k))return false
            for(const [k,v] of Object.entries(info.rule))if(JSON.stringify(row[k])!==JSON.stringify(v))return false
        }
    }
    return true
}
