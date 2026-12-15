import { pathToFileURL } from "node:url"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { readFile, writeFile } from "node:fs/promises"
import { readPacks,heroPackMap } from "../tests/heroes/srd-fixture.mjs"
import { TestActor } from "../tests/heroes/test-actor.mjs"
import { observeTrial } from "./combat-observations.mjs"
import { exerciseSummons } from "./combat-summon-checks.mjs"
import { exerciseBestiary } from "./combat-bestiary.mjs"
import { installedBestiary } from "./combat-bestiary-audit.mjs"
import { installedSummons } from "./combat-summon-audit.mjs"
import { exerciseMonsters } from "./combat-monster-checks.mjs"
import { exerciseSpells } from "./combat-spell-checks.mjs"
import { exerciseCasts } from "./combat-cast-checks.mjs"
import { exerciseItems } from "./combat-item-checks.mjs"
import { exerciseRaces, exerciseRaceChoices, verifyRaceBuild } from "./combat-race-checks.mjs"
import { exerciseFeatures } from "./combat-feature-checks.mjs"
import { loadHeroCatalog, buildHero } from "../scripts/heroes/hero-factory.mjs"
import { FoundryActorAdapter as Adapter } from "../scripts/foundry-actor-adapter.mjs"
import { EncounterSimulator } from "../scripts/combat-simulator.mjs"
import { captureScene } from "../scripts/scene/scene.mjs"
import { srdSources } from "../scripts/srd/sources.mjs"
import { describeSrdItem } from "../scripts/srd/rules.mjs"
import { installedOrigins } from "./combat-origin-index.mjs"
import { applyCastReviews, auditPreset, classIds, required, evidenceIds, validEvidence, assess, auditCast, inventoryProbe } from "./combat-readiness.mjs"

const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex")
const json=async path=>JSON.parse(await readFile(path,"utf8"))
const scene=captureScene({
    id:"control",width:1200,height:600,grid:{type:1,size:100,distance:5,units:"ft"},
    environment:{globalLight:{enabled:true,bright:true}},
    walls:Array.from({length:6},(_,i)=>({id:"wall"+i,c:[500,i*100,500,(i+1)*100],
        move:20,sight:20,sound:20,light:20,door:i===3?1:0,ds:0}))
})

export async function exercise(catalog,id,level,templates) {
    const row={id,level,issues:[]}
    try {
        const actor=await buildHero(catalog,{classId:id,level})
        if (level===20) templates.set(id,actor)
        const before=hash([actor,scene])
        const hero=Adapter.fromActor(actor,{team:"party",trial:true,source:{position:{x:3,y:3}}})
        const race=catalog.heroes.get(id).items.find(i=>i.type==="race")
        verifyRaceBuild(catalog.get(race._stats.compendiumSource),hero,actor,level,catalog.heroes.get(id))
        Object.assign(row,auditPreset(actor.items,hero.srd?.coverage))
        if (!row.presetVerified) row.issues.push("Расхождение источников умений и подготовленных заклинаний")
        if (hero.srd?.untrainedArmor || hero.srd?.untrainedShield) row.issues.push("Стартовый доспех без владения")
        if (hero.level!==level || hero.srd?.classes[id]!==level || !(hero.maxHP>0)) row.issues.push("Импорт класса или хитов")
        const enemy=Adapter.fromManualRow({id:"foe",name:"Страж",maxHP:32,ac:13,attackBonus:4,damageFormula:"1d6+2"},"enemy")
        enemy.start=true
        enemy.position={x:7,y:3}
        const sim=new EncounterSimulator({scene,combatants:[hero,enemy],options:{
            seed:"acceptance-"+id+"-"+level,maxRounds:30,useInitiative:false,showDebugRun:true}})
        const initial=hash(sim.combatants)
        const {result,choices,resources,costVerified,issues}=observeTrial(sim)
        row.issues.push(...issues)
        const pc=result.party[0]
        Object.assign(row,{winner:result.winner,rounds:result.rounds,actions:pc?.actionUses,resources,
            resourceUses:pc?.resourceUses,choices,costVerified})
        if (!choices.length) row.issues.push("Нет подтверждённого выбора ИИ")
        if(!["party","enemy"].includes(result.winner)) row.issues.push(result.winner)
        const opening=result.events.findIndex(e=>e.type==="door" && e.doorId==="wall3" && e.open && e.actorId===pc?.id)
        if(opening<0) row.issues.push("Герой не открыл дверь")
        if(!pc?.turns || !result.events.some((e,i)=>i>opening && e.type==="action" && e.actorId===pc.id)) row.issues.push("Нет действия после открытия")
        if([...result.party,...result.enemies].some(c=>!(c.currentHP>=0 && c.currentHP<=c.maxHP))) row.issues.push("Хиты")
        if(!isDeepStrictEqual(result,sim.runOnce(0))) row.issues.push("Расхождение повтора")
        if(initial!==hash(sim.combatants) || before!==hash([actor,scene])) row.issues.push("Изменён источник")
    } catch(error) {
        row.issues.push(String(error.message).slice(0,220))
    }
    return row
}

