// Uses the same adapter, initiative, scene, AI and result validation as the serial and worker runs.
import {createHash} from "node:crypto"
import {isDeepStrictEqual} from "node:util"
import {pathToFileURL} from "node:url"
import {readPacks,heroPackMap} from "../tests/heroes/srd-fixture.mjs"
import {TestActor} from "../tests/heroes/test-actor.mjs"
import {rawMonster} from "../tests/srd/monster-fixture.mjs"
import {buildHero,loadHeroCatalog} from "../scripts/heroes/hero-factory.mjs"
import {FoundryActorAdapter as Adapter} from "../scripts/foundry-actor-adapter.mjs"
import {calculateEncounterDifficulty} from "../scripts/encounter-math.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {EncounterSimulator,SimulationOptions} from "../scripts/combat-simulator.mjs"
import {originalTeam} from "../scripts/srd/core.mjs"
import {isTurning} from "../scripts/srd/compulsion.mjs"
import {replayPace} from "../scripts/combat/tempo.mjs"
import {expectedParticipants,validResult} from "../scripts/combat/run-result.mjs"

const squads=[
    ["fighter","cleric","rogue","wizard"],
    ["barbarian","bard","sorcerer","druid"],
    ["paladin","monk","ranger","warlock"]
]
const encounters=[
    ["red",17,"Adult Red Dragon"],["blue",9,"Young Blue Dragon"],
    ["surf",10,"Air Elemental","Water Elemental"],["rock",10,"Fire Elemental","Earth Elemental"],
    ["crypt",8,"Ghost","Wraith"],["vampire",13,"Vampire"],["archmage",12,"Archmage"],["lich",20,"Lich"]
]
const position=(x,y)=>({x,y,elevation:0,levelId:"base"})
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex")
const withoutLog=({debugLog,events,...result})=>result
const doorWalls=[[0,5],[5,8],[8,13]].map(([a,b],i)=>({id:"w"+i,c:[900,a*100,900,b*100],
    sound:20,move:20,sight:20,light:20,door:i===1?1:0,ds:0}))

function snapshot(map,trialParticipants) {
    const grid={type:1,size:100,distance:5,units:"ft"}
    const tokens=trialParticipants?.map(t=>({
        id:t.tokenId,name:t.name,disposition:t.team==="party"?1:-1,
        x:t.position.x*grid.size,y:t.position.y*grid.size,elevation:t.position.elevation,
        width:t.size.width,height:t.size.height
    }))
    return captureScene({id:map,width:2400,height:1300,grid,tokens,
        walls:map==="door"?doorWalls:[],levels:[{id:"base",elevation:{bottom:0,top:100}}],
        environment:{globalLight:{enabled:map!=="dark",bright:map!=="dark"}}})
}

function unit(doc,id,team,point,trial=false){
    return Object.assign(Adapter.fromActor(doc,{team,source:{position:point},trial}),
        {id,baseId:id,tokenId:id,position:point,start:true,...(trial && {hero:true})})
}

export function mediumPreset(row,{combatants,scene,options}) {
    if (!combatants.some(t=>t.hero) || scene.tokens.length!==combatants.length)
        throw Error("Для импорта нужен пробный бой со снимком токенов")
    const map={open:"Открытая площадка",door:"Проход с дверью",dark:"Темнота"}[row.map]
    return {version:2,workerCount:"0",combatants,scene:{...scene,
        name:map+" · "+row.foes.join(" + ")+" · уровень "+row.level},
        options:new SimulationOptions({...options,iterations:3,chunkSize:2,
            showDebugRun:true,showDecisionReasons:true})}
}

export function limitReason(sim,combatants,deathSaves) {
    // Compare the same victory check with and without the death-save rule.
    // No world is passed, so reading the result cannot trigger observation.
    if (deathSaves && sim.getWinner({combatants,options:{useDeathSaves:false}})==="enemy" &&
        sim.getWinner({combatants,options:{useDeathSaves:true}})===null) return "death-saves"
    const opponents=combatants.filter(t=>!t.dead && !t.srdFamiliarOf && t.engaged!==false &&
        originalTeam(t)==="enemy" && (t.currentHP>0 || t.srdRegenerating))
    if (opponents.length && opponents.every(t=>t.srdEffects?.some(e=>isTurning(e.key) && !e.removed)))
        return "turned"
}

