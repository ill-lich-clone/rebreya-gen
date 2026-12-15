import {bestiaryAudit} from "./combat-bestiary-audit.mjs"
import { summonAudit } from "./combat-summon-audit.mjs"
import { installedOrigins,missingGroups } from "./combat-origin-index.mjs"
import { scenarios, confirmed } from "./combat-monster-scenarios.mjs"
import { wonderResults } from "../scripts/srd/wonder.mjs"

export const classIds = ["barbarian","bard","cleric","druid","fighter","monk","paladin","ranger","rogue","sorcerer","warlock","wizard"]
export const monsterCases=scenarios(classIds)
export const gates = {
    rules:["actions","passives","progression","noncombat","reactions","costs","targeting"],
    equipment:["charges","attunement","consumables","passives","restrictions"],
    world:["main","launcher","save-actor","scene","reinforcements","lighting","replay","cancel","isolation"],
    performance:["4v4","responsiveness","workers"]
}
export const required=Object.keys(gates)
export function evidenceIds(key,report) {
    const ids=[...gates[key]]
    if(key==="rules") ids.push(...report.sources.filter(r=>r.status!=="excluded").map(r=>r.uuid),
        ...(report.races ?? []).map(r=>r.uuid))
    if(key==="equipment") for(const item of report.items) {
        if(item.magical || item.healing || item.casts.length) ids.push(item.uuid)
        for(const c of item.casts) ids.push(item.uuid+"/"+c.id)
    }
    return ids
}
export function validEvidence(record,fingerprint,scenarios=[],versions) {
    if(!record || record.fingerprint!==fingerprint || !Array.isArray(record.checks)) return false
    if (versions) {
        const {runtime,observedAt}=record
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(observedAt) ||
            !(Date.parse(observedAt)<=Date.now()) || runtime?.mainActive!==true ||
            runtime.genActive!==true || typeof runtime.worldId!=="string" || !runtime.worldId.trim() ||
            runtime.systemId!=="dnd5e" || !/^14\.\d+$/.test(runtime.foundry) ||
            ["gen","main","system","foundry"].some(k=>!versions[k] || runtime[k]!==versions[k])) return false
    }
    const ids=new Set(record.checks.map(c=>c?.scenario))
    return record.checks.length>0 &&
        record.checks.every(c=>c?.passed===true && [c.scenario,c.expected,c.observed].every(v=>typeof v==="string" && v.trim())) &&
        scenarios.every(id=>ids.has(id))
}

const implemented=new Set(["active","passive","engine"])
const outsideCombat=["choice","noncombat","excluded"]
const accepted=new Set([...implemented,...outsideCombat])
const ratio=(count,total)=>({count,total,percent:total ? Math.round(1000*count/total)/10 : null})
export const combatSpell=s=>s.type==="spell" && !outsideCombat.includes(s.status)
export const combatFeature=s=>s.type==="feat" && !outsideCombat.includes(s.status)
const outcomes=new Set(["damage","healing","defense","effect","condition","movement","summon","scene","detection","reaction","time"])
const featureOutcomes=new Set([...outcomes,"attack","ability","progression","resource","casting","initiative","check"])
function featureRuns(sources,checks=[]) {
    const successful=new Map(checks.filter(c=>c.triggered===true && c.key && c.issues?.length===0 &&
        c.observed?.some(k=>featureOutcomes.has(k))).map(c=>[c.uuid,c.key]))
    const features=sources.filter(combatFeature)
    return ratio(features.filter(s=>successful.has(s.uuid) && successful.get(s.uuid)===s.key).length,features.length)
}
function spellRuns(sources,checks=[]) {
    const successful=new Set(checks.filter(c=>c.triggered===true && c.issues?.length===0 &&
        c.observed?.some(k=>outcomes.has(k))).map(c=>c.uuid))
    const spells=sources.filter(combatSpell)
    return ratio(spells.filter(s=>successful.has(s.uuid)).length,spells.length)
}
function castRuns(items,checks=[],verifiedItems) {
    const successful=new Map(checks.filter(c=>c.uuid && c.id && c.spell && c.triggered===true &&
        c.sourceIntact===true && c.costVerified===true && c.slotVerified===true && c.issues?.length===0 &&
        c.observed?.some(k=>outcomes.has(k))).map(c=>[[c.uuid,c.id,c.spell].join("/"),c]))
    let count=0,total=0
    for (const {uuid,casts} of items) for (const cast of casts) {
        if (!cast.imported) continue
        total++
        const id=[uuid,cast.id,cast.spell].join("/")
        const row=successful.get(id)
        const scaling=row?.scaling
        if (cast.scalable && !(scaling?.verified===true && scaling.charges>1 && scaling.remaining>=0 && scaling.damage>0)) continue
        if (successful.delete(id)) {
            count++
            verifiedItems?.add(uuid)
        }
    }
    return ratio(count,total)
}

