// Offline acceptance trials. Only test adapters and disposable copies of
// compendiums are used. No Foundry socket, save or world document.
import assert from "node:assert/strict"
import {pathToFileURL} from "node:url"
import {dndsuRaces} from "../scripts/origins/dndsu.mjs"
import {rebreyaRaces} from "../scripts/origins/rebreya.mjs"

const levels=Array.from({length:20},(_,i)=>i+1)
const classes=["barbarian","bard","cleric","druid","fighter","monk","paladin","ranger","rogue","sorcerer","warlock","wizard"]
export function* classTrials(selected=levels){
    for(const level of selected){
        assert.ok(levels.includes(level),"Нужен уровень от 1 до 20")
        for(const race of [...dndsuRaces,...rebreyaRaces])for(const classId of classes){
            if(race.classes && !race.classes.includes(classId))continue
            yield {level,classId,choices:{originSource:race.book?"dndsu":"rebreya",race:race.id,
                ...race.mythic && {mythic:"yes"}}}
        }
    }
}

// The adapter can model both costs even when a malformed Activity would
// have allowed free casts in dnd5e. Check sheet and combat independently.
function verifyCasting(sheet,hero,classId){
    for(const item of sheet.items){
        if(item.type!=="spell")continue
        const g=item.flags?.["rebreya-gen"]?.origin,s=item.system
        if(!g?.slots || !(s.level>0) || !(Number(s.uses?.max)>0))continue
        const id=g.grant
        assert.equal(s.method,classId==="warlock"?"pact":"spell","Метод заклинания · "+id)
        const acts=Object.values(s.activities)
        const base=acts.filter(a=>a.consumption?.spellSlot)
        assert.ok(base.length,"Нет активности за ячейку · "+id)
        for(const activity of base){
            assert.ok(acts.some(a=>a.type==="forward" && a.activity.id===activity._id &&
                !a.consumption.spellSlot && a.consumption.targets.some(t=>t.type==="itemUses" && !t.target && Number(t.value)===1)),
                "Нет отдельного применения за заряд · "+id)
        }
        const actions=hero.actions.filter(a=>a.sourceId===item._id && a.executable && !a.disabled)
        const price="uses:"+item._id
        if(!actions.length)continue
        assert.ok(actions.some(a=>a.requiresSpellSlot),"Нет варианта с ячейкой · "+id)
        assert.ok(actions.some(a=>!a.requiresSpellSlot),"Нет варианта без ячейки · "+id)
        for(const a of actions)assert.equal(a.costs.some(c=>c.key===price && c.cost===1),
            !a.requiresSpellSlot,"Неверный расход · "+id)
    }
}

export async function trialEnvironment(){
    const {TestActor}=await import("../tests/heroes/test-actor.mjs")
    const {heroPackMap,readPacks}=await import("../tests/heroes/srd-fixture.mjs")
    const {buildHero,heroChoices,loadHeroCatalog}=await import("../scripts/heroes/hero-factory.mjs")
    const {FoundryActorAdapter:Adapter}=await import("../scripts/foundry-actor-adapter.mjs")
    const {EncounterSimulator}=await import("../scripts/combat-simulator.mjs")
    const {validResult,expectedParticipants}=await import("../scripts/combat/run-result.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    globalThis.CONFIG={Actor:{documentClass:TestActor}}
    globalThis.game={user:{isGM:true},system:{id:"dnd5e"},packs:heroPackMap(await readPacks())}
    const catalog=await loadHeroCatalog()
    // Release the source copies once the catalogue owns the rules. During a
    // build only on-demand spells and the weapon stock can need their packs.
    for(const id of game.packs.keys())if(!["dnd5e.spells","dnd5e.items"].includes(id))game.packs.delete(id)
    assert.deepEqual(catalog.classes.map(c=>c.id).sort(),[...classes].sort())
    const foe=Adapter.fromManualRow({id:"guard",name:"Страж",maxHP:65,ac:15,
        attackBonus:7,damageFormula:"2d6+4",damageType:"slashing"},"enemy")
    foe.position={x:3,y:0}
    function simulate(data){
        const sim=new EncounterSimulator(data)
        const r=sim.runOnce(0)
        assert.ok(r.rounds>0 && validResult(r,data.options.maxRounds,expectedParticipants(sim)),
            "Недопустимый результат боя")
        return r
    }
    const options=opts=>heroChoices(catalog,opts)
    async function trial(opts,rounds=0){
        const {classId,level,choices}=opts
        const controls=options(opts)
        const byId=new Map(controls.map(c=>[c.id,c.value]))
        assert.equal(byId.size,controls.length,"Повторный ключ выбора")
        for(const [k,v] of Object.entries(choices))
            assert.equal(byId.get(k),v,"Недоступный выбор "+k+"="+v)
        const sheet=await buildHero(catalog,opts)
        const hero=Adapter.fromActor(sheet,{team:"party",trial:true})
        verifyCasting(sheet,hero,classId)
        assert.equal(hero.srd.origins.id,choices.race)
        assert.equal(hero.srd.origins.source,choices.originSource)
        assert.equal(hero.level,level)
        assert.ok(!hero.warnings.some(w=>String(w).includes("больше нет выбранного источника")),
            "Собранный персонаж потерял источник заклинания")
        assert.equal(hero.srd.classes[classId],level)
        assert.ok(hero.maxHP>0 && hero.AC>0 && hero.actions.some(a=>a.executable && !a.disabled))
        assert.equal(new Set(sheet.items.map(i=>i._id)).size,sheet.items.length,"Повторный Item")
        hero.position={x:0,y:0}
        const data={version:2,combatants:[hero,foe],options:{seed:classId+"-"+level+"-"+choices.race,
            useDeathSaves:true,maxRounds:rounds||4}}
        const initial=JSON.stringify(data)
        const loaded=readPreset(initial,true)
        assert.deepEqual(loaded.combatants[0].srd.origins,JSON.parse(initial).combatants[0].srd.origins)
        if(rounds){
            const r=simulate(data)
            assert.deepEqual(simulate(loaded),r,"Повтор пресета отличается")
            assert.equal(JSON.stringify(data),initial,"Бой изменил исходный состав")
        }
        return {sheet,hero,controls}
    }
    return {trial,options,catalog}
}

export async function runClassTrials(selected=levels,rounds=0,onProgress=()=>{}){
    const {trial}=await trialEnvironment()
    const report={tested:0,passed:0,errors:[],rounds}
    for(const level of selected){
        for(const opts of classTrials([level])){
            try{
                await trial(opts,rounds)
                report.passed++
            }catch(error){
                if(report.errors.length<20)report.errors.push({opts,error:error.stack.slice(0,500)})
            }
            report.tested++
        }
        onProgress(level,report)
    }
    return report
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const [requested,rounds="0"]=process.argv.slice(2)
    const report=await runClassTrials(requested?requested.split(",").map(Number):levels,Number(rounds),
        (level,{passed,tested})=>console.log("Уровень",level,passed,"/",tested))
    console.log(JSON.stringify(report))
    if(report.passed!==report.tested)process.exitCode=1
}
