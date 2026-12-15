import {indexBestiary} from "../tools/combat-bestiary-audit.mjs"
import test from "node:test"
import { indexSummons } from "../tools/combat-summon-audit.mjs"
import { indexOrigins } from "../tools/combat-origin-index.mjs"
import assert from "node:assert/strict"
import { blockers as readinessIssues, monsterCases, classIds, required, validEvidence, evidenceIds, auditCast, applyCastReviews, inventoryProbe, progress } from "../tools/combat-readiness.mjs"

const withVerifiedImport=h=>({costVerified:true,resources:0,resourceUses:{},choices:[{id:"strike",spent:0}],
    presetVerified:true,preset:["id0"],...h})

test("percentages count partial, unknown and missing combat rules without giving them completion credit",()=>{
    const sources=["active","passive","engine","partial","gap","unknown","choice","noncombat","excluded"]
        .map((status,i)=>({uuid:"id"+i,type:i%2?"spell":"feat",status}))
    const data={sources,drift:["Compendium.dnd5e.spells.Item.missing"],items:[{casts:[{imported:true},{reviewed:true}]}],
        heroes:[{id:"monk",level:1,issues:[]},{id:"monk",level:1,issues:[]},{id:"monk",level:2,issues:["broken"]}].map(withVerifiedImport)}
    const summary=progress(data)
    assert.deepEqual(summary.combat,{count:3,total:7,percent:42.9})
    assert.deepEqual(summary.pendingRules.map(i=>[i.key,i.type,i.status]),[
        ["id3","spell","partial"],["id4","feat","gap"],["id5","spell","unknown"],
        ["Compendium.dnd5e.spells.Item.missing","spell","gap"]])
    assert.deepEqual(summary.spells,{count:1,total:4,percent:25})
    assert.deepEqual(summary.features,{count:2,total:3,percent:66.7})
    assert.deepEqual(summary.outside,{choice:1,noncombat:1,excluded:1})
    assert.deepEqual(summary.casts,{count:1,total:2,percent:50})
    assert.deepEqual(summary.heroes,{count:1,total:240,percent:0.4})
    assert.equal(progress({sources:[],heroes:[],items:[]}).combat.percent,null)
})
test("Cast execution checks require the exact item, activity, spell, effect and price",()=>{
    const data=passing()
    data.items.push({uuid:"other",casts:[{id:"cast",spell:"spell",imported:true},
        {id:"orphan",spell:"third",spellKey:"other",category:"noncombat",imported:false}]})
    data.sources.push({uuid:"third",type:"spell",key:"other",status:"noncombat"})
    applyCastReviews(data,[{scenario:"other/orphan",outcome:"noncombat",passed:true,expected:"no combat effect",observed:"no change"}])
    data.castChecks.push({...data.castChecks[0],uuid:"other"})
    data.originBaseline=indexOrigins(data)
    assert.deepEqual(progress(data).castRuns,{count:2,total:2,percent:100})
    assert.deepEqual(blockers(data),[])
    assert.equal(progress(data).casts.percent,66.7)
    for (const patch of [{uuid:"other"},{id:"unknown"},{spell:"wrong"},{triggered:false},{observed:["resource"]},
        {sourceIntact:false},{costVerified:false},{slotVerified:false},{issues:["Двойная оплата"]}]) {
        const next=structuredClone(data)
        Object.assign(next.castChecks[0],patch)
        assert.equal(progress(next).castRuns.count,1,JSON.stringify(patch))
        assert.ok(blockers(next).some(line=>line.includes("Cast")))
    }
    const duplicate=structuredClone(data)
    duplicate.castChecks.push(duplicate.castChecks[0])
    assert.ok(blockers(duplicate).length)
    data.castChecks=[]
    assert.ok(blockers(data).length)
})

test("probe supplies one of each bead only to a private test copy",()=>{
    const activity=()=>({type:"cast",uses:{max:"",spent:0},consumption:{targets:[{type:"activityUses"}]}})
    const item={_id:"wqVSRfkcTjuhvDyx",system:{identifier:"necklace-of-prayer-beads",uses:{max:"1",spent:0},
        activities:{bless:activity(),heal:{...activity(),consumption:{targets:[{type:"itemUses"}]}}}}}
    const copy=inventoryProbe(item)
    assert.equal(copy.system.activities.bless.uses.max,"1")
    assert.equal(copy.system.activities.heal.uses.max,"")
    assert.equal(item.system.activities.bless.uses.max,"")
    item._id="different"
    assert.equal(inventoryProbe(item).system.activities.bless.uses.max,"")
})

test("feature trials require a real observation per source even if two class documents share an identifier",()=>{
    const sources=["a","b","c","d"].map(uuid=>({type:"feat",uuid,key:"evasion",status:uuid==="d"?"choice":uuid==="c"?"partial":"passive"}))
    const featureChecks=sources.slice(0,3).map(({uuid,key})=>({uuid,key,triggered:true,observed:["defense"],issues:[]}))
    const input={sources,heroes:[],items:[],featureChecks}
    assert.deepEqual(progress(input).featureRuns,{count:3,total:3,percent:100})
    assert.equal(progress(input).features.count,2)
    for (const patch of [{uuid:"a"},{key:"other"},{triggered:false},{issues:["broken"]},{observed:["flag","action"]}]) {
        const next=structuredClone(input)
        Object.assign(next.featureChecks[1],patch)
        assert.equal(progress(next).featureRuns.count,2,JSON.stringify(patch))
    }
    input.drift=["Compendium.dnd5e.classfeatures.Item.missing"]
    assert.deepEqual(progress(input).featureRuns,{count:3,total:4,percent:75})
})