function decisions(rows=[],field="ai") {
    const trials=rows.map(row=>row[field]).filter(ai=>ai?.candidates?.length)
    const chosen=trials.filter(ai=>ai.selected===true && ai.costVerified!==false && !ai.issues?.length &&
        ai.used?.some(id=>ai.candidates.includes(id)))
    return ratio(chosen.length,trials.length)
}

// Read the expected UUIDs from the completed Actor independently of the combat adapter.
export function auditPreset(items,coverage=[]) {
    const expected=new Set(), available=new Set()
    let valid=true
    for(const item of items){
        const {type,system:s={}}=item
        if(type!=="feat" && type!=="spell") continue
        const uuid=item._stats?.compendiumSource || item.flags?.dnd5e?.sourceId
        if(type==="feat" && uuid?.startsWith("Compendium.dnd5e.races.")) continue
        if(type==="spell" && Number(s.level)!==0 && !(s.prepared!=null ? Number(s.prepared)>0 :
            s.preparation?.prepared || ["always","atwill","innate","pact"].includes(s.method ?? s.preparation?.mode))) continue
        if(!uuid) valid=false
        else expected.add(uuid)
    }
    const limited=new Set()
    for (const row of coverage) if(row.available) {
        available.add(row.uuid)
        if (!accepted.has(row.status)) limited.add(row.uuid)
    }
    const preset=[...expected]
    return {preset,...(limited.size?{presetLimits:[...limited]}:{}),presetVerified:valid && preset.length>0 && expected.size===available.size &&
        preset.every(uuid=>available.has(uuid))}
}

// Count each rule once on the build that prepared it, even when the import failed.
// This is not a measure of how often players choose a spell or the AI uses it.
function presetUsage(heroes,rules,builds) {
    const counted=new Set(), pending=new Map()
    let count=0,total=0
    for (const hero of heroes) {
        const build=hero.id+"/"+hero.level
        if (counted.has(build) || !Array.isArray(hero.preset) || !hero.preset.length) continue
        if (!validLevel(hero) || builds.has(build) && builds.get(build)!==hero) continue
        const failed=!builds.has(build)
        if (failed && hero.presetVerified===true && hero.issues?.length && balanced(hero) && hero.preset.every(id=>rules.has(id))) continue
        counted.add(build)
        for (const uuid of new Set(hero.preset)) {
            const rule=rules.get(uuid)
            if (outsideCombat.includes(rule?.status)) continue
            total++
            if (!failed && implemented.has(rule?.status) && !hero.presetLimits?.includes(uuid)) {
                count++
                continue
            }
            if (!pending.has(uuid)) pending.set(uuid,{uuid,key:rule?.key ?? uuid,builds:0,classes:new Set()})
            const item=pending.get(uuid)
            item.builds++
            item.classes.add(hero.id)
        }
    }
    const presetPartial=[...pending.values()].map(p=>({...p,classes:[...p.classes].sort()}))
        .sort((a,b)=>b.builds-a.builds || a.key.localeCompare(b.key))
    return {presets:ratio(count,total),presetCount:counted.size,presetPartial}
}

