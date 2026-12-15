// Run from the module root using the serial verification runner. Only copied packs are read.
import {fileURLToPath} from "node:url"
import {resolve} from "node:path"
import {writeFileSync} from "node:fs"
import {isDeepStrictEqual} from "node:util"
import {FoundryActorAdapter} from "../scripts/foundry-actor-adapter.mjs"
import {CombatantModel,CombatActionModel} from "../scripts/combat-simulator.mjs"

const sourceKinds = new Set(["beast","fey","celestial","elemental"])
const special = new Set(["zombie","skeleton","djinni","berserker"])
const figurines=new Map([["h052EIIUmRwJum65","griffon"],["5SgVGhQBswgWRwsF","nightmare"]])
export function eligibleSource(doc) {
    const {identifier,details,source}=doc.system
    const type=details?.type
    if (doc.type!=="npc" || !identifier || source?.rules!=="2014" || type?.swarm || !Number.isFinite(details?.cr)) return false
    return special.has(identifier) || figurines.get(doc._id)===identifier ||
        sourceKinds.has(type?.value) && details.cr>=0 && details.cr<=9
}

export function project(doc) {
    const npc=structuredClone(doc)
    npc.id=npc._id
    for (const item of npc.items) item.id=item._id
    return FoundryActorAdapter.fromActor(npc,{team:"enemy",source:{position:{x:2,y:0}}})
}

// Drop UI data, warnings and computed properties that the constructors restore.
// A row is a function to avoid building every monster on startup or sending a
// copy of the catalogue with each run. Never include Foundry documents or HTML.
const skip=new Set(["img","sourceImg","sourceUuid","coverage","warnings","abilityGroups","actorId","tokenId",
    "sourceDescription","description","averageDamage","averageHealing","supportStatus","baseId","sourceActorUuid"])
const serialize=data=>JSON.stringify(data,(key,value)=>skip.has(key) ? undefined : value)
const changed=(row,defaults)=>Object.fromEntries(Object.entries(row).filter(([k,v])=>
    v!==undefined && !skip.has(k) && !isDeepStrictEqual(v,defaults[k])))
const baseActor=new CombatantModel({id:"base",team:"enemy"})
const baseAction=new CombatActionModel({id:"base"})
function packAction(action) {
    const out=changed(action,baseAction)
    if (action.type!=="attack") out.type=action.type
    for (const key of ["attackBonus","saveDC","range","damageFormula","damageType","damageParts","actionSlot","requiresSpellSlot"])
        out[key]=action[key]
    for (const k of ["components","alternatives"])
        if (action[k]?.length) out[k]=action[k].map(packAction)
    return out
}

function row(doc) {
    const npc=project(doc)
    const key=doc.system.identifier
    const data=changed(npc,baseActor)
    const actions=npc.actions.filter(a=>a.id!=="fallback-basic-attack")
    data.actions=actions.map(packAction)
    for (const k of ["team","id","name","position","currentHP","initialHP","baseMaxHP"]) delete data[k]
    const meta={key,id:doc._id,name:npc.name,kind:npc.srd.kind,cr:doc.system.details.cr,hp:npc.maxHP,
        ...npc.size,depth:npc.depth,rank:npc.srd.sizeRank,fly:npc.movement.fly,swim:npc.movement.swim,
        waterOnly:npc.movement.swim>0 && !npc.movement.walk && !npc.movement.fly,
        canFight:actions.some(a=>a.executable && !a.disabled),ammo:npc.srd.ammoKinds}
    return "    ["+JSON.stringify(meta)+",()=>("+serialize(data)+")]"
}

// Key translated passives by both parent and embedded document. Regenerate
// this tiny index before the combat projections when the installed pack changes.
const common=new Set(["swarm","charge","pounce","trampling-charge","blood-frenzy","flyby","sure-footed","relentless","echolocation","illumination",
    "reckless","invisibility","web-sense","web-walker","horrific-appearance","heated-body","death-burst","air-form","water-form","fire-form","water-susceptibility"])
