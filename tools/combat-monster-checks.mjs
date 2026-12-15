import {createHash} from "node:crypto"
import {isDeepStrictEqual} from "node:util"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {buildHero} from "../scripts/heroes/hero-factory.mjs"
import {FoundryActorAdapter as Adapter} from "../scripts/foundry-actor-adapter.mjs"
import {observeTrial} from "./combat-observations.mjs"
import {monsterCases} from "./combat-readiness.mjs"

const hash=data=>createHash("sha256").update(JSON.stringify(data)).digest("hex")
const total=obj=>Object.values(obj??{}).reduce((sum,n)=>sum+n,0)
const grid={type:1,size:100,distance:5,units:"ft"}
const field=captureScene({id:"field",grid,width:1700,height:1200,environment:{globalLight:{enabled:true,bright:true}}})
const hall=captureScene({
    id:"dark-hall",grid,width:2000,height:1500,environment:{globalLight:{enabled:false}},
    walls:[[0,500],[500,900],[900,1500]].map(([a,b],i)=>({
        id:i===1?"gate":"wall"+i,c:[900,a,900,b],door:i===1?1:0,ds:0,move:20,sight:20,sound:20,light:20
    })),
    lights:[500,1300].map(x=>({id:"lamp"+x,x,y:700,config:{bright:15,dim:30,angle:360}}))
})
function readEnemy(doc,i,group) {
    // Stand in for document getters. Preserve the identifiers of embedded items.
    const npc=structuredClone(doc)
    npc.id=npc._id
    for (const item of npc.items) item.id=item._id
    const actor=Adapter.fromActor(npc,{team:"enemy",tokenId:"enemy-"+i,
        source:{position:group?{x:12,y:2+3*i}:{x:9,y:5}}})
    actor.id=actor.baseId="foe-"+i
    actor.start=true
    return actor
}

function validateActor(actor,row) {
    if (!(actor.currentHP>=0 && actor.currentHP<=actor.maxHP)) row.issues.push(actor.id+" · хиты")
    if (!Number.isFinite(actor.resourcesUsed) || actor.resourcesUsed!==total(actor.resourceUses))
        row.issues.push(actor.id+" · расход")
    for (const [kind,s] of Object.entries(actor.ammunition??{})) {
        const [min,max]=kind==="arrows"?[6,20]:[3,8]
        if (!Number.isInteger(s.initial) || s.initial<min || s.initial>max || !Number.isInteger(s.remaining) ||
            s.remaining<0 || s.remaining>s.initial || (actor.resourceUses[s.label]||0)<s.initial-s.remaining)
            row.issues.push(actor.id+" · боезапас "+kind)
    }
}

async function exercise(catalog,index,c) {
    const row={...c,issues:[]}
    try {
        const group=c.classes.length>1
        const scene=group?hall:field
        const docs=c.enemies.map(name=>{
            const doc=index.get(name)
            if (!doc) throw Error("Не найден Actor "+name)
            return doc
        })
        row.actorIds=docs.map(doc=>doc._id)
        const heroes=[]
        for(const classId of c.classes) heroes.push(await buildHero(catalog,{classId,level:c.level}))
        const inputs=[scene,heroes,docs]
        const before=hash(inputs)
        const party=heroes.map((doc,i)=>{
            const a=Adapter.fromActor(doc,{team:"party",trial:true,source:{position:group?{x:6,y:4+2*i}:{x:3,y:5}}})
            if (a.srd?.classes[c.classes[i]]!==c.level) row.issues.push(c.classes[i]+" · уровень")
            return a
        })
        const opponents=docs.map((doc,i)=>readEnemy(doc,i,group))
        const sim=new EncounterSimulator({combatants:[...party,...opponents],scene,options:{
            seed:"srd14-"+row.id,maxRounds:30,useInitiative:true,showDebugRun:true
        }})
        const source=hash(sim.combatants)
        const {result,issues,costVerified}=observeTrial(sim)
        row.issues.push(...issues)
        const {party:pcs,enemies,winner,rounds,events}=result
        row.winner=winner
        row.rounds=rounds
        row.doorOpened=events.some(e=>e.type==="door" && e.doorId==="gate" && e.open)
        row.heroActions=pcs.reduce((sum,a)=>sum+total(a.actionUses),0)
        row.monsterActions=enemies.reduce((sum,a)=>sum+total(a.actionUses),0)
        row.opponents=enemies.map(a=>({name:a.name,actions:a.actionUses,resources:a.resourceUses,ammunition:a.ammunition}))
        if(!["party","enemy"].includes(winner)) row.issues.push(winner)
        if(group && (!row.doorOpened || !row.heroActions || !row.monsterActions)) row.issues.push("Не подтверждён бой за дверью")
        if(enemies.length!==docs.length || pcs.length!==heroes.length) row.issues.push("Число участников")
        if (!row.heroActions && !row.monsterActions) row.issues.push("Нет действий")
        for (const a of [...pcs,...enemies]) validateActor(a,row)
        row.costVerified=costVerified && !row.issues.some(x=>/расход|боезапас/.test(x))
        row.repeatVerified=isDeepStrictEqual(result,sim.runOnce(0))
        if (!row.repeatVerified) row.issues.push("Повтор")
        row.sourceIntact=before===hash(inputs) && source===hash(sim.combatants)
        if (!row.sourceIntact) row.issues.push("Изменён исходный снимок")
    } catch (error) {
        row.issues.push(error.message.slice(0,220))
    }
    return row
}

export async function exerciseMonsters(catalog,monsters,cases=monsterCases) {
    const index=new Map(monsters.map(doc=>[doc.name,doc]))
    const checks=[]
    for(const c of cases) checks.push(await exercise(catalog,index,c))
    return checks
}