// A witnessed property is a lower bound. It cannot certify the entire item.
function observedSources(sources,checks,extra) {
    const index=new Map(sources.filter(s=>s.uuid && s.key).map(s=>[s.uuid,s]))
    const found=new Set()
    for (const c of checks) {
        const source=index.get(c.uuid)
        if (source && c.key===source.key && c.triggered===true && c.sourceIntact===true &&
            c.issues?.length===0 && c.observed?.some(k=>featureOutcomes.has(k)) && extra(c,source)) found.add(c.uuid)
    }
    return found
}

function raceChoiceProgress(kinds,checks) {
    const races=new Map(kinds.map(s=>[s.uuid,s]))
    const verified=new Set()
    for (const c of checks) {
        const race=races.get(c.uuid)
        if (race?.recognized && c.key===race.key && classIds.includes(c.id) && [1,20].includes(c.level) &&
            c.verified===true && c.sourceIntact===true && c.issues?.length===0) verified.add(c.id+"/"+c.level+"/"+c.uuid)
    }
    return ratio(verified.size,kinds.length*classIds.length*2)
}

export function originProgress({races=[],raceChecks=[],raceChoices=[],itemChecks=[],items,castChecks,sources,featureChecks},expected=installedOrigins) {
    const optional=sources.filter(s=>s.type==="feat" && s.context==="feat")
    const kinds=races.filter(r=>r.type==="race")
    const traits=races.filter(r=>r.type==="feat")
    const combat=traits.filter(r=>r.status!=="noncombat")
    const tested=observedSources(races,raceChecks,(c,source)=>source.recognized===true &&
        (source.type!=="race" || c.observed.includes("progression")))
    const witnessed=rows=>ratio(rows.filter(s=>tested.has(s.uuid)).length,rows.length)
    const magic=items.filter(i=>i.magical)
    const verified=observedSources(magic,itemChecks,c=>c.costVerified===true && c.restrictionsVerified===true)
    const itemProperties=ratio(verified.size,Math.max(itemChecks.length,expected?.properties?.total ?? 0))
    const uses=castRuns(items,castChecks,verified)
    const identified=magic.filter(i=>i.uuid)
    const listed=new Map(identified.map(i=>[i.uuid,i]))
    const magicTotal=Math.max(listed.size,expected?.magic?.total ?? 0)
    const pendingItems=[...listed.values()].filter(i=>!verified.has(i.uuid))
        .map(({uuid,key,type})=>({uuid,key:key || uuid,type:type || "other"}))
    return {
        raceBuilds:witnessed(kinds),racialRuns:witnessed(combat),raceChoices:raceChoiceProgress(kinds,raceChoices),
        racialImports:ratio(traits.filter(r=>r.recognized===true).length,traits.length),
        racialNoncombat:traits.length-combat.length,
        optionalFeats:ratio(optional.filter(r=>implemented.has(r.status)).length,optional.length),
        optionalRuns:featureRuns(optional,featureChecks),
        magicItems:ratio(listed.size-pendingItems.length,magicTotal),
        pendingItems,missingItems:magicTotal-listed.size,duplicateItems:identified.length-listed.size,
        itemProperties,castRuns:uses
    }
}

function validLevel(h) {
    return classIds.includes(h.id) && Number.isInteger(h.level) && h.level>=1 && h.level<=20
}

function verifiedBuilds({heroes,sources}) {
    const catalog=new Set(sources.map(s=>s.uuid))
    const verified=new Map()
    for (const h of heroes) {
        if (!validLevel(h) || !Array.isArray(h.issues) || h.issues.length || !balanced(h) ||
            h.presetVerified!==true || !Array.isArray(h.preset) || !h.preset.length ||
            !h.preset.every(id=>catalog.has(id))) continue
        const key=h.id+"/"+h.level
        if (!verified.has(key)) verified.set(key,h)
    }
    return verified
}

