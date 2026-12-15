import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "./heroes/srd-fixture.mjs"

const check=existsSync(packDirectory)?test:test.skip
check("SRD 2014 gear trials exercise real combat, stock, equipment and attunement without altering pack records",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const keys=["longsword-1","dagger-2","shortbow-3","shield-2","chain-mail-1","elven-chain","glamoured-studded-leather","dragon-scale-mail","ring-of-protection","ring-of-fire-resistance",
        "bracers-of-defense","cloak-of-protection","potion-of-healing","potion-of-greater-healing",
        "potion-of-superior-healing","potion-of-supreme-healing"]
    const selected=items.filter(i=>keys.includes(i.system.identifier))
    const before=structuredClone(selected)
    const rows=exerciseItems(selected)
    assert.equal(new Set(rows.map(r=>r.uuid)).size,keys.length)
    for (const r of rows) {
        assert.deepEqual(r.issues,[],r.key+" "+r.issues.join())
        assert.ok(r.triggered && r.sourceIntact && r.costVerified && r.restrictionsVerified,r.key)
        assert.ok(r.observed.length)
    }
    assert.deepEqual(selected,before)
    const ring=selected.find(i=>i.system.identifier==="ring-of-protection")
    ring.effects[0].disabled=true
    assert.equal(exerciseItems([ring])[0].triggered,false)
})

check("each special SRD weapon has a witnessed use and a control case, not merely an activity",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const selected=items.filter(i=>i.type==="weapon" && /^(holy-avenger-|dragon-slayer-|giant-slayer-|scimitar-of-speed$|flame-tongue-|frost-brand-|dwarven-thrower$)/.test(i.system.identifier))
    const rows=exerciseItems(selected)
    assert.equal(rows.length,30)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.observed.includes("damage") && r.restrictionsVerified && r.costVerified && r.sourceIntact))
    const blade=selected.find(i=>i.system.identifier==="flame-tongue-longsword")
    Object.values(blade.system.activities).find(a=>a.damage?.parts?.length).disabled=true
    assert.equal(exerciseItems([blade])[0].triggered,false)
})

check("all 15 active SRD boost potion sources have a separate cost and outcome check",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const selected=items.filter(i=>/^potion-of-(?:[a-z]+-resistance|speed|invisibility|heroism|water-breathing|flying)$/.test(i.system.identifier))
    const checks=exerciseItems(selected)
    assert.equal(checks.length,15)
    assert.deepEqual(checks.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(checks.every(r=>r.observed.length && r.costVerified && r.restrictionsVerified && r.sourceIntact))
})

check("ten protective and mobility item trials verify actual UUIDs and restrictions",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const keys="brooch-of-shielding periapt-of-proof-against-poison periapt-of-wound-closure cloak-of-displacement mantle-of-spell-resistance spellguard-shield goggles-of-night ring-of-swimming necklace-of-adaptation ring-of-feather-falling".split(" ")
    const chosen=items.filter(i=>keys.includes(i.system.identifier))
    const rows=exerciseItems(chosen)
    assert.equal(rows.length,10)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.costVerified && r.restrictionsVerified && r.sourceIntact))
    for(const item of chosen) item._id="OtherId123456789"
    assert.equal(exerciseItems(chosen).filter(c=>!c.triggered).length,10)
})

check("all 13 strength sources are tested against score, derived check, attack and eligibility or payment",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const chosen=items.filter(i=>/^(?:(belt|potion)-of-\w+-giant-strength|gauntlets-of-ogre-power)$/.test(i.system.identifier))
    const weapon=items.find(i=>i.system.identifier==="longsword")
    const rows=exerciseItems([...chosen,weapon])
    assert.equal(rows.length,13)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.observed.includes("ability") && r.costVerified && r.restrictionsVerified && r.sourceIntact))
    for(const doc of chosen) doc._id="MissingItem98765"
    assert.equal(exerciseItems([...chosen,weapon]).filter(r=>!r.triggered).length,13)
})

check("both Summon activity probes require a working creature and fail with a mismatched bestiary UUID",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const selected=items.filter(i=>["staff-of-the-python","ring-of-djinni-summoning"].includes(i.system.identifier))
    const before=structuredClone(selected)
    const rows=exerciseItems(selected)
    assert.equal(rows.length,2)
    for (const row of rows) {
        assert.deepEqual(row.issues,[])
        assert.ok(row.triggered && row.restrictionsVerified && row.costVerified && row.sourceIntact)
        assert.equal(row.scenario,"summonDevice")
    }
    assert.deepEqual(selected,before)
    for(const item of selected) Object.values(item.system.activities).find(a=>a.type==="summon").profiles[0].uuid="other"
    assert.ok(exerciseItems(selected).every(row=>!row.triggered && row.issues.length))
})