function inventory(doc,sources) {
    const item=inventoryProbe(doc)
    const uuid="Compendium.dnd5e.items.Item."+item._id
    const s=item.system
    const activities=Object.values(s.activities??{})
    const cast=activities.filter(a=>a.type==="cast")
    const row={uuid,key:s.identifier,name:item.name,type:item.type,casts:[],activities:activities.map(a=>a.type)}
    row.magical=Boolean(s.rarity || s.properties?.includes("mgc") || s.magicalBonus || s.attunement)
    if(!cast.length && item.type!=="consumable") return row
    item.id=item._id
    item._stats={...item._stats,compendiumSource:uuid}
    Object.assign(s,{equipped:true,attuned:true,identified:true,quantity:1})
    const classes=["druid","wizard"].map(identifier=>({type:"class",system:{identifier,levels:5}}))
    const actor=Adapter.fromActor({type:"character",id:"probe",items:[item,...classes],system:{attributes:{hp:{value:50,max:50}}}})
    const actions=actor.actions.filter(a=>a.sourceId===item.id && a.tags.includes("magicItem") && a.executable && !a.disabled)
    const byId=new Map(actions.map(x=>[x.id,x]))
    const random=actions.find(a=>a.srd?.key==="wand-of-wonder")
    row.casts=cast.map(a=>auditCast(a,byId.get(item.id+"-"+a._id),row.key,sources,random))
    row.healing=actions.some(a=>a.type==="heal")
    return row
}

async function run() {
    const [input,output]=process.argv.slice(2)
    const report=await json(input)
    const data=await readPacks(["classes","heroes","subclasses","classfeatures","spells","rules","races","items","tables","monsters"])
    for(const docs of Object.values(data)) docs.sort((a,b)=>a._id.localeCompare(b._id,"en"))
    report.fingerprint=hash([report.codeHash,hash(data)])
    report.summonBaseline=installedSummons
    report.summonChecks=exerciseSummons(data.monsters)
    report.bestiaryBaseline=installedBestiary
    report.bestiaryChecks=exerciseBestiary(data.monsters,report.summonChecks)
    const packs=heroPackMap(data)
    globalThis.CONFIG={Actor:{documentClass:TestActor}}
    globalThis.game={system:{id:"dnd5e"},user:{isGM:false},packs}
    const catalog=await loadHeroCatalog()
    report.sources=srdSources.map(describeSrdItem)
    const index=new Set(report.sources.map(s=>s.uuid))
    const actual=new Set()
    for (const [pack,type] of [["spells","spell"],["classfeatures","feat"]]) {
        for (const item of data[pack]) if(item.type===type) actual.add("Compendium.dnd5e."+pack+".Item."+item._id)
    }
    report.drift=[...index.symmetricDifference(actual)]
    report.monsterChecks=await exerciseMonsters(catalog,data.monsters)
    report.spellChecks=await exerciseSpells(catalog,data.spells,report.sources)
    report.heroes=[]
    const templates=new Map()
    for (const id of classIds) for (let level=1;level<=20;level++) report.heroes.push(await exercise(catalog,id,level,templates))
    report.featureChecks=await exerciseFeatures(catalog,data,report.sources,templates)
    Object.assign(report,await exerciseRaces(catalog,data.races,templates))
    report.raceChoices=await exerciseRaceChoices(catalog,data.races)
    const sources=new Map(report.sources.map(s=>[s.uuid,s]))
    report.items=data.items.filter(i=>i.system && i.system.source?.rules!=="2024").map(i=>inventory(i,sources))
    report.originBaseline=installedOrigins
    report.itemChecks=exerciseItems(data.items)
    report.castChecks=exerciseCasts(report.items,data,templates)
    report.evidence={}
    report.expectedChecks={}
    for (const key of required) {
        const scenarios=report.expectedChecks[key]=evidenceIds(key,report)
        let record
        try {record=await json("docs/combat-evidence/"+key+".json")}
        catch(e) {if(e.code!=="ENOENT") throw e}
        const live=key==="world" || key==="performance"
        report.evidence[key]=validEvidence(record,report.fingerprint,scenarios,live?report:undefined)
        if (live && report.evidence[key]) {
            const evidence=report.liveEvidence??={}
            if (key==="performance" && evidence.world && evidence.world.worldId!==record.runtime.worldId)
                report.evidence[key]=false
            else evidence[key]={worldId:record.runtime.worldId,observedAt:record.observedAt}
        }
        if (key==="equipment") applyCastReviews(report,record?.checks ?? [])
    }
    Object.assign(report,assess(report))
    await writeFile(output,JSON.stringify(report,null,2)+"\n")
    console.log("Герои",report.progress.heroes.count,"из",report.progress.heroes.total)
    console.log(report.blockers.join("\n"))
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) await run()
