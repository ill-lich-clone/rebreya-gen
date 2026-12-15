import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "./heroes/srd-fixture.mjs"
import {project} from "../tools/compile-summons.mjs"
import {cards,exerciseBestiary} from "../tools/combat-bestiary.mjs"
import {bestiaryAudit,indexBestiary,installedBestiary} from "../tools/combat-bestiary-audit.mjs"

const turn={activation:{type:"action"}}
const item=(id,key)=>({_id:id,type:"feat",system:{identifier:key,activities:{a:turn,b:turn}}})
const direct=(id,extra={})=>({sourceId:id,id:id+"-a",actionSlot:"action",executable:true,...extra})
const actor=(id,key)=>({uuid:"Compendium.dnd5e.monsters.Actor."+id,key,name:key,issues:[],
    cards:[{id:"shared",key:"attack",type:"action",mapped:true}]})
const inventory=[actor("one","guard"),actor("two","guard")]
const base=indexBestiary(inventory)
const report=(rows,baseline=base)=>({bestiaryChecks:rows,bestiaryBaseline:baseline})

test("Two activities are one embedded document and only an executable active source maps it",()=>{
    const doc={items:[item("x","attack"),item("y","test"),item("z","hide"),item("w","spell")]}
    const rows=cards(doc,{actions:[direct("x"),direct("x"),direct("y",{disabled:true}),
        direct("z",{executable:false}),direct("w",{id:"fallback-basic-attack"}),direct("unrelated")]})
    assert.equal(rows.length,4)
    assert.deepEqual(rows.filter(r=>r.mapped).map(r=>r.id),["x"])
})

test("Indirect activation must match the trait, the source and the owner, never receive double credit",()=>{
    const owner="13K3XK2A3wwxVKLD", id="93TfWPoMzBoaneMx"
    const doc={_id:owner,items:[item(id,"cunning-action")]}
    const npc={actions:[],srd:{monster:{cunningAction:true}}}
    assert.equal(cards(doc,npc)[0].via,"cunningAction")
    assert.ok(!cards(doc,{actions:[]})[0].via)
    assert.ok(!cards({...doc,_id:"x"},npc)[0].via)
    assert.ok(!cards({...doc,items:[item("x","cunning-action")]},npc)[0].via)
    assert.ok(!cards({...doc,items:[item(id,"aggressive")]},npc)[0].via)
    assert.ok(!cards(doc,{...npc,actions:[direct(id)]})[0].via)
})

test("Bestiary integrity is tied to parent, nested IDs and card type, even when identifiers repeat",()=>{
    const coverage=rows=>bestiaryAudit(report(rows),base)
    const {issues,stats}=coverage([...inventory].reverse())
    assert.deepEqual(issues,[])
    assert.deepEqual(stats.bestiaryCards,{count:2,total:2,percent:100})
    for (const mutate of [
        a=>a.pop(),a=>a.push(a[0]),a=>a[0].issues.push("projection"),a=>a[0].uuid="other",
        a=>a[0].cards.push(a[0].cards[0]),a=>a[0].cards.pop(),a=>a[0].cards[0].type="spell",
        a=>a[0].cards[0].id="x",a=>a[0].cards[0].key="substitution",
        a=>a[0].cards[0].mapped="yes",a=>a[0].cards[0].via="parry",a=>a[0].cards=null
    ]) {
        const rows=structuredClone(inventory)
        mutate(rows)
        const damaged=coverage(rows)
        assert.ok(damaged.issues.length,String(mutate))
        assert.equal(damaged.stats.bestiaryCards.count,0)
        assert.equal(damaged.stats.bestiaryCards.total,2)
    }
    assert.ok(bestiaryAudit(report(inventory,{...base,action:1}),base).issues.length)
    assert.ok(bestiaryAudit({},base).issues.length)
})

test("Pending rows keep the full actor and item address and only count distinct mechanics once",()=>{
    const rows=structuredClone(inventory)
    for(const r of rows) r.cards[0].mapped=false
    const {stats,issues}=bestiaryAudit(report(rows),base)
    assert.deepEqual(issues,[])
    assert.equal(stats.bestiaryKeys,1)
    assert.equal(stats.bestiaryOwners,2)
    assert.equal(stats.pendingBestiary.length,2)
    assert.deepEqual(stats.pendingBestiary.map(t=>t.uuid).sort(),rows.map(r=>r.uuid+".Item.shared"))
})