check("all 15 non-spell summoning items need a recorded combat outcome, their real price and conditions",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>/^(bag-of-tricks-|elemental-gem-|.*-horn-of-valhalla$|.*-of-(?:commanding|controlling)-.*-elementals$)/.test(i.system.identifier))
    assert.equal(docs.length,15)
    const prev=structuredClone(docs),checks=exerciseItems(docs)
    assert.equal(checks.length,15)
    assert.deepEqual(checks.filter(c=>!c.triggered).map(c=>[c.key,c.issues]).slice(0,3),[])
    assert.ok(checks.every(c=>c.restrictionsVerified && c.costVerified && c.sourceIntact && c.scenario==="tableDevice" &&
        c.observed.includes("summon")))
    assert.deepEqual(docs,prev)
    for (const d of docs) Object.values(d.system.activities)[0].consumption.targets[0].value="0"
    const broken=exerciseItems(docs)
    assert.equal(broken.length,15)
    assert.ok(broken.every(c=>!c.triggered && c.issues.length))
    for(const d of prev) d._id="OtherOrigin"
    assert.ok(exerciseItems(prev).every(c=>!c.triggered))
})

check("eleven figurines require the right independent SRD source, active monster, return and charge",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>i.system.identifier.startsWith("figurine-of-wondrous-power-"))
    assert.equal(docs.length,11)
    const before=structuredClone(docs),checks=exerciseItems(docs)
    assert.equal(checks.length,11)
    assert.deepEqual(checks.filter(c=>!c.triggered).map(c=>[c.key,c.issues]).slice(0,3),[])
    assert.ok(checks.every(c=>c.restrictionsVerified && c.costVerified && c.sourceIntact &&
        c.scenario==="figurineDevice" && c.observed.includes("summon")))
    assert.deepEqual(docs,before)
    for (const d of docs) Object.values(d.system.activities)[0].consumption.targets[0].value="0"
    const broken=exerciseItems(docs)
    assert.equal(broken.length,11)
    assert.ok(broken.every(c=>!c.triggered && c.issues.length))
    for (const d of before) d.system.description.value=d.system.description.value.replace(/monsters\.Actor\.\w+/g,"monsters.Actor.Other")
    assert.ok(exerciseItems(before).every(c=>!c.triggered))
})

check("armor of resistance requires the correct table, exact real source and observed mitigation",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>i.system.identifier.endsWith("-armor-of-resistance"))
    const checks=exerciseItems(docs)
    assert.equal(checks.length,12)
    assert.ok(checks.every(c=>c.triggered && c.scenario==="resistanceArmor" && c.observed.includes("defense") &&
        c.sourceIntact && c.costVerified && c.restrictionsVerified))
    const wrong=structuredClone(docs)
    for(const d of wrong)d.system.description.value=d.system.description.value.replaceAll("VRqG3F72ebgNHyVR","wrong")
    for(const d of docs)d._id="wrong"
    const broken=exerciseItems([...wrong,...docs])
    assert.equal(broken.length,24)
    assert.ok(broken.every(c=>!c.triggered && c.issues.length))
})

check("both size potions must demonstrate the right size, rolled duration, real source and price",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const potions=items.filter(i=>/^potion-of-(?:growth|diminution)$/.test(i.system.identifier))
    const rows=exerciseItems(potions)
    assert.equal(rows.length,2)
    assert.ok(rows.every(r=>r.triggered && r.observed.includes("effect") && r.restrictionsVerified && r.costVerified && r.sourceIntact))
    ;[potions[0]._id,potions[1]._id]=[potions[1]._id,potions[0]._id]
    assert.ok(exerciseItems(potions).every(r=>r.issues.length && !r.triggered))
})

check("missile gloves show a paid reaction with and without a catch and reject invalid sources",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const doc=items.find(i=>i.system.identifier==="gloves-of-missile-snaring")
    const rows=exerciseItems([doc])
    assert.equal(rows.length,1)
    assert.ok(rows[0].triggered && rows[0].scenario==="missileGloves" && rows[0].observed.includes("defense") &&
        rows[0].sourceIntact && rows[0].costVerified && rows[0].restrictionsVerified)
    const broken=structuredClone(doc)
    Object.values(broken.system.activities)[0].disabled=true
    doc._id="wrong"
    const failed=exerciseItems([doc,broken])
    assert.equal(failed.length,2)
    assert.ok(failed.every(r=>r.issues.length && !r.triggered))
})