test("Cast audit separates locked powers and keeps unimported spells pending review",()=>{
    const activity={_id:"a",spell:{uuid:"spell"}}
    const sources=new Map([["spell",{key:"example",status:"noncombat"}]])
    const audit=(action,key)=>auditCast(activity,action,key,sources)
    assert.equal(audit({srd:{requiresVictory:true}}).category,"conditional")
    assert.equal(audit({}).category,"imported")
    assert.equal(audit().category,"noncombat")
    assert.equal(audit().spellKey,"example")
    assert.equal(audit().imported,false)
    assert.ok(!audit().reviewed)
    sources.get("spell").status="excluded"
    assert.equal(audit().category,"excluded")
    sources.get("spell").status="partial"
    assert.equal(audit(undefined,"wand-of-wonder").category,"random")
    assert.equal(audit().category,"unhandled")
    sources.clear()
    assert.equal(audit().category,"unknown")
})
test("a random Cast requires the correct owning action, outcome, UUID and activity ID",()=>{
    const sources=new Map([["s",{key:"fireball",status:"partial"}]])
    const activity={_id:"a",spell:{uuid:"s"}}
    const wand={srd:{key:"wand-of-wonder",spells:{fireball:{id:"a",uuid:"s"}}}}
    const audit=()=>auditCast(activity,undefined,"wand-of-wonder",sources,wand)
    assert.equal(audit().category,"rolled")
    assert.equal(audit().imported,true)
    wand.srd.spells.fireball.uuid="other"
    assert.equal(audit().imported,false)
    wand.srd.spells.fireball={id:"other",uuid:"s"}
    assert.equal(audit().imported,false)
    wand.srd.key="fireball"
    wand.srd.spells.fireball.id="a"
    assert.equal(audit().imported,false)
    wand.srd.key="wand-of-wonder"
    sources.get("s").key="cure-wounds"
    wand.srd.spells["cure-wounds"]=wand.srd.spells.fireball
    assert.equal(audit().imported,false)
})

const sample=[{key:"frog",uuid:"frog",canFight:false,cards:[],matched:true,sourceIntact:true,issues:[],
    ordered:true,dismissed:true,costVerified:true,sceneIntact:true,paid:[],slotsUsed:0,resourcesUsed:0,effects:[],damage:0,dodge:true}]
// Tiny synthetic fixtures deliberately use a smaller identity set. Real
// reports are verified against the two installed indices by default.
const miniature=[{uuid:"wolf",key:"wolf",name:"Wolf",issues:[],cards:[{id:"bite",key:"bite",type:"action",mapped:true}]}]
const bestiaryBase=indexBestiary(miniature)
const blockers=data=>readinessIssues(data,indexSummons(sample),data.originBaseline,bestiaryBase)
function passing() {
    const races=[{type:"race",uuid:"race",key:"human",recognized:true},
        {type:"feat",uuid:"trait",key:"lucky",recognized:true}]
    const r={
        raceChoices:classIds.flatMap(id=>[1,20].map(level=>({id,level,uuid:"race",key:"human",sourceIntact:true,
            verified:true,issues:[]}))),
        races,raceChecks:races.map(({key,uuid,type})=>({key,uuid,issues:[],triggered:true,sourceIntact:true,
            observed:[type==="race"?"progression":"check"]})),
        tests:{total:1,passed:1,failed:0,skipped:0,cancelled:0,todo:0},
        monsterChecks:monsterCases.map(({id,classes,enemies,level})=>({id,classes,enemies,level,issues:[],
            actorIds:enemies.map((_,i)=>"actor"+i),winner:"party",rounds:2,sourceIntact:true,repeatVerified:true,
            doorOpened:true,costVerified:true,heroActions:3,monsterActions:2})) ,
        heroes:classIds.flatMap(id=>Array.from({length:20},(_,i)=>({id,level:i+1,issues:[],costVerified:true,preset:["skill"],presetVerified:true,
            choices:[{id:"strike",spent:0}],resources:0,resourceUses:{}}))),
        sources:[{uuid:"spell",type:"spell",status:"active"},{uuid:"skill",key:"evasion",type:"feat",status:"passive"}],
        spellChecks:[{uuid:"spell",triggered:true,observed:["damage"],issues:[]}],
        featureChecks:[{uuid:"skill",key:"evasion",triggered:true,observed:["defense"],issues:[]}],
        castChecks:[{uuid:"wand",id:"cast",spell:"spell",triggered:true,observed:["damage"],costVerified:true,
            slotVerified:true,sourceIntact:true,issues:[]}],
        items:[{uuid:"wand",casts:[{id:"cast",spell:"spell",imported:true}]},...["","greater-","superior-","supreme-"].map(k=>({
            uuid:k+"potion",key:"potion-of-"+k+"healing",healing:true,casts:[]
        }))], drift:[], evidence:Object.fromEntries(required.map(k=>[k,true]))
    }
    r.items[1].magical=true
    r.itemChecks=[{uuid:r.items[1].uuid,key:r.items[1].key,scenario:"potion",triggered:true,sourceIntact:true,
        costVerified:true,restrictionsVerified:true,issues:[],observed:["healing"]}]
    r.bestiaryChecks=structuredClone(miniature)
    r.bestiaryBaseline=structuredClone(bestiaryBase)
    r.summonChecks=structuredClone(sample)
    r.summonBaseline=indexSummons(r.summonChecks)
    r.originBaseline=indexOrigins(r)
    return r
}
test("готовность требует все уровни всех классов, результаты механик и подтверждения",()=>{
    assert.deepEqual(blockers(passing()),[])
    for (const breakIt of [
        r=>r.tests.total=0, r=>r.tests.skipped++, r=>r.tests.failed++, r=>r.tests.cancelled++, r=>r.tests.todo++,
        r=>r.heroes[0]=r.heroes[1], r=>r.heroes.at(-1).issues.push("нет контакта"),
        r=>r.sources[0].status="partial",r=>r.sources[1].status="gap",r=>r.sources[1].status="unknown",
        r=>r.spellChecks=[],r=>r.spellChecks[0].triggered=false,r=>r.spellChecks[0].uuid="other",
        r=>r.spellChecks.push(r.spellChecks[0]),r=>r.spellChecks[0].issues.push("двойная оплата"),
        r=>r.spellChecks[0].observed=[],r=>r.spellChecks[0].observed=["action","slot"],
        r=>r.featureChecks=[],r=>r.featureChecks[0].uuid="missing",r=>r.featureChecks[0].observed=["flag"],
        r=>r.featureChecks.push(r.featureChecks[0]),r=>r.featureChecks[0].issues.push("пропуск"),
        r=>r.items[0].casts[0].imported=false, r=>r.items=[], r=>r.drift.push("новый UUID"),
        r=>r.items[1].healing=false,
        ...required.map(k=>r=>delete r.evidence[k])
    ]) {
        const data=passing()
        breakIt(data)
        assert.ok(blockers(data).length,String(breakIt))
    }
})
test("подтверждение требует конкретные источники, включая действия и пассивные предметы",()=>{
    const data=passing()
    data.sources[0].uuid="spell"
    assert.ok(evidenceIds("rules",data).includes("spell"))
    assert.ok(evidenceIds("equipment",data).includes("wand/cast"))
    assert.ok(evidenceIds("equipment",data).includes("potion"))
    assert.equal(validEvidence({fingerprint:"v",checks:[{scenario:"general",expected:"ok",observed:"ok",passed:true}]},
        "v",evidenceIds("equipment",data)),false)
})
test("старые, пустые и неуспешные свидетельства не закрывают проверку",()=>{
    const record={fingerprint:"v",checks:[{scenario:"door",expected:"closed",observed:"closed",passed:true}]}
    assert.ok(validEvidence(record,"v"))
    assert.ok(!validEvidence(record,"old"))
    assert.ok(!validEvidence({...record,checks:[]},"v"))
    for (const bad of [{observed:" "},{scenario:""},{expected:""},{passed:false}])
        assert.ok(!validEvidence({...record,checks:[{...record.checks[0],...bad}]},"v"))
})

