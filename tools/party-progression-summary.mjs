import {createHash} from "node:crypto"
import {readFileSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {gunzipSync} from "node:zlib"
import {paired} from "./party-progression-runs.mjs"
import {firstChange} from "./party-progression-observer.mjs"
import {makeVariant} from "./party-progression.mjs"
import {schedule} from "./party-progression-schedule.mjs"

const load=path=>JSON.parse(readFileSync(path))
const digest=o=>createHash("sha256").update(JSON.stringify(o)).digest("hex")
const players=new Map(["fighter","rogue","cleric","ranger","wizard"].map(id=>[id+"-0",id]))
const activation=new Set(["pay","pool","rider"])
const tactics=new Set(["hide","dash","dodge","disengage"])
const keyOf=(id,key)=>id+"/"+key
const count=(map,key,n=1)=>{map[key]=(map[key]??0)+n}
const invariant=(ok,why)=>{if(!ok)throw Error(why)}
const vector=records=>records.map(r=>r.outcome).join("")
const limit=3.15 // two-sided family-wise 95%, rounded up for 26 or 30 primary contrasts

export function summarize(rows){
    const info={n:rows.length,counts:{P:0,E:0,T:0,B:0,N:0},rounds:0,lengths:{},heroes:{},
        uses:{},fights:{},firstRound:{},tiers:{},slots:{},heals:{},aims:{},tactics:{},incoming:{},damageFromEnemies:{},enemyAttacks:{}}
    for(const {outcome,rounds,party,events} of rows){
        count(info.counts,outcome)
        info.rounds+=rounds
        count(info.lengths,rounds)
        for(const [id,turns,damage,healed,firstDrop] of party){
            const actor=info.heroes[id]??={turns:0,damage:0,healed:0,drops:0}
            actor.turns+=turns
            actor.damage+=damage
            actor.healed+=healed
            actor.drops+=Number(firstDrop>0)
        }
        const used=new Set()
        for(const [round,actor,type,key,detail,tier] of events){
            const id=players.get(actor)
            if(!id){
                if(type==="aim" && players.has(detail) && actor?.startsWith("npc")){
                    count(info.incoming,players.get(detail))
                    count(info.enemyAttacks,key)
                }
                if(type==="damage" && players.has(key) && actor?.startsWith("npc"))
                    count(info.damageFromEnemies,players.get(key),detail)
                continue
            }
            const label=keyOf(id,key)
            if(activation.has(type)){
                count(info.uses,label)
                if(!used.has(label)){
                    count(info.fights,label)
                    if(round===1)count(info.firstRound,label)
                    used.add(label)
                }
                if(type==="pay"){
                    count(info.tiers[label]??={},tier)
                    if(tier>0)count(info.slots,keyOf(id,tier))
                }
            }else if(type==="aim")count(info.aims,keyOf(id,detail))
            else if(type==="heal")count(info.heals,label,detail)
            else if(tactics.has(type))count(info.tactics,keyOf(id,type))
        }
    }
    return info
}

const context=info=>({counts:info.counts,rounds:info.rounds,heroes:info.heroes,slots:info.slots})
export function compare(full,off,skill=null){
    const pair=paired(vector(full),vector(off),limit)
    const before=summarize(full),after=summarize(off)
    const target=skill?keyOf(skill.id,skill.key):null
    if(target)invariant(!after.uses[target],"Omitted action was still active")
    const cmp={paired:pair,before:context(before),after:context(after),first:{},different:0,
        actors:{},direct:0,decisionChanges:0,replacements:{},examples:[],changedWithoutUse:0}
    if(target){
        cmp.used=before.fights[target]??0
        cmp.uses=before.uses[target]??0
        cmp.roundOne=before.firstRound[target]??0
        cmp.tiers=before.tiers[target]??{}
        cmp.otherChanges={}
        for(const k of new Set([...Object.keys(before.uses),...Object.keys(after.uses)])){
            const delta=(after.uses[k]??0)-(before.uses[k]??0)
            if(delta && k!==target)cmp.otherChanges[k]=delta
        }
    }
    const samples=new Map()
    for(let i=0;i<full.length;i++){
        const a=full[i],b=off[i]
        const first=firstChange(a.events,b.events)
        if(!first){
            invariant(a.outcome===b.outcome && a.rounds===b.rounds,"Unobserved divergent outcome at "+i)
            continue
        }
        cmp.different++
        const {kind,left,right}=first
        if(actingDecision(left,right,kind))cmp.decisionChanges++
        count(cmp.first,kind)
        const acting=players.get(left?.[1])
        if(acting)count(cmp.actors,acting)
        if(target && !a.events.some(e=>e[1]===skill.id+"-0" && activation.has(e[2]) && e[3]===skill.key))
            cmp.changedWithoutUse++
        const direct=kind==="replacement" && acting && (!target || keyOf(acting,left[3])===target)
        if(direct){
            cmp.direct++
            count(cmp.replacements,target?right[3]:acting+"/"+left[3]+" → "+right[3])
        }
        const sample={index:i,kind,left,right,full:a.outcome,other:b.outcome,rounds:[a.rounds,b.rounds]}
        if(direct && !samples.has("direct"))samples.set("direct",sample)
        if(kind==="target" && !samples.has("target"))samples.set("target",sample)
        const winner=a.outcome==="P"?"gain":"loss"
        if((a.outcome==="P")!==(b.outcome==="P") && !samples.has(winner))samples.set(winner,sample)
        if(!samples.has("any"))samples.set("any",sample)
    }
    cmp.examples=[...new Set(["direct","target","gain","loss","any"].map(k=>samples.get(k)).filter(Boolean))]
    return cmp
}

function actingDecision(a,b,kind){
    if(!a || !b || !players.has(a[1]) || a[1]!==b[1] || a[0]!==b[0])return false
    return ["replacement","target","move"].includes(kind) ||
        (["pay","aim","dash","dodge","hide","disengage","move"].includes(a[2]) &&
         ["pay","aim","dash","dodge","hide","disengage","move"].includes(b[2]))
}

function add(dst,src){
    for(const [key,n] of Object.entries(src)){
        if(typeof n==="number")count(dst,key,n)
        else add(dst[key]??={},n)
    }
}
function addPair(target,full,off,offset,skill){
    const {paired:counts,examples,...metrics}=compare(full,off,skill)
    invariant(counts.n===full.length,"Incomplete pair")
    target.a+=vector(full)
    target.b+=vector(off)
    add(target.metrics,metrics)
    for(const row of examples){
        const direct=row.kind==="replacement" && players.has(row.left[1]) &&
            (!skill || keyOf(players.get(row.left[1]),row.left[3])===keyOf(skill.id,skill.key))
        const code=direct?"direct":row.kind==="target"?"target":row.full===row.other?"other":
            row.full==="P"?"gain":row.other==="P"?"loss":"other"
        target.samples[code]??={...row,index:row.index+offset}
    }
}
const empty=()=>({a:"",b:"",metrics:{},samples:{}})
function finish(pair,primary){
    const {a,b,metrics,samples}=pair
    const change=paired(a,b,limit)
    if(!primary)change.interval=null
    return {...metrics,paired:change,examples:samples}
}
const contrasts=[...Array.from({length:10},(_,i)=>[i,i+1]),[0,10],[1,10],[5,10]]

// Only one block per slider position is live. Store the original battle
// indices for all examples even when they belong to later blocks.
export function report(folder,preset){
    const input=load(join(folder,"inputs",preset+".json"))
    const {version,runtime}=load(join(folder,"runtime.json"))
    const jobs=schedule().filter(j=>j.preset===preset)
    const level=input.combatants[0].srd.classes.fighter
    const regular=Array.from({length:11},()=>({}))
    const abilities=new Map()
    const iqPairs=contrasts.map(empty)
    const sha=digest(input)
    let total=0,next=0
    for(const start of [...new Set(jobs.map(j=>j.start))]){
        const portion=jobs.filter(j=>j.start===start).sort((a,b)=>a.iq-b.iq)
        const {count,step}=portion[0]
        invariant(start===next && portion.length===11,"Unexpected schedule")
        next+=count
        const inputs=portion.map(j=>[null,...j.omit].map(off=>digest(makeVariant(input,j.iq,off))))
        for(let i=start;i<start+count;i+=step){
            const controls=[]
            for(const {iq,omit} of portion){
                const file=join(folder,"runs",preset,"iq"+iq,i+".json.gz")
                const block=JSON.parse(gunzipSync(readFileSync(file)))
                const {checksum,...body}=block,{meta,rows}=body
                invariant(body.start===i && rows.length===step && digest(body)===checksum &&
                    meta.iq===iq && meta.enemy===5 && meta.preset===sha && meta.seed===input.options.seed &&
                    meta.version===version && meta.runtime===runtime && digest(meta.omit)===digest(omit) &&
                    digest(meta.inputs)===digest(inputs[iq]) && rows.every(group=>group.length===omit.length+1),
                    "Invalid block "+file)
                const full=controls[iq]=rows.map(group=>group[0])
                add(regular[iq],summarize(full))
                total+=rows.length*(1+omit.length)
                for(const [k,skill] of omit.entries()){
                    const name=iq+"/"+keyOf(skill.id,skill.key)
                    if(!abilities.has(name))abilities.set(name,{iq,skill,data:empty()})
                    addPair(abilities.get(name).data,full,rows.map(group=>group[k+1]),i,skill)
                }
            }
            contrasts.forEach(([from,to],k)=>addPair(iqPairs[k],controls[to],controls[from],i,null))
        }
    }
    const removed=[...abilities.values()].map(({iq,skill,data})=>({iq,...skill,
        ...finish(data,level===1 && [1,5,10].includes(iq))}))
    const changes=contrasts.map(([from,to],i)=>({from,to,...finish(iqPairs[i],level===1)}))
    return {preset,level,version,runtime,sha,seed:input.options.seed,
        enemies:input.combatants.filter(t=>t.team==="enemy").map(t=>t.name),total,regular,changes,removed}
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
    const [folder,...names]=process.argv.slice(2)
    for(const name of names){
        invariant(schedule().some(j=>j.preset===name),"Unknown study")
        const result=report(folder,name)
        writeFileSync(join(folder,name+".report.json"),JSON.stringify(result)+"\n")
        console.log(name,result.total,result.regular.map(r=>r.counts.P).join(","))
    }
}