check("war wand and bow checks detect missing sources, swapped grades and suppressed effects",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>/^(bracers-of-archery|wand-of-the-war-mage-[123])$/.test(i.system.identifier))
    const checks=exerciseItems(docs)
    assert.equal(checks.length,4)
    assert.deepEqual(checks.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(checks.every(c=>c.observed.includes("attack") && c.costVerified && c.restrictionsVerified && c.sourceIntact))
    const off=structuredClone(docs)
    for(const d of off)d.effects[0].disabled=true
    const wrong=docs.map((d,i)=>({...d,_id:docs[(i+1)%docs.length]._id}))
    const bad=exerciseItems([...off,...wrong])
    assert.equal(bad.length,8)
    assert.ok(bad.every(c=>!c.triggered && c.issues.length))
})

check("all eight ability items must change a save and reject missing, suppressed or swapped sources",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>["headband-of-intellect","amulet-of-health","ioun-stone-of-agility","ioun-stone-of-fortitude","ioun-stone-of-insight","ioun-stone-of-intellect","ioun-stone-of-leadership","ioun-stone-of-strength"].includes(i.system.identifier))
    const checks=exerciseItems(docs)
    assert.equal(checks.length,8)
    assert.deepEqual(checks.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(checks.every(c=>c.observed.includes("defense") && c.costVerified && c.restrictionsVerified && c.sourceIntact))
    const bad=structuredClone(docs)
    for (const doc of bad) {
        if (doc.effects[0]) doc.effects[0].disabled=true
        else doc._id="absent"
    }
    const replaced=docs.map((doc,i)=>({...doc,_id:docs[(i+1)%docs.length]._id}))
    const failed=exerciseItems([...bad,...replaced])
    assert.equal(failed.length,16)
    assert.ok(failed.every(c=>!c.triggered && c.issues.length))
})

check("the periapt must prevent actual disease effects but never grant poison immunity",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const doc=items.find(i=>i.system.identifier==="periapt-of-health")
    const [row]=exerciseItems([doc])
    assert.ok(row?.observed.includes("defense") && row.triggered && row.costVerified && row.restrictionsVerified && row.sourceIntact)
    doc._id="iiQxTvDOhPGW5spF"
    const [wrong]=exerciseItems([doc])
    assert.ok(!wrong.triggered && wrong.issues.length)
})

check("movement items must pay the observed cost of a different route and reject swapped IDs",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const keys=["boots-of-striding-and-springing","gloves-of-swimming-and-climbing","ring-of-free-action"]
    const docs=keys.map(k=>items.find(i=>i.system.identifier===k))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,3)
    assert.deepEqual(rows.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(rows.every(c=>c.costVerified && c.restrictionsVerified && c.observed.includes("movement") && c.sourceIntact))
    const wrong=docs.flatMap(d=>docs.filter(t=>t!==d).map(t=>({...d,_id:t._id})))
    const failed=exerciseItems(wrong)
    assert.equal(failed.length,6)
    assert.ok(failed.every(c=>!c.triggered && c.issues.length))
})

check("stealth and sight trials require actual steps, observation, hood toggles or the bat cloak passive",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const keys=["boots-of-elvenkind","cloak-of-elvenkind","eyes-of-the-eagle","cloak-of-the-bat","cloak-of-the-manta-ray"]
    const docs=keys.map(k=>items.find(i=>i.system.identifier===k))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,5)
    assert.deepEqual(rows.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(rows.every(c=>c.observed.includes(c.key==="cloak-of-the-manta-ray" ? "movement":"effect") &&
        c.costVerified && c.restrictionsVerified && c.sourceIntact))
    const wrong=docs.map((d,i)=>({...d,_id:docs[(i+1)%5]._id}))
    assert.ok(exerciseItems(wrong).every(c=>!c.triggered && c.issues.length))
})

check("three real reaction items must change concrete outcomes and keep a negative comparison",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const keys=["ring-of-evasion","dwarven-plate","arrow-catching-shield"]
    const docs=keys.map(k=>items.find(i=>i.system.identifier===k))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,3)
    assert.deepEqual(rows.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(rows.every(c=>c.observed.includes(c.key==="dwarven-plate"?"movement":"defense") &&
        c.costVerified && c.restrictionsVerified && c.sourceIntact))
    const bad=docs.map(d=>{
        const item=structuredClone(d)
        Object.values(item.system.activities)[0].activation.type="action"
        return item
    })
    const swapped=docs.map((d,i)=>({...d,_id:docs[(i+1)%3]._id}))
    for(const cases of [bad,swapped]){
        const results=exerciseItems(cases)
        assert.equal(results.length,3)
        assert.ok(results.every(c=>!c.triggered && c.issues.length>0))
    }
})