test("world evidence pins an ISO timestamp, an actual world and active modules to the local release",()=>{
    const version={foundry:"14.369",gen:"1.7.9",main:"1.6.48",system:"6.0.6"}
    const runtime={...version,worldId:"trial",systemId:"dnd5e",mainActive:true,genActive:true}
    const record={fingerprint:"A",observedAt:"2026-12-10T10:21:00Z",runtime,
        checks:[{scenario:"scene",expected:"saved",observed:"saved",passed:true}]}
    const accept=r=>validEvidence(r,"A",["scene"],version)
    assert.ok(accept(record))
    for(const patch of [{foundry:"14.368"},{foundry:"13.349"},{gen:"1.7.8"},{system:"6.0.1"},
        {main:"1.6.47"},{worldId:" "},{mainActive:false},{genActive:false},{systemId:"pf2e"}])
        assert.ok(!accept({...record,runtime:{...runtime,...patch}}))
    for(const observedAt of [null,"yesterday","2026-12-10","2026-12-12T12:00:00","2999-04-04T00:00:00Z"])
        assert.ok(!accept({...record,observedAt}))
    assert.ok(!accept({...record,runtime:undefined}))
})
test("the readiness report cannot accept an upcastable wand without successful price and effect checks at a higher level",()=>{
    const data=passing()
    data.items[0].casts[0].scalable=true
    assert.equal(progress(data).castRuns.count,0)
    assert.ok(blockers(data).some(s=>s.includes("Cast")))
    const check=data.castChecks[0]
    check.scaling={charges:3,remaining:4,damage:17,verified:true}
    assert.equal(progress(data).castRuns.count,1)
    check.scaling.charges=1
    assert.equal(progress(data).castRuns.count,0)
})
test("resource observation checks the live clone, the exact cost and AI choice without changing the normal outcome",async()=>{
    const {observeTrial}=await import("../tools/combat-observations.mjs")
    const {EncounterSimulator}=await import("../scripts/combat-simulator.mjs")
    const items=[{id:"charged",type:"attack",attackBonus:20,damageFormula:"20",name:"attack",range:5,
        tags:["melee","weaponAttack","magicItem"],costs:[{key:"item",cost:2,remaining:3,label:"Two"}]}]
    const options={seed:"audit",maxRounds:1,showDebugRun:true,useInitiative:false,useTacticalVariance:false}
    const source=[{team:"party",name:"A",id:"hero",position:{x:0,y:0},actions:items},
        {team:"enemy",id:"foe",name:"B",position:{x:1,y:0},maxHP:10}]
    const sim=new EncounterSimulator({options,combatants:source})
    const regular=sim.runOnce(0)
    const trial=observeTrial(sim)
    assert.deepEqual(trial.result,regular)
    assert.deepEqual(trial.issues,[])
    assert.equal(trial.costVerified,true)
    assert.equal(trial.resources,2)
    assert.ok(trial.choices.some(a=>a.id==="charged" && a.kind==="item"))
    const pay=sim.payActionResources.bind(sim)
    sim.payActionResources=(actor,action)=>{
        const payment=pay(actor,action)
        actor.pools.item++
        return payment
    }
    const invalid=observeTrial(sim)
    assert.ok(invalid.issues.some(i=>i.includes("item")))
    assert.equal(invalid.costVerified,false)
})