// Observe real payment and action windows. No choices or rolls are injected.
function observe(sim,row,foes) {
    let last,turn
    const play=sim.playTurn,consume=sim.consumeAction
    const issue=msg=>{if(row.issues.length<6)row.issues.push(msg)}
    sim.playTurn=function(s,t,...args) {
        last=s
        const previous=turn
        turn={actor:t,bonus:0,spells:[]}
        const done=play.call(this,s,t,...args)
        const casts=turn.spells
        if (turn.bonus>1) issue("bonus "+t.id)
        if (casts.some(a=>a.actionSlot==="bonus") && casts.some(a=>a.actionSlot!=="bonus" &&
            (a.spellLevel>0 || a.srd?.castTurns>1 || a.actionSlot==="reaction"))) issue("spell combination "+t.id)
        if (Object.values(t.spellSlots??{}).some(x=>x.value<0) || Object.values(t.pools??{}).some(x=>x<0 || Number.isNaN(x)))
            issue("resources "+t.id)
        row.turns++
        turn=previous
        return done
    }
    function mark(t,label,group=row.moves) {
        const name=foes.get(t.baseId)
        if (!name) return
        const moves=group[name]??=[]
        if (!moves.includes(label)) moves.push(label)
    }
    // Effect checks listen to the same hit points and conditions that resolve
    // the turn. A cast that was countered or missed is not a successful hit.
    let incoming,legendary=false
    const damage=sim.applyDamage,condition=sim.applyCondition,emit=sim.emit,windows=sim.resolveLegendaryActions
    sim.resolveLegendaryActions=function(...args) {
        legendary=true
        try {return windows.apply(this,args)} finally {legendary=false}
    }
    function applied(t,label) {
        mark(t,label,row.effects)
        if (legendary) mark(t,"legendary:"+label,row.effects)
    }
    sim.applyCondition=function(s,t,target,a) {
        const result=condition.call(this,s,t,target,a)
        if (result && t && foes.has(t.baseId) && !foes.has(target.baseId)) applied(t,"condition:"+a.conditionPayload.id)
        if (result && t===target && a.srd?.wingAttack) issue("self prone "+t.id)
        return result
    }
    sim.applyDamage=function(s,t,target,a,...args) {
        const previous=incoming
        incoming=a
        try {return damage.call(this,s,t,target,a,...args)} finally {incoming=previous}
    }
    sim.emit=function(s,type,t,data) {
        if (t && foes.has(t.baseId)) {
            if (type==="damage" && (data.countedDamage ?? data.amount)>0 && incoming) {
                if (data.targetId===t.id && (incoming.srd?.wingAttack || incoming.srd?.disruptLife))
                    issue("self damage "+t.id)
                if (data.targetId!==t.id) applied(t,"damage:"+incoming.name)
                row.dealt+=data.countedDamage ?? data.amount
            } else if (type==="possess" || type==="ignite" || type==="aging") applied(t,type)
        }
        if (type==="door" && data.open) row.openings++
        return emit.call(this,s,type,t,data)
    }
    const attack=sim.resolveAttackDamage
    sim.resolveAttackDamage=function(s,t,target,a,roller,stats,part=a,...args) {
        const hit=attack.call(this,s,t,target,a,roller,stats,part,...args)
        if(hit) mark(t,"hit:"+(part.name??a.name))
        return hit
    }
    sim.consumeAction=function(t,a,options) {
        const name=foes.get(t.baseId)
        const spell=a.tags?.includes("spell") || a.consumesSpellSlot || a.srd?.castTurns>1
        if (turn?.actor===t) {
            if (a.actionSlot==="bonus") turn.bonus++
            if (spell) turn.spells.push(a)
            if (a.actionSlot==="action" && !options?.withinAttack && t.actionSlotsRemaining<1 &&
                !t.srdEffects?.some(e=>e.key==="haste")) issue("extra action "+t.id)
        }
        if(name) mark(t,(a.actionSlot==="legendary"?"legendary:":"")+(spell?"spell:":"")+a.name)
        const before=t.legendaryActionsRemaining
        const legendaryCost=a.actionSlot==="legendary" ? a.legendaryCost : 0
        if (legendaryCost && (!Number.isInteger(before) || before<legendaryCost)) issue("legendary overspend "+t.id)
        const value=consume.call(this,t,a,options)
        if (legendaryCost && t.legendaryActionsRemaining!==before-legendaryCost) issue("legendary budget "+t.id)
        return value
    }
    return ()=>{
        if(!last) return issue("no turn")
        for(const t of last.combatants) {
            if(t.dead || !t.currentHP || t.excluded || t.srdIsolated || t.srdBanished)continue
            if(!last.world.canPlace(t,t.position,last.combatants))issue("position "+t.id)
        }
        return last.combatants
    }
}

export function reviewMediumOutcome(row,result,profile,classifyLimit) {
    const {winner,winnerReason,rounds}=result
    const roundLimit=winner==="timeout" && winnerReason!=="bothSidesOut"
    const {gap,lastHit}=replayPace(result)
    Object.assign(row,{winner,winnerReason,rounds,roundLimit,gap,lastHit})
    if (!lastHit) row.issues.push("no damage")
    if (!roundLimit) {
        if (!["party","enemy","timeout"].includes(winner)) row.issues.push(winner)
        return
    }
    row.atLimit=classifyLimit()
    if (rounds!==row.limit || profile!=="window" && !row.atLimit) row.issues.push(winner)
    if (!row.atLimit) {
        row.atLimit=rounds-lastHit>=4 ? "unexplained" : "recent-damage"
        if (row.atLimit==="unexplained") row.issues.push("stalled at limit")
    }
}