test("Arcane Hand cards need both the embedded identity and a successful spell run",()=>{
    const r=actor("iHj5Tkm6HRgXuaWP","arcane-hand")
    r.cards=[{id:"flSMgvK8J2USFtGo",key:"clenched-fist",type:"action",via:"arcane-hand",mapped:false}]
    const spell={uuid:"Compendium.dnd5e.spells.Item.a2KJHCIbY5Mi4Dmn",key:"arcane-hand",type:"spell",status:"active"}
    const checked={...spell,triggered:true,issues:[],observed:["damage","effect"]}
    const p=indexBestiary([r])
    const totals=(check,src=spell)=>bestiaryAudit({...report([r],p),sources:[src],spellChecks:[check]},p).stats.bestiaryIndirect
    assert.equal(totals(checked),1)
    assert.equal(totals(checked,{...spell,key:"mage-hand"}),0)
    for (const patch of [{key:"mage-hand"},{triggered:false},{issues:["invalid"]},{uuid:"x"},{observed:[]}])
        assert.equal(totals({...checked,...patch}),0)
    r.cards[0].id="foreign"
    assert.equal(totals(checked),0)
})

const installed=existsSync(packDirectory) ? test : test.skip

installed("Inventory of 337 installed NPCs stays reproducible, including reused summon rows",async()=>{
    const {monsters}=await readPacks(["monsters"])
    const first=monsters.find(d=>d.system.identifier==="wolf")
    const other=monsters.find(d=>d.system.identifier==="goblin-warrior")
    const wolf=actor(first._id,first.system.identifier)
    const importGaps=[]
    const record=doc=>{
        const npc=project(doc)
        for (const warning of npc.warnings) if (warning.endsWith(" — нет отдельного действия в симуляторе"))
            importGaps.push([doc.name,warning.split(" — ")[0]])
        return npc
    }
    const row={...wolf,matched:true,sourceIntact:true,cards:cards(first,record(first))}
    const second={...actor(other._id,other.system.identifier),matched:false,sourceIntact:true}
    const before=JSON.stringify(first)
    const projected=new Set()
    const rows=exerciseBestiary(monsters,[row,second],doc=>{
        assert.ok(!projected.has(doc._id))
        projected.add(doc._id)
        return record(doc)
    })
    assert.equal(projected.size,336)
    assert.ok(!projected.has(first._id))
    assert.ok(projected.has(other._id))
    assert.equal(JSON.stringify(first),before)
    assert.deepEqual(indexBestiary(rows),installedBestiary)
    assert.equal(installedBestiary.actors,337)
    const spell={uuid:"Compendium.dnd5e.spells.Item.a2KJHCIbY5Mi4Dmn",key:"arcane-hand",type:"spell",status:"active"}
    const r={...report(rows,installedBestiary),sources:[spell],spellChecks:[{...spell,triggered:true,issues:[],observed:["effect"]}]}
    const {issues,stats:s}=bestiaryAudit(r)
    assert.deepEqual(issues,[])
    assert.equal(s.bestiaryActors,337)
    // All 248 prior spell links plus the guardian naga's Mending.
    assert.deepEqual(s.bestiarySpells,{count:249,total:249,percent:100})
    const mending=rows.find(r=>r.key==="guardian-naga").cards.find(c=>c.key==="mending")
    assert.deepEqual(mending,{id:"kjmjY0zlE6IEiQVL",key:"mending",type:"spell",mapped:true})
    assert.equal(s.bestiaryOutside,60)
    assert.equal(s.bestiaryExcluded,4)
    assert.equal(s.bestiaryCards.total,960)
    assert.ok(s.bestiaryDirect>=902)
    assert.ok(s.bestiaryCards.count>=916)
    const required={
        ghost:["possession","horrifying-visage"],vampire:["move","charm","children-of-the-night"],wraith:["create-specter"],
        "succubus-incubus":["charm"],aboleth:["enslave"],lich:["cantrip","frightening-gaze"],
        solar:["blinding-gaze"],"sphinx-of-lore":["cast-a-spell"],"sphinx-of-valor":["cast-a-spell"],tarrasque:["move"],
        roper:["tendril","reel","multiattack"],chuul:["tentacles"],"gibbering-mouther":["blinding-spittle","multiattack"],
        "animated-rug-of-smothering":["smother"],"black-pudding":["split"],"ochre-jelly":["split"],
        knight:["leadership"],priest:["divine-eminence"],"shield-guardian":["shield"],
        "stone-golem":["stone-golem-slow"],"clay-golem":["haste"],nalfeshnee:["horror-nimbus"],
        harpy:["luring-song"],darkmantle:["darkness-aura"],vrock:["spores"],dretch:["fetid-cloud"],kraken:["ink-cloud"]
    }
    const indexed=new Map(rows.map(row=>[row.key,row.cards]))
    for (const [owner,keys] of Object.entries(required)) {
        for (const key of keys) assert.ok(indexed.get(owner)?.some(c=>c.key===key && c.mapped),owner+"."+key)
    }
    const jumps=rows.filter(r=>r.cards.some(c=>c.key==="teleport" && c.mapped && c.type==="action"))
    assert.deepEqual(jumps.map(r=>r.key).sort(),["balor","blink-dog","marilith","nalfeshnee","solar",
        "sphinx-of-lore","sphinx-of-valor","unicorn"])
    for (const [owner,key] of [["giant-frog","swallow"],["giant-toad","swallow"],["remorhaz","swallow"],
        ["behir","swallow"],["tarrasque","swallow"],["vrock","spores"],
        ["animated-rug-of-smothering","smother"],["kraken","ink-cloud"],["will-o-wisp","consume-life"]]) {
        const row=rows.find(r=>r.key===owner)
        const source=monsters.find(d=>d.system.identifier===owner)
        const card=row.cards.find(c=>c.key===key)
        const real=project(source).actions.some(a=>a.sourceId===card.id && a.executable && !a.disabled &&
            ["action","bonus","legendary"].includes(a.actionSlot))
        assert.equal(card.mapped,real,owner+"."+key)
        if (key==="swallow") assert.ok(real,owner)
    }
    assert.ok(s.bestiaryIndirect>=14)
    assert.equal(s.bestiaryDirect+s.bestiaryIndirect,s.bestiaryCards.count)
    assert.equal(s.pendingBestiary.length,960-s.bestiaryCards.count)
    const names=new Map(monsters.flatMap(m=>m.items.map(i=>[
        "Compendium.dnd5e.monsters.Actor."+m._id+".Item."+i._id,[m.name,i.name]
    ])))
    assert.deepEqual(importGaps.sort(),s.pendingBestiary.map(row=>names.get(row.uuid)).sort())
    assert.equal(s.pendingBestiary.length,new Set(s.pendingBestiary.map(t=>t.uuid)).size)
    assert.equal(s.bestiaryKeys,new Set(s.pendingBestiary.map(t=>t.key)).size)
    assert.equal(s.bestiaryOwners,new Set(s.pendingBestiary.map(t=>t.owner)).size)
    assert.ok(!s.pendingBestiary.some(t=>["detect","frightful-presence","cunning-action","parry","clenched-fist"].includes(t.key)))
    const broken=exerciseBestiary([first],[],()=>{throw Error("bad projection")})
    assert.equal(broken[0].issues.length,1)
})

test("a rider or an action in another slot cannot stand in for a monster power",()=>{
    const i=item("mark","test")
    i.system.activities.b={activation:{type:"bonus"},disabled:true}
    const mapped=(slot,extra={})=>cards({items:[i]},{actions:[direct("mark",{actionSlot:slot,...extra})]})[0].mapped
    for(const wrong of ["bonus","special","turnEnd","reaction","legendary",undefined]) assert.equal(mapped(wrong),false)
    assert.equal(mapped("action"),true)
    i.system.activities.b.disabled=false
    assert.equal(mapped("bonus"),true)
    i.type="spell"
    i.system.identifier="shield"
    i.system.activation={type:"reaction"}
    assert.equal(mapped("action"),false)
    assert.equal(mapped("reaction"),true)
    i.system.activation={type:"minute",value:"1"}
    assert.equal(mapped("action"),false)
    assert.equal(mapped("action",{srd:{castTurns:10}}),true)
})