test("AI choice counts only observed decisions in the targeted trial, independently of direct activation",()=>{
    const input=passing()
    input.spellChecks[0].ai={selected:true,candidates:["spell"],used:["other"]}
    input.featureChecks[0].ai={selected:true,candidates:["feat"],used:["feat"]}
    const p=progress(input)
    assert.equal(p.spellRuns.count,1)
    assert.deepEqual(p.spellDecisions,{count:0,total:1,percent:0})
    assert.deepEqual(p.featureDecisions,{count:1,total:1,percent:100})
    assert.deepEqual(p.castDecisions,{count:0,total:0,percent:null})
})

test("payment evidence rejects a forged slot level, pact remainder, extra drain and balance-neutral relabeling",async()=>{
    const {observeTrial}=await import("../tools/combat-observations.mjs")
    const {EncounterSimulator,CombatantModel,CombatActionModel}=await import("../scripts/combat-simulator.mjs")
    function trial(change,choice={},remaining=1) {
        const actor=new CombatantModel({team:"party",id:"hero",
            spellSlots:{1:{max:1,value:remaining},2:{max:2,value:2,pact:{value:1,max:1}},3:{max:1,value:1}},
            pools:{focus:5,other:3}})
        actor.pools={focus:5,other:3}
        const action=new CombatActionModel({id:"cast",name:"Spell",type:"srd",spellLevel:1,
            consumesSpellSlot:true,tags:["spell"],srd:{key:"bless"},...choice})
        const sim=new EncounterSimulator()
        const pay=sim.payActionResources.bind(sim)
        sim.payActionResources=(a,act)=>{
            const returned=pay(a,act)
            return change?.(a,act,returned) ?? returned
        }
        sim.runOnce=()=>{sim.payActionResources(actor,action);return {party:[actor]}}
        return observeTrial(sim)
    }
    const pact={srd:{key:"hold-monster",pactOnly:true}}
    assert.equal(trial().costVerified,true)
    assert.equal(trial(null,pact).choices[0].spellSlot,2)
    assert.equal(trial(null,pact).costVerified,true)
    const forged=[
        trial(a=>{a.spellSlots[1].value++;a.spellSlots[3].value--;return 3}),
        trial(a=>{a.spellSlots[2].pact.value++},pact),
        trial(a=>{a.spellSlots[2].value++;a.spellSlots[2].pact.value++;a.spellSlots[1].value--;return 1},pact),
        trial(a=>{a.pools.other--}),
        trial(a=>{a.resourceUses={wrong:1}}),
        trial(a=>{a.spellSlots[6]={value:1}}),
        trial((a,t)=>{t.usesRemaining++},{consumesSpellSlot:false,uses:2}),
        trial((a,t)=>{t.rechargeCharged=true},{consumesSpellSlot:false,recharge:5})
    ]
    assert.deepEqual(forged.map(r=>r.costVerified),Array(forged.length).fill(false))
    const twinned=trial(null,{srd:{key:"guiding-bolt",metamagic:"twinned-spell"},
        costs:[{key:"focus",remaining:5,cost:1,label:"Points"}]},0)
    assert.deepEqual(twinned.issues,[])
    assert.equal(twinned.resources,3)
})

test("readiness requires a reconciled resource report and separates ordinary from contextual decisions",()=>{
    const probe={selected:true,candidates:["a"],used:["a"],issues:[],costVerified:true,alternatives:2}
    const input=passing()
    input.featureChecks[0].situational=probe
    input.castChecks[0].situational={...probe,selected:false,used:["b"]}
    const result=progress(input)
    assert.deepEqual(result.featureSituations,{total:1,count:1,percent:100})
    assert.deepEqual(result.castSituations,{total:1,count:0,percent:0})
    assert.equal(result.featureDecisions.total,0)
    assert.deepEqual(blockers(input),[])
    for(const change of [
        r=>delete r.heroes[0].costVerified,
        r=>r.heroes[0].choices=[],
        r=>r.heroes[0].resources=2,
        r=>r.heroes[0].choices[0].spent=2,
        r=>r.featureChecks[0].situational.costVerified=false,
        r=>r.castChecks[0].situational.issues.push("wrong charges")
    ]){
        const altered=structuredClone(input)
        change(altered)
        assert.ok(blockers(altered).length>0,String(change))
    }
})
test("autonomous choice preserves the full action list and original payment observer, rejecting fraudulent resource use",async()=>{
    const {observeChoice}=await import("../tools/combat-observations.mjs")
    const actor={pools:{ki:3},resourceUses:{},resourcesUsed:0,actions:[
        {id:"target",actionSlot:"action",costs:[]},{id:"other",actionSlot:"action",costs:[]}
    ]}
    const sim={payActionResources(a){a.pools.ki--;return 0},
        runTurn(){this.payActionResources(actor,actor.actions[1])}}
    const original=sim.payActionResources
    const result=observeChoice({actor,sim},[actor.actions[0]])
    assert.equal(result.selected,false)
    assert.equal(result.alternatives,1)
    assert.equal(result.costVerified,false)
    assert.ok(result.issues.some(message=>message.includes("ki")))
    assert.equal(sim.payActionResources,original)
})