function exercise(row,combatants,seed,inspect,profile,trial) {
    const snap={combatants,scene:snapshot(row.map,trial?combatants:null),options:{seed:"medium:"+row.label+":"+seed,
        showDebugRun:false,...(profile==="window"?{}:{useDeathSaves:true,maxRounds:30})}}
    const before=digest(snap)
    const sim=new EncounterSimulator(snap)
    Object.assign(row,{limit:sim.options.maxRounds,deathSaves:sim.options.useDeathSaves,seed:sim.options.seed})
    const end=observe(sim,row,new Map(row.foes.map((name,i)=>["npc"+i,name])))
    const started=performance.now()
    const actual=sim.runOnce(0)
    row.ms=Math.round(performance.now()-started)
    const final=end()
    if(!validResult(actual,row.limit,expectedParticipants(sim)))row.issues.push("invalid result")
    const copy=structuredClone(snap)
    copy.options.showDebugRun=true
    const play=new EncounterSimulator(copy).runOnce(0)
    if(!isDeepStrictEqual(withoutLog(actual),withoutLog(play))) row.issues.push("replay")
    if(before!==digest(snap))row.issues.push("mutation")
    reviewMediumOutcome(row,play,profile,()=>final && limitReason(sim,final,row.deathSaves))
    inspect?.(row,play,snap)
}

export async function withMediumPacks(work) {
    const data=await readPacks()
    const packs=heroPackMap(data)
    const game=globalThis.game,config=globalThis.CONFIG
    try {
        globalThis.CONFIG={Actor:{documentClass:TestActor}}
        globalThis.game={system:{id:"dnd5e"},user:{isGM:false},packs}
        return await work(await loadHeroCatalog())
    } finally {
        globalThis.game=game
        globalThis.CONFIG=config
    }
}

export async function exerciseMedium({filter="",seed=1,inspect,profile="extended",trial=false,weaponKit="level",choicesFor}={}) {
    if (!["extended","window"].includes(profile)) throw Error("Unknown profile "+profile)
    return withMediumPacks(async catalog=>{
        const rows=[]
        for (const [kind,level,...foes] of encounters) {
            if (filter && !filter.startsWith(kind) && !kind.startsWith(filter)) continue
            const monsters=[]
            for (const name of foes) monsters.push(await rawMonster(name))
            for(const [index,party] of squads.entries()) {
                let heroes
                for (const map of ["open","door","dark"]) {
                    const label=[kind,index,map].join("/")
                    if (!label.startsWith(filter)) continue
                    const row={label,party,level,map,foes,moves:{},effects:{},turns:0,dealt:0,openings:0,issues:[]}
                    rows.push(row)
                    const rating=calculateEncounterDifficulty({party:[{level,count:party.length}],
                        monsters:monsters.map(m=>({cr:m.system.details.cr,count:1}))})
                    if (rating.difficulty!=="Средне") row.issues.push(rating.difficulty+" "+rating.adjustedXp)
                    if(!heroes){
                        heroes=[]
                        for(const classId of party) heroes.push(await buildHero(catalog,{
                            classId,level,choices:{weaponKit,...choicesFor?.(classId,level)}
                        }))
                    }
                    const combatants=heroes.map((hero,i)=>unit(hero,party[i],"party",position(2,2+3*i),trial))
                    monsters.forEach((m,i)=>combatants.push(unit(m,"npc"+i,"enemy",position(14,monsters.length===1?5:3+5*i))))
                    try {exercise(row,combatants,seed,inspect,profile,trial)}
                    catch(e){row.issues.push(e.stack?.split("\n").slice(0,3).join(" ")??String(e))}
                }
            }
        }
        return rows
    })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const profile=process.argv[4] ?? "extended",seed=process.argv[3] ?? 1
    const rows=await exerciseMedium({filter:process.argv[2]==="all"?"":process.argv[2],seed,profile})
    const broken=rows.filter(r=>r.issues.length)
    const count=key=>rows.reduce((s,r)=>s+(r[key]||0),0)
    console.log(JSON.stringify({profile,seed,cases:rows.length,ms:count("ms"),turns:count("turns"),rounds:count("rounds"),
        wins:rows.filter(r=>r.winner==="party").length,losses:rows.filter(r=>r.winner==="enemy").length,
        timeouts:rows.filter(r=>r.roundLimit).map(r=>[r.label,r.lastHit,r.atLimit]),openings:count("openings"),
        bothSidesOut:rows.filter(r=>r.winnerReason==="bothSidesOut").map(r=>r.label),
        gaps:rows.filter(r=>r.gap>=5).map(r=>[r.label,r.gap]),failed:broken.length,
        examples:broken.slice(0,6).map(r=>[r.label,r.issues])}))
    const names=new Set(rows.flatMap(r=>r.foes))
    for (const name of names) console.log(name,[...new Set(rows.flatMap(r=>r.effects[name]??[]))].join(", "))
    if (broken.length || !rows.length) process.exitCode=1
}