function classSummary(builds) {
    return classIds.map(id=>{
        const row={id,count:0,party:0,enemy:0,missing:[]}
        for(let level=1;level<=20;level++) {
            const h=builds.get(id+"/"+level)
            if (!h) row.missing.push(level)
            else {
                row.count++
                if (h.winner==="party" || h.winner==="enemy") row[h.winner]++
            }
        }
        return row
    })
}

function audits(report,origins,expectedBestiary,expectedSummons) {
    return {origins:originProgress(report,origins),changed:missingGroups(report,origins),
        summons:summonAudit(report,expectedSummons),bestiary:bestiaryAudit(report,expectedBestiary)}
}

// Assess a single immutable snapshot once in the full verifier. Standalone
// callers (including fixtures) can still evaluate either view independently.
export function assess(report) {
    const evidence=audits(report)
    return {progress:statistics(report,evidence),blockers:issuesFor(report,evidence)}
}
export function progress(report,expectedOrigins,expectedBestiary) {
    return statistics(report,audits(report,expectedOrigins,expectedBestiary))
}
function statistics(report,{origins,changed,summons,bestiary}) {
    const {sources,drift=[],heroes,items,spellChecks,featureChecks,castChecks,monsterChecks}=report
    const complete=confirmed(monsterChecks,monsterCases)
    const shareCases=size=>{
        const cases=monsterCases.filter(c=>c.classes.length===size)
        return ratio(cases.filter(c=>complete.has(c.id)).length,cases.length)
    }
    const outside=Object.fromEntries(outsideCombat.map(key=>[key,sources.filter(s=>s.status===key).length]))
    const rules=new Map(sources.map(s=>[s.uuid,s]))
    for (const uuid of drift) if (!rules.has(uuid)) rules.set(uuid,{uuid,type:uuid.includes(".spells.")?"spell":"feat",status:"gap"})
    const relevant=[...rules.values()].filter(s=>!outsideCombat.includes(s.status))
    function share(type) {
        const rows=type ? relevant.filter(r=>r.type===type) : relevant
        return ratio(rows.filter(r=>implemented.has(r.status)).length,rows.length)
    }
    const builds=verifiedBuilds(report)
    const casts=items.flatMap(i=>i.casts)
    const combat=share(), npc=bestiary.stats, magic=origins.magicItems
    const inventory=ratio(combat.count+magic.count+npc.bestiaryCards.count,
        combat.total+magic.total+npc.bestiaryCards.total)
    if (bestiary.issues.length || !combat.total || changed.some(k=>["magic","properties","casts"].includes(k)) ||
        origins.missingItems || origins.duplicateItems || drift.length || rules.size!==sources.length)
        inventory.percent=null
    return {combat,spells:share("spell"),features:share("feat"),outside,inventory,...npc,
        pendingRules:relevant.filter(s=>!implemented.has(s.status))
            .map(({uuid,key,type,status})=>({uuid,key:key || uuid,type,status:status || "unknown"})),
        monsterDuels:shareCases(1),monsterGroups:shareCases(4),
        ...summons.stats,...presetUsage(heroes,rules,builds),...origins,
        heroes:ratio(builds.size,classIds.length*20),heroClasses:classSummary(builds),
        casts:ratio(casts.filter(c=>c.imported).length,casts.length),
        spellDecisions:decisions(spellChecks),featureDecisions:decisions(featureChecks),castDecisions:decisions(castChecks),
        spellSituations:decisions(spellChecks,"situational"),
        featureSituations:decisions(featureChecks,"situational"),castSituations:decisions(castChecks,"situational"),
        spellRuns:spellRuns(relevant,spellChecks),featureRuns:featureRuns(relevant,featureChecks)}
}
export function inventoryProbe(doc) {
    const item=structuredClone(doc)
    if(item._id==="wqVSRfkcTjuhvDyx") {
        for (const a of Object.values(item.system.activities)) {
            if(a.type==="cast" && a.consumption?.targets?.some(t=>t.type==="activityUses"))
                a.uses={...a.uses,max:"1",spent:0}
        }
    }
    return item
}