test("situational feature turns set up legal conditions without submitting a turn or removing alternatives",async()=>{
    const {prepareFeatureTurn}=await import("../tools/combat-feature-actions.mjs")
    const {setup}=await import("./srd/duel.mjs")
    for(const key of ["second-wind","lay-on-hands","patient-defense","channel-divinity-turn-undead"]){
        const ctx=setup([key])
        ctx.key=key
        ctx.ally=new ctx.actor.constructor({id:"ally",team:"party",maxHP:30})
        ctx.other=new ctx.target.constructor({id:"second",team:"enemy",srd:{}})
        const actions=ctx.actor.actions.map(a=>a.id)
        prepareFeatureTurn(ctx)
        assert.deepEqual(ctx.actor.actions.map(a=>a.id),actions)
        assert.equal(ctx.actor.resourcesUsed,0)
        if (key==="lay-on-hands") assert.equal(ctx.ally.currentHP,0)
        else if(key==="channel-divinity-turn-undead")assert.equal(ctx.target.srd.kind,"undead")
        else assert.ok(ctx.actor.currentHP<ctx.actor.maxHP/3)
    }
})

test("full-build challenges use an independent durable foe, preserve threshold cases and never manufacture a choice",async()=>{
    const {prepareContest}=await import("../tools/combat-observations.mjs")
    for(const key of ["sleep","power-word-kill","lay-on-hands","chain-lightning"]) {
        const actor={maxHP:130,currentHP:112,actions:[{id:"a"}],pools:{ki:5},spellSlots:{9:{value:1}}}
        const before=structuredClone(actor)
        const target={maxHP:60,currentHP:key==="sleep"?10:20,AC:10}
        const other={maxHP:96,currentHP:96,AC:10}
        const ally={maxHP:60,currentHP:20,AC:10}
        prepareContest({actor,key,target,other,ally})
        assert.equal(target.currentHP,key==="sleep"?10:key==="power-word-kill"?95:160)
        assert.equal(target.maxHP,160)
        assert.equal(other.currentHP,160)
        assert.equal(other.AC,15)
        assert.equal(ally.currentHP,20)
        assert.deepEqual(actor,before)
    }
})

test("preset share counts a combat UUID once per valid class-level and keeps partial rows in the work list",()=>{
    const sources=["active","engine","partial","partial","choice","excluded","noncombat"]
        .map((status,i)=>({uuid:"u"+i,key:"rule"+i,status,type:"spell"}))
    const heroes=[
        {id:"wizard",level:1,issues:[],preset:["u0","u0","u2","u4","u5","u6"]},
        {id:"wizard",level:1,issues:[],preset:["u0","u2"]},
        {id:"wizard",level:2,issues:[],preset:["u0","u1","u3","u2"]},
        {id:"fighter",level:1,issues:[],preset:["u0","u1","u2"]},
        {id:"fighter",level:2,issues:["import failed"],preset:["u1"]},
        {id:"unknown",level:3,issues:[],preset:["u2"]}].map(withVerifiedImport)
    const report=progress({sources,heroes,items:[]})
    assert.deepEqual(report.presets,{count:5,total:9,percent:55.6})
    assert.equal(report.presetCount,3)
    assert.deepEqual(report.presetPartial.map(r=>[r.uuid,r.key,r.builds,r.classes]),[
        ["u2","rule2",3,["fighter","wizard"]],["u3","rule3",1,["wizard"]]])
    assert.equal(report.combat.percent,50)
    assert.equal(progress({sources,heroes:[],items:[]}).presets.percent,null)
})

test("проверки реальных монстров не подменяются сборками, дублями и непроверенными повторами",()=>{
    const input=passing()
    assert.equal(input.monsterChecks.length,51)
    assert.equal(progress(input).monsterDuels.count,48)
    assert.equal(progress(input).monsterGroups.count,3)
    for(const change of [
        r=>r.splice(0,1),r=>r[0]=r[1],r=>r[0].enemies=["другой противник"],
        r=>r[1].actorIds=[],r=>r[1].sourceIntact=false,r=>r[2].costVerified=false,
        r=>r[2].winner="timeout",r=>r[3].repeatVerified=false,r=>r[3].issues=["Рассинхронизация"],
        r=>r.at(-1).doorOpened=false,r=>r.at(-1).monsterActions=0
    ]) {
        const bad=structuredClone(input)
        change(bad.monsterChecks)
        assert.ok(blockers(bad).some(x=>x.includes("монстр")))
        assert.equal(progress(bad).combat.percent,progress(input).combat.percent)
    }
})

test("races, individual traits and optional feats have independent denominators and require a matching effect",()=>{
    const r=passing()
    const source=(key,type="feat",status="combat")=>({key,uuid:"race-"+key,type,status,recognized:true})
    r.races=[source("human","race"),source("lucky"),source("brave"),source("tinker","feat","noncombat")]
    r.raceChecks=r.races.slice(0,2).map(({key,uuid},i)=>({uuid,key,triggered:true,sourceIntact:true,
        observed:[i?"check":"progression"],issues:[]}))
    r.sources.push({uuid:"grapple",key:"grappler",context:"feat",type:"feat",status:"partial"})
    r.featureChecks.push({uuid:"grapple",key:"grappler",triggered:true,observed:["condition"],issues:[]})
    r.raceChecks.push({...r.raceChecks[1]})
    const p=progress(r)
    assert.deepEqual(p.raceBuilds,{count:1,total:1,percent:100})
    assert.deepEqual(p.racialImports,{count:3,total:3,percent:100})
    assert.deepEqual(p.racialRuns,{count:1,total:2,percent:50})
    assert.deepEqual(p.optionalRuns,{count:1,total:1,percent:100})
    assert.equal(p.combat.total,3)
    assert.equal(p.features.total,2)
    assert.equal(p.features.count,1)
    assert.equal(p.optionalFeats.count,0)
    r.raceChecks.pop()
    for (const change of [{uuid:"x"},{key:"x"},{sourceIntact:false},{observed:["feature"]},{issues:["x"]},{triggered:false}]) {
        const variant=structuredClone(r)
        Object.assign(variant.raceChecks[1],change)
        assert.equal(progress(variant).racialRuns.count,0,JSON.stringify(change))
    }
    r.races[1].recognized=false
    assert.equal(progress(r).racialRuns.count,0)
    assert.equal(progress(r).racialImports.count,2)
})