check("six movement items need real travel and price checks, swapped sources and disabled effects fail",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const keys="ring-of-water-walking slippers-of-spider-climbing boots-of-speed winged-boots wings-of-flying potion-of-climbing".split(" ")
    const docs=keys.map(k=>items.find(i=>i.system.identifier===k))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,6)
    assert.deepEqual(rows.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(rows.every(c=>c.observed.includes("movement") && c.costVerified && c.restrictionsVerified && c.sourceIntact))
    const inactive=structuredClone(docs)
    for(const item of inactive) {
        const a=Object.values(item.system.activities)[0]
        if (a) a.disabled=true
        else item.system.type.value="wand"
    }
    const swapped=docs.map((d,i)=>({...d,_id:docs[(i+1)%docs.length]._id}))
    for(const bad of [inactive,swapped]){
        const results=exerciseItems(bad)
        assert.equal(results.length,6)
        assert.ok(results.every(c=>!c.triggered && c.issues.length>0))
    }
})

check("eight real blades must land their conditional extra damage, without independently usable riders",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const keys="longsword-of-life-stealing longsword-of-sharpness greatsword-of-life-stealing greatsword-of-sharpness rapier-of-life-stealing shortsword-of-life-stealing scimitar-of-life-stealing scimitar-of-sharpness".split(" ")
    const docs=items.filter(i=>keys.includes(i.system.identifier))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,8)
    assert.deepEqual(rows.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(rows.every(c=>c.observed.includes("damage") && c.costVerified && c.restrictionsVerified && c.sourceIntact))
    for(const change of [a=>a._id="wrong",a=>a.disabled=true,a=>a.damage.parts[0].number=1]) {
        const bad=structuredClone(docs)
        for(const d of bad) change(Object.values(d.system.activities).find(a=>a.type==="damage"))
        const results=exerciseItems(bad)
        assert.equal(results.length,8)
        assert.ok(results.every(c=>!c.triggered && c.issues.length>0))
    }
})

check("five nine lives stealers require an actual critical kill and never a spare save roll",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>i.system.identifier.startsWith("nine-lives-stealer-"))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,5)
    assert.deepEqual(rows.filter(c=>!c.triggered).map(c=>[c.key,c.issues]),[])
    assert.ok(rows.every(c=>c.scenario==="chargedBlade" && c.observed.includes("effect") && c.costVerified && c.restrictionsVerified && c.sourceIntact))
    const {originProgress}=await import("../tools/combat-readiness.mjs")
    const sources=rows.map(({key,uuid})=>({key,uuid,magical:true,casts:[]}))
    assert.equal(originProgress({sources:[],items:sources,itemChecks:rows}).itemProperties.count,5)
    for(const change of [a=>a._id="other",a=>a.disabled=true,a=>a.save.dc.formula="2",a=>a.consumption.targets=[]]){
        const altered=structuredClone(docs)
        for(const doc of altered) change(Object.values(doc.system.activities).find(a=>a.type==="save"))
        const result=exerciseItems(altered)
        assert.equal(result.length,5)
        assert.ok(result.every(c=>!c.triggered && c.issues.length))
    }
})

check("wounding sword trials require the hit, bleed, blocked recovery and the save of all five cards",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>i.system.identifier.endsWith("-of-wounding"))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,5)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.scenario==="woundingSword" && r.costVerified && r.restrictionsVerified && r.sourceIntact))
    const {originProgress}=await import("../tools/combat-readiness.mjs")
    const sources=rows.map(({key,uuid})=>({key,uuid,magical:true,casts:[]}))
    assert.equal(originProgress({sources:[],items:sources,itemChecks:rows}).itemProperties.count,5)
    for (const doc of docs) {
        Object.values(doc.system.activities).find(a=>a.type==="save").save.dc.formula="13"
    }
    const broken=exerciseItems(docs)
    assert.equal(broken.length,5)
    assert.ok(broken.every(r=>!r.triggered && r.issues.length))
})

check("both mace trials distinguish creatures, attack bonuses, execution and the actual threshold",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>["mace-of-disruption","mace-of-smiting"].includes(i.system.identifier))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,2)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.scenario==="strikeMace" && r.costVerified && r.restrictionsVerified && r.sourceIntact))
    const {originProgress}=await import("../tools/combat-readiness.mjs")
    const sources=rows.map(({key,uuid})=>({key,uuid,magical:true,casts:[]}))
    assert.equal(originProgress({sources:[],items:sources,itemChecks:rows}).itemProperties.count,2)
    for (const doc of docs) {
        Object.values(doc.system.activities).find(a=>a.type==="damage").damage.parts[0].number=1
    }
    const broken=exerciseItems(docs)
    assert.equal(broken.length,2)
    assert.ok(broken.every(r=>!r.triggered && r.issues.length))
})

