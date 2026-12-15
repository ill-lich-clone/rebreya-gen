import test from "node:test"
import assert from "node:assert/strict"
import {existsSync,readFileSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {CombatantModel} from "../../scripts/combat-simulator.mjs"
import {summonIndex,profileFor,instantiate} from "../../scripts/srd/summon-catalog.mjs"
import {compile,project,eligibleSource,compilePassives} from "../../tools/compile-summons.mjs"

const spawn=(key,id="new")=>instantiate(CombatantModel,profileFor(key),id,"party")
test("summon catalogue is stable, portable, contains individual SRD creatures only and excludes made-up basic attacks",()=>{
    assert.equal(summonIndex.length,117)
    assert.equal(new Set(summonIndex.map(p=>p.key)).size,117)
    assert.equal(new Set(summonIndex.map(p=>p.uuid)).size,117)
    assert.ok(Object.isFrozen(summonIndex))
    assert.deepEqual(summonIndex.filter(p=>["monstrosity","fiend"].includes(p.kind)).map(p=>p.key),["griffon","nightmare"])
    assert.ok(spawn("griffon").srd.monster.keen.sight)
    assert.deepEqual(spawn("nightmare").srd.monster.light,{bright:10,dim:20})
    assert.deepEqual(summonIndex.filter(p=>p.kind==="humanoid").map(p=>p.key),["berserker"])
    assert.ok(!profileFor("swarm-of-insects"))
    assert.ok(!profileFor("constructor"))
    assert.ok(!profileFor("Compendium.dnd5e.actors24.Actor.yawTeS8u2FCfzzZH"))
    assert.equal(profileFor("wolf"),profileFor("Compendium.dnd5e.monsters.Actor.yawTeS8u2FCfzzZH"))
    assert.equal(profileFor("giant-constrictor-snake").id,"NpvwE1feOHyEqAbP")
    assert.equal(profileFor("djinni").id,"5P1VGAZQwOilwZQf")
    for(const p of summonIndex) {
        assert.ok(Object.isFrozen(p))
        const f=spawn(p.key)
        assert.equal(f.srd.identifier,p.key)
        assert.equal(f.srd.kind,p.kind)
        assert.equal(f.team,"party")
        assert.equal(f.id,"new")
        assert.equal(f.baseId,"new")
        assert.equal(f.maxHP,f.currentHP)
        assert.ok(!f.actions.some(a=>a.id==="fallback-basic-attack"))
        assert.equal(f.actions.some(a=>a.executable && !a.disabled),p.canFight)
        assert.equal(f.srd.coverage,undefined)
        assert.deepEqual(f.size,{width:p.width,height:p.height})
        assert.equal(f.depth,p.depth)
    }
    assert.deepEqual(summonIndex.filter(p=>!p.canFight).map(p=>p.key).sort(),["frog","giant-fly","sea-horse"])
})

test("a summoned NPC keeps its own actions, saves, ammunition, traits and pools",()=>{
    const wolf=spawn("wolf")
    const other=spawn("wolf","two")
    assert.ok(wolf.srd.monster.packTactics)
    assert.equal(wolf.actions[0].hitSave.dc,11)
    assert.equal(wolf.actions[0].hitSave.condition,"prone")
    wolf.srd.monster.packTactics=false
    wolf.actions[0].hitSave.dc=99
    wolf.actions[0].attacks[0].damageParts[0].formula="99"
    assert.ok(other.srd.monster.packTactics)
    assert.equal(other.actions[0].hitSave.dc,11)
    assert.notEqual(other.actions[0].attacks[0].damageParts[0].formula,"99")
    assert.equal(spawn("wolf").actions[0].hitSave.dc,11)
    assert.deepEqual(spawn("satyr").srd.ammoKinds,["arrows"])
    assert.deepEqual(spawn("giant-ape").srd.ammoKinds,["thrown"])
    assert.ok(spawn("zombie").srd.monster.undeadFortitude)
    assert.ok(spawn("skeleton").vulnerabilities.includes("bludgeoning"))
    assert.ok(spawn("couatl").actions.some(a=>a.tags.includes("spell")))
})

test("the checked-in profiles match the local installed pack, with no world data or asset paths",{skip:!existsSync(packDirectory)},async()=>{
    const {monsters}=await readPacks(["monsters"])
    const docs=monsters.filter(eligibleSource)
    assert.ok(compilePassives(monsters)===readFileSync(new URL("../../scripts/combat/monster-passives.mjs",import.meta.url),"utf8"))
    assert.equal(docs.length,117)
    for (const [id,dc] of [["NpvwE1feOHyEqAbP",16],["UTuKdTah1DKfPwWe",14]]) {
        const snake=structuredClone(docs.find(d=>d._id===id))
        const attack=snake.items.find(i=>i.system.identifier==="constrict")
        const getDC=()=>project(snake).actions.find(a=>a.sourceId===attack._id)?.srd?.constrictDC
        attack.name="Сжимание"
        attack.system.description.value=""
        assert.equal(getDC(),dc)
        snake._id="copied0000000000"
        snake._stats={compendiumSource:null}
        assert.equal(getDC(),undefined,"a copied attack and species identifier do not prove the origin")
        snake._stats.compendiumSource="Compendium.dnd5e.monsters.Actor."+id
        assert.equal(getDC(),dc)
        snake._id=id
        snake._stats.compendiumSource="Compendium.other.monsters.Actor."+id
        assert.equal(getDC(),undefined)
        snake._stats.compendiumSource="Compendium.dnd5e.monsters."+id
        assert.equal(getDC(),dc)
        attack.system.source.rules="2024"
        assert.equal(getDC(),undefined)
        attack.system.source.rules="2014"
        Object.values(attack.system.activities)[0]._id="fake"
        assert.equal(getDC(),undefined)
    }
    const changed=structuredClone(docs[0])
    changed.system.source.rules="2024"
    assert.ok(!eligibleSource(changed))
    const existing=readFileSync(new URL("../../scripts/srd/summon-data.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n")
    assert.ok(!/\.webp|\.svg|<p>|"description"|"ownership"|"macro"|"texture"|"prototypeToken"/i.test(existing))
    assert.ok(compile(monsters)===existing,"rebuild the portable catalogue using the current adapter and verify any source changes")
    for(const doc of docs) {
        const f=spawn(doc.system.identifier)
        const npc=project(doc)
        assert.equal(npc.depth,doc.prototypeToken?.depth ?? 1,doc.name+" depth")
        assert.equal(f.depth,npc.depth)
        for(const field of ["maxHP","AC","saveBonuses","abilityMods","initiativeBonus","movement","resistances","immunities","conditionImmunities","vulnerabilities","senses","pools"])
            assert.deepEqual(f[field],npc[field],doc.name+" "+field)
        const actions=c=>c.actions.filter(a=>a.id!=="fallback-basic-attack").map(a=>[a.name,a.executable,a.disabled,a.attackBonus,a.damageFormula,a.damageType,a.range,a.uses,a.actionSlot,a.attacks.length,a.saveDC,a.saveAbility,
            a.requiresSpellSlot,a.consumesSpellSlot,a.consumesResource,a.atWill,a.costs,a.tags,a.hitSave,a.damageParts])
        assert.deepEqual(actions(f),actions(npc),doc.name+" actions")
    }
})

test("catalogue preserves the ability of each strike and does not collapse extended reach",()=>{
    const air=spawn("air-elemental")
    const both=air.actions.find(a=>a.tags.includes("multiattack"))
    assert.deepEqual(both.attacks.map(x=>[x.attackBonus,x.damageFormula.replaceAll(" ","")]),[[8,"2d8+5"],[8,"2d8+5"]])
    const arm=spawn("giant-octopus").actions.find(a=>a.name==="Tentacles")
    assert.deepEqual([arm.range,arm.reach],[15,15])
    assert.equal(spawn("cat").actions.find(a=>a.name==="Claws").attackBonus,0)
})

test("the creature index and NPC import agree directly with all Foundry prototype footprints, including Tiny",{skip:!existsSync(packDirectory)},async()=>{
    const {monsters}=await readPacks(["monsters"])
    for (const doc of monsters) {
        const {width,height}=doc.prototypeToken
        assert.deepEqual(project(doc).size,{width,height},doc.name)
        if (!eligibleSource(doc)) continue
        const p=profileFor(doc._id)
        assert.deepEqual([p.width,p.height],[width,height],doc.name)
    }
    const spider=structuredClone(monsters.find(m=>m.system.identifier==="spider"))
    spider.prototypeToken.width=1.5
    assert.deepEqual(project(spider).size,{width:1.5,height:.5})
    delete spider.prototypeToken
    assert.deepEqual(project(spider).size,{width:.5,height:.5})
})