test("a magic item is counted once despite several casts and properties, and only after an observed use",()=>{
    const r=passing(),wand=r.items[0]
    Object.assign(wand,{magical:true,key:"magic-wand"})
    wand.casts.push({...wand.casts[0],id:"again"})
    r.castChecks.push({...r.castChecks[0],id:"again"})
    r.items[1].magical=true
    r.items.push({uuid:"cloak",key:"cloak",magical:true,casts:[]})
    const property={uuid:r.items[1].uuid,key:r.items[1].key,triggered:true,sourceIntact:true,costVerified:true,
        restrictionsVerified:true,issues:[],observed:["healing"]}
    r.itemChecks=[property,{...property}]
    assert.deepEqual(progress(r,indexOrigins(r)).magicItems,{count:2,total:3,percent:66.7})
    assert.equal(progress(r).castRuns.count,2)
    r.castChecks[0].slotVerified=false
    assert.equal(progress(r).magicItems.count,2)
    r.castChecks[1].spell="unrelated"
    assert.equal(progress(r).magicItems.count,1)
    r.itemChecks.pop()
    for (const delta of [{key:"another"},{uuid:"other"},{triggered:false},{sourceIntact:false},{costVerified:false},
        {restrictionsVerified:false},{issues:["x"]},{observed:["action"]}]) {
        const variant=structuredClone(r)
        Object.assign(variant.itemChecks[0],delta)
        assert.equal(progress(variant).magicItems.count,0,JSON.stringify(delta))
    }
})

test("the release gate does not accept a missing race source, mismatched or repeated outcome",()=>{
    assert.ok(evidenceIds("rules",passing()).includes("trait"))
    for (const change of [r=>r.races=[],r=>r.raceChecks.pop(),r=>r.raceChecks.push(r.raceChecks[1]),
        r=>r.races[0].recognized=false,r=>r.races[1].recognized=false,r=>r.raceChecks[1].key="other",
        r=>r.raceChecks[0].sourceIntact=false,r=>r.raceChecks[0].observed=["check"],r=>r.races.pop()]) {
        const r=passing()
        change(r)
        assert.ok(blockers(r).some(s=>s.includes("расов")),String(change))
    }
})

test("missing properties and mismatched or failed reports cannot certify a group of magic items",()=>{
    const r=passing()
    r.items[0].magical=true
    r.items[0].key="test-item"
    r.items[1].magical=false
    r.itemChecks=[{uuid:r.items[0].uuid,key:r.items[0].key,sourceIntact:true,triggered:true,
        costVerified:true,restrictionsVerified:true,observed:["defense"],issues:[]}]
    r.originBaseline=indexOrigins(r)
    assert.deepEqual(blockers(r),[])
    for(const change of [q=>q.itemChecks[0].restrictionsVerified=false,q=>q.itemChecks[0].issues.push("fault"),
        q=>q.itemChecks[0].key="other",q=>q.itemChecks.push(q.itemChecks[0]),q=>q.itemChecks[0].sourceIntact=false]){
        const next=structuredClone(r)
        change(next)
        assert.ok(blockers(next).some(s=>s.includes("свойств предметов")))
    }
})

test("a vanished selection, missing record, or replaced source cannot pass with a smaller item or race count",()=>{
    for (const change of [r=>r.itemChecks=[],r=>delete r.itemChecks,r=>r.itemChecks.push({...r.itemChecks[0]}),
        r=>{r.items.splice(1,1);r.itemChecks=[]},r=>{r.itemChecks[0].scenario="other"},
        r=>{r.races.pop();r.raceChecks.pop()},r=>{r.items[1].uuid=r.itemChecks[0].uuid="replacement"},
        r=>delete r.originBaseline]) {
        const r=passing()
        change(r)
        assert.ok(blockers(r).some(s=>/состав|свойств предметов|расов/i.test(s)),String(change))
    }
    const r=passing()
    r.itemChecks=[]
    assert.deepEqual(progress(r,r.originBaseline).itemProperties,{count:0,total:1,percent:0})
    const s=passing()
    s.items.push({...s.items[1]})
    assert.equal(progress(s).magicItems.count,1)
    assert.ok(blockers(s).length)
})