export function compilePassives(docs) {
    const rows=[]
    for (const m of docs.filter(d=>eligibleSource(d) || d.system?.source?.rules==="2014" &&
        d.system.details?.type?.swarm==="tiny")) for (const i of m.items) {
        const key=i.system?.identifier
        if (i.type!=="feat" || !key || (!common.has(key) && !key.startsWith("keen-")) ||
            key==="invisibility" && m.system.identifier!=="invisible-stalker") continue
        const data=[m._id,i._id,key]
        if (key==="swarm") {
            const bite=m.items.find(t=>t.type==="weapon" && t.system.type?.value==="natural")
            const attack=Object.values(bite?.system.activities ?? {}).find(a=>a.type==="attack")
            if (!attack) throw Error("No swarm attack on "+m._id)
            data.push(m.system.identifier,bite._id,attack._id,bite.system.damage.base.custom.formula)
        }
        if (key==="illumination") data.push(m.system.identifier==="fire-elemental" ? 30 : 10)
        if (key==="relentless") data.push(m.system.identifier==="giant-boar" ? 10 : 7)
        if (["death-burst","heated-body","fire-form","water-susceptibility"].includes(key)) data.push(m.system.identifier)
        if (["charge","pounce","trampling-charge","death-burst","horrific-appearance"].includes(key)) {
            const activity=Object.values(i.system.activities).find(a=>a.type==="save")
            data[4]=activity._id
        }
        rows.push(JSON.stringify(data))
    }
    return "// Generated from dnd5e.monsters SRD 2014 by tools/compile-summons.mjs --traits.\n"+
        "export const passiveIds=[\n"+rows.sort().join(",\n")+"\n]\n"
}

const arrivals=new Map([["PcZ0QjIG6bHpffp9","swarm-of-bats"],["8ihbbjkaOFTPbI73","swarm-of-rats"],
    ["PuPo4H4Dcxigf0fY","specter"]])
export function compileArrivals(docs) {
    const matches=docs.filter(m=>m.system.source?.rules==="2014" && arrivals.get(m._id)===m.system.identifier)
    if (matches.length!==arrivals.size) throw Error("Missing SRD 2014 reinforcements")
    return compile(matches,()=>true)
}

// Compact data for a single, enhanced summon. Never keep the monster document.
export function compileSummonTraits(docs) {
    const rows=docs.filter(eligibleSource).map(doc=>{
        const hd=Number(/^(\d+)d/.exec(doc.system.attributes.hp.formula)?.[1])
        if(!hd)throw new Error("Missing hit dice for "+doc.system.identifier)
        const natural=doc.items.filter(i=>i.type==="weapon" && i.system.type?.value==="natural").map(i=>i._id).sort()
        const dex=doc.system.attributes.ac.calc==="default"
        return "    "+JSON.stringify(doc.system.identifier)+":"+JSON.stringify({hd,natural,...dex && {dex}})
    }).sort()
    return "// Generated by tools/compile-summons.mjs --origins\nexport const summonTraits=Object.freeze({\n"+rows.join(",\n")+"\n})\n"
}

export function compile(docs,select=eligibleSource) {
    const eligible=docs.filter(select).sort((a,b)=>a.system.identifier<b.system.identifier?-1:1)
    if (new Set(eligible.map(d=>d.system.identifier)).size!==eligible.length) throw Error("Duplicate monster identifier")
    return "// Generated by tools/compile-summons.mjs from dnd5e.monsters SRD 2014. Combat data only.\n"+
        "// This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document.\n"+
        "// The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.\n"+
        "export const rows=[\n"+eligible.map(row).join(",\n")+"\n]\n"
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
    const {readPacks}=await import("../tests/heroes/srd-fixture.mjs")
    const {monsters}=await readPacks(["monsters"])
    if (process.argv.includes("--origins")) {
        writeFileSync(new URL("../scripts/origins/summon-traits.mjs",import.meta.url),compileSummonTraits(monsters))
    } else if (process.argv.includes("--arrivals")) {
        const data=compileArrivals(monsters)
        writeFileSync(new URL("../scripts/srd/arrival-data.mjs",import.meta.url),data)
        console.log(arrivals.size,"reinforcement profiles",Buffer.byteLength(data),"bytes")
    } else if (process.argv.includes("--traits")) {
        writeFileSync(new URL("../scripts/combat/monster-passives.mjs",import.meta.url),compilePassives(monsters))
    } else {
        const data=compile(monsters)
        writeFileSync(new URL("../scripts/srd/summon-data.mjs",import.meta.url),data)
        console.log(monsters.filter(eligibleSource).length,"profiles",Buffer.byteLength(data),"bytes")
    }
}