export function auditCast(activity,action,itemKey,sources,randomAction) {
    const spell=activity.spell?.uuid
    const source=sources.get(spell)
    const result=randomAction?.srd?.spells?.[source?.key]
    const rolled=itemKey==="wand-of-wonder" && randomAction?.srd?.key===itemKey &&
        result && result.uuid===spell && result.id===activity._id && wonderResults.some(([,key])=>key===source?.key)
    let category="unhandled"
    if(rolled) category="rolled"
    else if(action) category=action.srd?.requiresVictory?"conditional":"imported"
    else if(!source) category="unknown"
    else if(["noncombat","excluded"].includes(source.status)) category=source.status
    else if(itemKey==="wand-of-wonder") category="random"
    else if(itemKey==="ring-of-telekinesis" && source.key==="telekinesis") category="object"
    else if(itemKey==="amulet-of-the-planes" && source.key==="plane-shift") category="destination"
    const scalable=["wand-of-magic-missiles","wand-of-fireballs","wand-of-lightning-bolts"].includes(itemKey) &&
        activity.consumption?.scaling?.allowed===true
    return {id:activity._id,spell,spellKey:source?.key,imported:Boolean(action || rolled),category,...(scalable && {scalable:true})}
}

function agreedCast(source,cast,outcome) {
    return (outcome==="noncombat" || outcome==="excluded") && source?.type==="spell" &&
        source.status===outcome && source.key===cast.spellKey && cast.category===outcome
}

// Only the validated evidence for this fingerprint is eligible. A manual
// outcome cannot override the spell catalogue or stand in for an import.
export function applyCastReviews(report,checks) {
    const sources=new Map(report.sources.map(s=>[s.uuid,s]))
    const reviews=new Map()
    if (report.evidence?.equipment===true) for (const c of checks) {
        if (c.passed!==true || !c.expected?.trim() || !c.observed?.trim()) continue
        reviews.set(c.scenario,reviews.has(c.scenario)?null:c.outcome)
    }
    for (const item of report.items) for (const c of item.casts) {
        if (c.imported) continue
        const outcome=reviews.get(item.uuid+"/"+c.id)
        c.reviewed=agreedCast(sources.get(c.spell),c,outcome)
        if (c.reviewed) c.reviewOutcome=outcome
        else delete c.reviewOutcome
    }
}

function balanced(hero) {
    if (hero.costVerified!==true || !Array.isArray(hero.choices) || !hero.choices.length ||
        !hero.choices.every(c=>typeof c?.id==="string" && c.id.trim()) ||
        !hero.resourceUses || typeof hero.resourceUses!=="object" || Array.isArray(hero.resourceUses)) return false
    const costs=Object.values(hero.resourceUses), decisions=hero.choices.map(c=>c.spent)
    return [...costs,...decisions].every(v=>Number.isFinite(v) && v>=0) &&
        costs.reduce((sum,v)=>sum+v,0)===hero.resources && decisions.reduce((sum,v)=>sum+v,0)<=hero.resources
}