test("each imported preset is audited against the actual prepared Actor by UUID",async()=>{
    const {auditPreset}=await import("../tools/combat-readiness.mjs")
    const item=(type,id,system={})=>({type,system,_stats:{compendiumSource:"Compendium.dnd5e."+
        (type==="spell"?"spells":"classfeatures")+".Item."+id}})
    const items=[item("feat","feat"),item("spell","cantrip",{level:0,prepared:0}),
        item("spell","prepared",{level:2,prepared:1}),item("spell","innate",{level:3,method:"innate"}),
        item("spell","book",{level:1,prepared:0}),item("spell","pact",{level:1,prepared:0,method:"pact"}),
        {type:"feat",_stats:{compendiumSource:"Compendium.dnd5e.races.Item.other"}}]
    const imported=items.slice(0,6).map((i,index)=>({uuid:i._stats.compendiumSource,status:'active',available:index<4}))
    const expected=imported.slice(0,4).map(i=>i.uuid)
    items[0].flags={dnd5e:{sourceId:expected[0]}}
    delete items[0]._stats
    assert.deepEqual(auditPreset(items,imported),{preset:expected,presetVerified:true})
    for(const bad of [[],imported.slice(1),imported.map(x=>({...x,available:true})),[...imported,{uuid:"fake",available:true}]]){
        const check=auditPreset(items,bad)
        assert.deepEqual(check.preset,expected)
        assert.equal(check.presetVerified,false)
    }
    assert.equal(auditPreset([],[]).presetVerified,false)
    for(const change of [h=>h.preset=[],h=>delete h.preset,h=>delete h.presetVerified,h=>h.presetVerified=false,
        h=>h.preset.push("disappeared")]){
        const r=passing()
        change(r.heroes[0])
        assert.ok(blockers(r).some(s=>s.includes("сборк")),String(change))
    }
    const r=passing()
    r.heroes[0].presetVerified=false
    r.heroes[0].issues.push("source loss")
    assert.equal(progress(r).presets.total,240)
    assert.equal(progress(r).presets.count,239)
})

test("race choices must cover both boundary levels of every class without duplicate, stale or failed slots",()=>{
    const report=passing()
    assert.deepEqual(progress(report).raceChoices,{count:24,total:24,percent:100})
    for(const edit of [rows=>rows.shift(),rows=>rows[0]=rows[1],rows=>rows[0].level=7,rows=>rows[0].key="elf",
        rows=>rows[0].uuid="another",rows=>rows[0].verified=false,rows=>rows[0].sourceIntact=false,
        rows=>rows[0].id="unknown",rows=>rows[0].issues.push("grant")]){
        const r=passing()
        edit(r.raceChoices)
        assert.deepEqual(progress(r).raceChoices,{count:23,total:24,percent:95.8},String(edit))
        assert.ok(blockers(r).some(s=>s.includes("сочетани")),String(edit))
    }
    report.raceChoices.push(report.raceChoices[0])
    assert.ok(blockers(report).some(s=>s.includes("сочетани")))
    delete report.raceChoices
    assert.equal(progress(report).raceChoices.count,0)
    assert.ok(blockers(report).some(s=>s.includes("сочетани")))
})

test("an individual hero's partial implementation cannot receive full credit from a global rule or another copy",async()=>{
    const {auditPreset}=await import("../tools/combat-readiness.mjs")
    const r=passing()
    const hero=r.heroes[0]
    const item={type:"feat",_stats:{compendiumSource:"skill"}}
    for(const status of ["partial","gap","other",undefined]){
        const rows=[{uuid:"skill",status,available:true},{uuid:"skill",status:"passive",available:true},
            {uuid:"unprepared",available:false,status:"partial"}]
        Object.assign(hero,auditPreset([item],rows))
        assert.equal(hero.presetVerified,true)
        assert.deepEqual(hero.presetLimits,["skill"])
        const p=progress(r)
        assert.deepEqual(p.presets,{count:239,total:240,percent:99.6})
        assert.deepEqual(p.presetPartial,[{uuid:"skill",key:"evasion",builds:1,classes:[hero.id]}])
        assert.ok(blockers(r).some(s=>s.includes("ограничени")))
    }
})

test("an edited report cannot replace the independently pinned SRD selection with its own smaller index",async()=>{
    const {missingGroups,installedOrigins}=await import("../tools/combat-origin-index.mjs")
    const smaller=passing()
    smaller.originBaseline=indexOrigins(smaller)
    assert.ok(missingGroups(smaller).includes("properties"))
    assert.ok(readinessIssues(smaller,indexSummons(sample)).some(s=>s.includes("properties")))
    assert.equal(progress(smaller).itemProperties.total,installedOrigins.properties.total)
    assert.equal(progress(smaller).magicItems.total,installedOrigins.magic.total)
    assert.equal(installedOrigins.properties.total,415)
})

test("the hero percentage, per-class wins and readiness require the same verified import and payment",()=>{
    for(const edit of [
        h=>h.costVerified=false,h=>delete h.presetVerified,h=>h.presetVerified=false,h=>h.choices=[],
        h=>h.choices[0].spent=1,h=>h.choices[0].id="",h=>h.resourceUses={wand:1},
        h=>h.preset=["not-in-catalog"]
    ]) {
        const r=passing()
        const h=r.heroes[0]
        h.winner="party"
        edit(h)
        const summary=progress(r)
        assert.equal(summary.heroes.count,239,String(edit))
        assert.ok(blockers(r).some(s=>s.includes("сборк")),String(edit))
        assert.equal(summary.presets.total,240,String(edit))
        assert.equal(summary.presets.count,239,String(edit))
        assert.deepEqual(summary.heroClasses.find(row=>row.id===h.id),
            {id:h.id,count:19,party:0,enemy:0,missing:[1]})
    }
    const r=passing()
    r.heroes[0].winner="enemy"
    r.heroes[1]=structuredClone(r.heroes[0])
    assert.equal(progress(r).heroes.count,239)
    assert.deepEqual(progress(r).heroClasses.find(row=>row.id===r.heroes[0].id),
        {id:r.heroes[0].id,count:19,party:0,enemy:1,missing:[2]})
})