check("charged staff trials include the power passive, last charge, withering save and a miss",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>["staff-of-power","staff-of-withering"].includes(i.system.identifier))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,2)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.scenario==="chargedStaff" && r.costVerified && r.restrictionsVerified && r.sourceIntact))
    const {originProgress}=await import("../tools/combat-readiness.mjs")
    const sources=rows.map(({key,uuid})=>({key,uuid,magical:true,casts:[]}))
    assert.equal(originProgress({sources:[],items:sources,itemChecks:rows}).itemProperties.count,2)
    for (const doc of docs) {
        Object.values(doc.system.activities).find(a=>a.type==="damage").disabled=true
    }
    const broken=exerciseItems(docs)
    assert.equal(broken.length,2)
    assert.ok(broken.every(r=>!r.triggered && r.issues.length))
})

check("marked weapons require an arrow plus a separate oath, or the dagger action followed by a real hit",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>["oathbow","dagger-of-venom"].includes(i.system.identifier))
    const testItems=[...docs,items.find(i=>i.system.identifier==="arrow")]
    const rows=exerciseItems(testItems)
    assert.equal(rows.length,2)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.scenario==="markedWeapon" && r.costVerified && r.restrictionsVerified && r.sourceIntact))
    const {originProgress}=await import("../tools/combat-readiness.mjs")
    const sources=rows.map(({key,uuid})=>({key,uuid,magical:true,casts:[]}))
    assert.equal(originProgress({sources:[],items:sources,itemChecks:rows}).itemProperties.count,2)
    for (const doc of docs) {
        Object.values(doc.system.activities).find(a=>a.type==="damage" || a.type==="save").disabled=true
    }
    const broken=exerciseItems(testItems)
    assert.equal(broken.length,2)
    assert.ok(broken.every(r=>!r.triggered && r.issues.length))
})

check("charged throws and terror have verifiable costs, targeting and saves",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>["mace-of-terror","javelin-of-lightning","hammer-of-thunderbolts"].includes(i.system.identifier))
    const checkItems=()=>exerciseItems([...docs,...items.filter(i=>["3TWT5bv3z5zGUZCe","ER75WHewYN04Zp11"].includes(i._id))]).filter(r=>docs.some(i=>i.system.identifier===r.key))
    const rows=checkItems()
    assert.equal(rows.length,3)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.scenario==="specialWeapon" && r.costVerified && r.restrictionsVerified && r.sourceIntact))
    const {originProgress}=await import("../tools/combat-readiness.mjs")
    const sources=rows.map(({key,uuid})=>({key,uuid,magical:true,casts:[]}))
    assert.equal(originProgress({sources:[],items:sources,itemChecks:rows}).itemProperties.count,3)
    for (const doc of docs) {
        Object.values(doc.system.activities).filter(a=>a.type==="save").forEach(a=>a.disabled=true)
    }
    const broken=checkItems()
    assert.equal(broken.length,3)
    assert.ok(broken.every(r=>!r.triggered && r.issues.length))
})

check("three real berserker axes and three vorpal variants exercise their own triggers and restrictions",async()=>{
    const {exerciseItems}=await import("../tools/combat-item-checks.mjs")
    const {items}=await readPacks(["items"])
    const docs=items.filter(i=>["berserker-battleaxe","berserker-handaxe","berserker-greataxe","vorpal-longsword","vorpal-greatsword","vorpal-scimitar"].includes(i.system.identifier))
    const rows=exerciseItems(docs)
    assert.equal(rows.length,6)
    assert.deepEqual(rows.filter(r=>!r.triggered).map(r=>[r.key,r.issues]),[])
    assert.ok(rows.every(r=>r.scenario==="cursedEdge" && r.costVerified && r.restrictionsVerified && r.sourceIntact))
    const {originProgress}=await import("../tools/combat-readiness.mjs")
    const sources=rows.map(({key,uuid})=>({key,uuid,magical:true,casts:[]}))
    assert.equal(originProgress({sources:[],items:sources,itemChecks:rows}).itemProperties.count,6)
    for (const doc of docs) {
        Object.values(doc.system.activities).filter(a=>a.type==="damage" || a.type==="save").forEach(a=>a.disabled=true)
    }
    const broken=exerciseItems(docs)
    assert.equal(broken.length,6)
    assert.ok(broken.every(r=>!r.triggered && r.issues.length))
})