export function blockers(report,expectedSummons,expectedOrigins,expectedBestiary) {
    return issuesFor(report,audits(report,expectedOrigins,expectedBestiary,expectedSummons))
}
function issuesFor(report,{origins,changed,summons,bestiary}) {
    const {tests,heroes,sources,items,drift,evidence,spellChecks=[],featureChecks=[],castChecks=[],monsterChecks=[],
        races=[],raceChecks=[]}=report
    const issues=[]
    const {raceBuilds,racialRuns,racialImports,raceChoices,itemProperties}=origins
    if (!raceChoices.total || raceChoices.count!==raceChoices.total || report.raceChoices?.length!==raceChoices.total)
        issues.push("Не подтверждены сочетания класса и расы — "+raceChoices.count+"/"+raceChoices.total)
    const limited=heroes.filter(h=>h.presetLimits?.length)
    if (limited.length) issues.push("Локальные ограничения в сборках — "+limited.length)
    if (bestiary.issues.length) issues.push("Ошибка описи бестиария — "+bestiary.issues.join(", "))
    if (changed.length) issues.push("Изменился состав проверяемых источников — "+changed.join(", "))
    if (!itemProperties.total || itemProperties.count!==itemProperties.total)
        issues.push("Проверка свойств предметов не пройдена — "+itemProperties.count+"/"+itemProperties.total)
    if (![raceBuilds,racialRuns,racialImports].every(r=>r.total>0 && r.count===r.total) ||
        new Set(races.map(r=>r.uuid)).size!==races.length || raceChecks.length!==raceBuilds.total+racialRuns.total)
        issues.push("Не подтверждены расовые свойства и стартовые герои")
    if (summons.issues.length) issues.push("Проверка призывов — "+summons.issues.join(", "))
    const monsters=confirmed(monsterChecks,monsterCases)
    if (monsters.size!==monsterCases.length || monsterChecks.length!==monsterCases.length)
        issues.push("Не подтверждены бои с монстрами SRD — "+monsters.size+"/"+monsterCases.length)
    if (!(tests.total>0) || tests.passed!==tests.total ||
        ["failed","skipped","cancelled","todo"].some(k=>tests[k]!==0)) issues.push("Тесты не пройдены полностью")
    const keys=verifiedBuilds(report)
    const invalid=[...featureChecks,...spellChecks,...castChecks].filter(row=>
        [row.ai,row.situational].some(ai=>ai && (!ai.costVerified || ai.issues?.length)))
    if (invalid.length) issues.push("Не подтверждён расход ресурсов в пробах ИИ — "+invalid.length)
    const missing=classIds.flatMap(id=>Array.from({length:20},(_,i)=>id+"/"+(i+1))).filter(k=>!keys.has(k))
    if (missing.length || heroes.length!==240) issues.push("Не подтверждены сборки — "+missing.length)
    if (drift.length || !sources.some(s=>s.type==="spell") || !sources.some(s=>s.type==="feat"))
        issues.push("Расхождение каталога с паками")
    const runs=spellRuns(sources,spellChecks)
    if (runs.count!==runs.total || spellChecks.length!==runs.total) issues.push("Запуски заклинаний требуют проверки — "+runs.count+"/"+runs.total)
    const trials=featureRuns(sources,featureChecks)
    if (trials.count!==trials.total || featureChecks.length!==trials.total) issues.push("Испытания умений требуют проверки — "+trials.count+"/"+trials.total)
    for (const [type,label] of [["spell","Заклинания"],["feat","Умения"]]) {
        const n=sources.filter(s=>s.type===type && !accepted.has(s.status)).length
        if(n) issues.push(label+" с неполными или неизвестными правилами — "+n)
    }
    const casts=items.flatMap(i=>i.casts)
    const uses=castRuns(items,castChecks)
    if (uses.count!==uses.total || castChecks.length!==uses.total) issues.push("Проверено срабатываний Cast — "+uses.count+"/"+uses.total)
    const potions=new Set(items.filter(i=>i.healing).map(i=>i.key))
    if (["","greater-","superior-","supreme-"].some(k=>!potions.has("potion-of-"+k+"healing")))
        issues.push("Не все четыре зелья лечения доступны")
    const bySpell=new Map(sources.map(s=>[s.uuid,s]))
    const unresolved=casts.filter(c=>!c.imported && !(evidence.equipment===true && c.reviewed===true &&
        agreedCast(bySpell.get(c.spell),c,c.reviewOutcome))).length
    if(!casts.length || unresolved) issues.push("Требуют разбора Cast — "+unresolved)
    const titles={rules:"эффекты правил и тактика",equipment:"свойства и расход предметов",
        world:"игровой мир Foundry 14 с Main",performance:"скорость, отзывчивость и параллельный расчёт"}
    for (const key of required) if(evidence[key]!==true) issues.push("Нет актуального подтверждения — "+titles[key])
    return issues
}