test("manual noncombat labels cannot hide a missing combat Cast, an unknown UUID or a stale review",()=>{
    const missing=(r)=>blockers(r).some(s=>s.includes("разбора Cast"))
    const r=passing()
    const cast={id:"missing",spell:"spell",spellKey:"new",category:"noncombat",imported:false,
        reviewed:true,reviewOutcome:"noncombat"}
    r.items[0].casts.push(cast)
    assert.ok(missing(r))
    r.sources.push({uuid:"extra",key:"new",type:"spell",status:"noncombat"})
    cast.spell="extra"
    const review={scenario:"wand/missing",outcome:"noncombat",passed:true,expected:"e",observed:"o"}
    for (const [category,outcome,allowed] of [["active","noncombat",false],["partial","noncombat",false],
        ["noncombat","noncombat",true],["excluded","noncombat",false],["excluded","excluded",true]]) {
        r.sources.at(-1).status=category
        cast.category=category
        applyCastReviews(r,[{...review,outcome}])
        assert.equal(cast.reviewed,allowed)
        assert.equal(missing(r),!allowed)
        assert.equal(progress(r).casts.count,1)
    }
    r.sources.at(-1).status=cast.category="noncombat"
    for(const alter of [
        (x,a,c)=>a.spell="missing",(x,a,c)=>a.spellKey="other",(x,a,c)=>a.category="unhandled",
        (x,a,c)=>c.scenario="wand/else",(x,a,c)=>c.passed=false,
        (x,a,c)=>x.evidence.equipment=false,(x,a,c)=>x.sources.at(-1).type="feat"
    ]) {
        const x=structuredClone(r),a=x.items[0].casts.at(-1),c={...review}
        alter(x,a,c)
        applyCastReviews(x,[c])
        assert.ok(missing(x),String(alter))
        assert.equal(a.reviewed,false)
    }
})

test("a failed paid action keeps the preset and incomplete UUIDs in the denominator",()=>{
    const r=passing()
    r.sources.push({type:"spell",uuid:"partial-rule",key:"partial-rule",status:"partial"})
    const h=r.heroes[0]
    h.preset.push("partial-rule")
    assert.equal(progress(r).presets.count,240)
    h.issues.push("payment mismatch")
    h.costVerified=false
    const actual=progress(r)
    assert.equal(actual.heroes.count,239)
    assert.equal(actual.presets.total,241)
    assert.equal(actual.presets.count,239)
    assert.equal(actual.presetPartial.length,2)
    assert.equal(actual.presetCount,240)
    h.costVerified=true
    delete h.presetVerified
    assert.equal(progress(r).presets.total,241)
    assert.equal(progress(r).presets.count,239)
})

test("the remaining item list counts each real UUID once and distinguishes missing catalogue entries",()=>{
    const r=passing(),wand=r.items[0]
    Object.assign(wand,{magical:true,key:"magic-wand",type:"equipment"})
    r.itemChecks.push({...r.itemChecks[0],uuid:wand.uuid,key:wand.key})
    const cloak={uuid:"cloak",type:"equipment",key:"cloak",magical:true,casts:[]}
    r.items.push(cloak,{uuid:"scroll",type:"consumable",key:"scroll",magical:true,casts:[]})
    const expected=indexOrigins(r)
    const summary=()=>progress(r,expected)
    assert.deepEqual(summary().magicItems,{count:2,total:4,percent:50})
    assert.deepEqual(summary().pendingItems.map(t=>t.uuid).sort(),["cloak","scroll"])
    assert.equal(summary().missingItems,0)
    r.items.push({...cloak})
    assert.deepEqual(summary().magicItems,{count:2,total:4,percent:50})
    assert.equal(summary().missingItems,0)
    assert.equal(summary().duplicateItems,1)
    assert.equal(summary().pendingItems.length,2)
    r.items.pop()
    r.items.pop()
    r.items.push({...cloak})
    assert.equal(summary().pendingItems.length,1)
    assert.equal(summary().pendingItems[0].key,"cloak")
    assert.equal(summary().missingItems,1)
    r.castChecks[0].slotVerified=false
    assert.equal(summary().magicItems.count,2)
    r.itemChecks[1].restrictionsVerified=false
    assert.equal(summary().magicItems.count,1)
    assert.deepEqual(summary().pendingItems.map(t=>t.uuid).sort(),["cloak","wand"])
    assert.equal(summary().missingItems,1)
})

test("Combined share counts the three inventories once and fails closed if the bestiary is missing",()=>{
    const data=passing()
    const p=progress(data,data.originBaseline,bestiaryBase)
    const n=p.combat.count+p.magicItems.count+p.bestiaryCards.count
    const m=p.combat.total+p.magicItems.total+p.bestiaryCards.total
    assert.deepEqual(p.inventory,{count:n,total:m,percent:Math.round(1000*n/m)/10})
    data.bestiaryChecks[0].cards[0].mapped=false
    assert.equal(progress(data,data.originBaseline,bestiaryBase).inventory.count,n-1)
    assert.deepEqual(blockers(data),[])
    delete data.bestiaryChecks
    assert.equal(progress(data,data.originBaseline,bestiaryBase).inventory.percent,null)
    assert.ok(blockers(data).some(s=>s.includes("бестиария")))
})

test("Loss or substitution in either contributing item index invalidates the combined percentage",()=>{
    for (const change of [
        d=>d.itemChecks.pop(),d=>d.itemChecks[0].scenario="substitution",
        d=>d.items[0].casts.pop(),d=>d.items[0].casts[0].id="substitution"
    ]) {
        const d=passing()
        change(d)
        const p=progress(d,d.originBaseline,bestiaryBase)
        assert.equal(p.inventory.percent,null,String(change))
        assert.ok(blockers(d).length>0)
    }
})
