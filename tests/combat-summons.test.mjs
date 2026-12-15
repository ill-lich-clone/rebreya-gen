import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "./heroes/srd-fixture.mjs"
import {exerciseSummons} from "../tools/combat-summon-checks.mjs"
import {indexSummons,installedSummons,summonAudit} from "../tools/combat-summon-audit.mjs"
import {progress,blockers} from "../tools/combat-readiness.mjs"

test("every installed copy plays a turn, accounts for its costs and disappears without writing to its source",
    {skip:!existsSync(packDirectory)},async()=>{
    const {monsters}=await readPacks(["monsters"])
    const report={summonBaseline:installedSummons,summonChecks:exerciseSummons(monsters)}
    const rows=report.summonChecks
    assert.equal(rows.length,117)
    assert.deepEqual(indexSummons(rows),installedSummons)
    assert.deepEqual(rows.filter(r=>r.issues.length).map(r=>[r.key,r.issues]).slice(0,5),[])
    const couatl=r=>r.summonChecks.find(t=>t.key==="couatl")
    assert.deepEqual(couatl(report).effects,["bless"])
    assert.deepEqual(couatl(report).paid,[{id:"8dzaICjGy6mTUaUr",source:"8dzaICjGy6mTUaUr",cost:1,slot:0}])
    const {stats,issues}=summonAudit(report)
    assert.deepEqual(issues,[])
    assert.deepEqual(stats.summonCopies,{count:117,total:117,percent:100})
    assert.deepEqual(stats.summonTurns,stats.summonCopies)
    for(const key of ["giant-frog","giant-toad"]) {
        const card=rows.find(row=>row.key===key).cards.find(c=>c.key==="swallow")
        assert.ok(card?.mapped,"a summoned copy must have a usable swallow action: "+key)
    }
    assert.ok(rows.find(row=>row.key==="unicorn").cards.some(c=>c.key==="teleport" && c.mapped))
    assert.deepEqual(stats.summonCards,{count:192,total:197,percent:97.5})
    assert.deepEqual(stats.summonSpells,{count:34,total:34,percent:100})
    assert.equal(stats.summonUtility.count,4)
    assert.equal(stats.summonDefence.count,3)
    assert.equal(stats.summonDamage.count,110)
    const nightmare=report.summonChecks.find(r=>r.key==="nightmare")
    assert.ok(nightmare.defended && !nightmare.ordered && nightmare.damage>0)
    assert.equal(stats.summonOutside,10)
    assert.deepEqual(progress({...report,sources:[],heroes:[],items:[]}).summonTurns,stats.summonCopies)
    for (const mutate of [
        r=>delete couatl(r).blessing,
        r=>couatl(r).blessing.casterId="caster",
        r=>couatl(r).blessing.targetId="enemy",
        r=>couatl(r).blessing.concentrationOwnerId="caster",
        r=>couatl(r).blessing.concentrationId="other",
        r=>couatl(r).blessing.attackBonusFormula="1d6",
        r=>couatl(r).blessing.saveBonusFormula="",
        r=>couatl(r).blessing.cleared=false,
        r=>couatl(r).paid[0].source=couatl(r).cards.find(c=>c.mapped && c.key!=="bless").id,
        r=>{couatl(r).paid[0].cost=0;couatl(r).resourcesUsed=0},
        r=>r.summonChecks.pop(),
        r=>{ r.summonChecks.pop();r.summonBaseline=indexSummons(r.summonChecks) },
        r=>r.summonChecks.flatMap(t=>t.paid).find(p=>p.cost>0).cost=0,
        r=>r.summonChecks.flatMap(t=>t.paid).find(p=>p.slot===0).slot=1,
        r=>r.summonChecks[0].resourcesUsed++,
        r=>r.summonChecks.find(t=>t.key==="sprite").ammunition.arrows.remaining++,
        r=>delete r.summonChecks.find(t=>t.key==="sprite").ammunition,
        r=>r.summonChecks[0].cards=null,
        r=>r.summonChecks[1]=r.summonChecks[0],
        r=>r.summonChecks.find(x=>x.cards.length).cards.pop(),
        r=>r.summonChecks.find(x=>x.cards.some(c=>c.mapped)).cards.find(c=>c.mapped).mapped=false,
        r=>r.summonChecks.find(x=>!x.canFight).damage=1,
        r=>r.summonChecks.find(x=>x.damage>0).damage=0,
        r=>r.summonChecks.find(x=>x.effects.length&&!x.damage).effects=[],
        r=>r.summonChecks.find(x=>x.canFight).paid=[],
        r=>r.summonChecks[0].ordered=false,
        r=>r.summonChecks.find(t=>t.key==="nightmare").ordered=true,
        r=>delete r.summonChecks.find(t=>t.key==="nightmare").defended,
        r=>r.summonChecks[0].sourceIntact=false,
        r=>r.summonChecks[0].dismissed=false,
        r=>r.summonChecks[0].matched=false,
        r=>r.summonChecks[0].costVerified=false,
        r=>delete r.summonBaseline
    ]) {
        const next=structuredClone(report)
        mutate(next)
        const rejected=summonAudit(next)
        assert.ok(rejected.issues.length,String(mutate))
        assert.ok(blockers({...next,tests:{},heroes:[],items:[],sources:[],drift:[],evidence:{}})
            .some(x=>x.includes("призыв")),String(mutate))
    }
})

test("a playable copy must agree with its independent placement metadata",{skip:!existsSync(packDirectory)},async()=>{
    const {profileMatches}=await import("../tools/combat-summon-checks.mjs")
    const {project}=await import("../tools/compile-summons.mjs")
    const {profileFor}=await import("../scripts/srd/summon-catalog.mjs")
    const {monsters}=await readPacks(["monsters"])
    for (const key of ["giant-elk","giant-shark"]) {
        const raw=project(monsters.find(m=>m.system.identifier===key))
        const p=profileFor(key)
        assert.ok(profileMatches(p,raw))
        for (const field of ["height","depth","width","hp","waterOnly"]) {
            const changed=field==="waterOnly"?!p[field]:p[field]+1
            assert.ok(!profileMatches({...p,[field]:changed},raw),field)
        }
    }
})
