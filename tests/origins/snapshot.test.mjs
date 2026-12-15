import test from "node:test"
import assert from "node:assert/strict"

import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {CombatantModel,CombatActionModel,EncounterSimulator,DiceRoller,SimulationState} from "../../scripts/combat-simulator.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {prepareOrigins} from "../../scripts/origins/snapshot.mjs"
import {originRule} from "../../scripts/origins/rules.mjs"
import {TestActor} from "../heroes/test-actor.mjs"
import {readPacks,heroPackMap,packDirectory} from "../heroes/srd-fixture.mjs"
import {loadHeroCatalog,buildHero} from "../../scripts/heroes/hero-factory.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
import {before,after} from "node:test"
import {existsSync} from "node:fs"
const run=existsSync(packDirectory)?test:test.skip
const race=rebreyaRaces.find(r=>r.mainId==="гоблины")
let catalog
before(async()=>{
    if(!existsSync(packDirectory))return
    globalThis.CONFIG={Actor:{documentClass:TestActor}}
    globalThis.game={user:{isGM:true},system:{id:"dnd5e"},packs:heroPackMap(await readPacks())}
    catalog=await loadHeroCatalog()
})
after(()=>{delete globalThis.game;delete globalThis.CONFIG})
const raw=(key,extra={},classId="fighter",level=5)=>buildHero(catalog,{classId,level,choices:{
    originSource:key.startsWith("dndsu-")?"dndsu":"rebreya",race:key,...extra}})
const importHero=doc=>Adapter.fromActor(doc,{team:"party",trial:true})
function duel(fighter,size=2,options={}){
    const actor=fighter.cloneForRun()
    const target=new CombatantModel({id:"target",team:"enemy",maxHP:120,AC:10,srd:{sizeRank:size,features:{},poolKeys:{}}})
    const combatants=[actor,target],sim=new EncounterSimulator({combatants,options})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.55})
    state.round=1
    state.srdTurn=1
    const roller=new DiceRoller(()=>.55),roundStats=sim.createRoundStats(state)
    const hit=(extra={},amount=10)=>{
        const before=target.currentHP
        sim.applyDamage(state,actor,target,{name:"Проверка",type:"attack",tags:["weaponAttack","mwak"],
            damageType:"slashing",...extra},amount,roundStats,{roller})
        return before-target.currentHP
    }
    return {actor,target,state,roller,sim,roundStats,hit}
}
function fromMain(items,more={}){
    return {id:"sample",name:"Местный",type:"character",items,
        system:{details:{level:5},traits:{size:"sm",dr:{value:["fire"]}},
            attributes:{hp:{value:54,max:54},ac:{value:17},init:{total:6},prof:3,movement:{walk:30}}},
        ...more}
}
const main=(kind,data,uses={})=>({name:"Переименован",id:"main"+kind,type:kind==="race"?"race":"feat",
    flags:{"rebreya-main":{managed:true,sourceType:kind,...data}},system:{uses}})
const fury=race.features.find(p=>p.effects?.some(e=>e.key==="fury-small"))
const goblin=()=>main("race",{raceId:race.mainId})
const rush=(uses={max:"@prof",spent:2})=>main("raceFeature",{raceId:race.mainId,featureId:fury.mainId},uses)

run("the three goblins really deal level, PB and twice PB, with different local pools",async()=>{
    const damage=[],left=[]
    for(const id of ["dndsu-166","dndsu-294",race.id]){
        const doc=await raw(id)
        const item=doc.items.find(i=>i.name==="Ярость мелкого")
        const before=structuredClone(item.system.uses)
        const source=importHero(doc)
        const rule=originRule(source,"fury-small")
        assert.ok(rule && source.srd.origins.id===id)
        const c=duel(source)
        damage.push(c.hit()-10)
        left.push(c.actor.pools[rule.resource])
        assert.equal(c.hit(),10)
        c.state.srdTurn++
        assert.equal(c.hit({},0),0)
        assert.equal(c.hit({type:"save",tags:["spell"]}),10+(id==="dndsu-166"?0:damage.at(-1)))
        const peer=duel(source,1)
        assert.equal(peer.hit(),10)
        assert.equal(peer.hit({environmental:true}),10)
        assert.deepEqual(item.system.uses,before)
        assert.equal(source.pools[rule.resource],id==="dndsu-166"?1:3)
        assert.equal(peer.actor.pools[rule.resource],source.pools[rule.resource])
        assert.ok(source.srd.monster?.nimbleEscape)
    }
    assert.deepEqual(damage,[5,3,6])
    assert.deepEqual(left,[0,2,2])
})
run("switching subrace, deleting a grant, or importing without a validated parent gives no rider",async()=>{
    const reduced=importHero(await raw("dndsu-166",{"dndsu-166-variant":"dankwood"}))
    assert.ok(!originRule(reduced,"fury-small"))
    const doc=await raw("dndsu-294")
    const feature=doc.items.find(i=>i.name==="Ярость мелкого")
    feature.flags["rebreya-gen"].origin.parent="stale"
    assert.ok(!originRule(importHero(doc),"fury-small"))
    doc.items=doc.items.filter(i=>i!==feature)
    assert.ok(!originRule(importHero(doc),"fury-small"))
})
test("known Main identity is required, uses persist and existing AC, initiative and HP are not applied twice",()=>{
    const alert=main("feat",{featId:featByHeading.get(671).id})
    const doc=fromMain([goblin(),rush(),alert])
    const before=structuredClone(doc)
    const hero=importHero(doc),key=originRule(hero,"fury-small").resource
    assert.ok(originRule(hero,"alert"))
    assert.deepEqual([hero.AC,hero.maxHP,hero.initiativeBonus,hero.pools[key]],[17,54,6,1])
    assert.deepEqual(hero.resistances,["fire"])
    prepareOrigins(doc,hero)
    assert.deepEqual([hero.AC,hero.maxHP,hero.initiativeBonus,hero.pools[key]],[17,54,6,1])
    const fight=duel(hero)
    assert.equal(fight.hit(),16)
    fight.state.srdTurn++
    assert.equal(fight.hit(),10)
    assert.equal(importHero(doc).pools[key],1)
    assert.deepEqual(doc,before)
    const ch=main("race",{raceId:"люди"})
    for(const rejected of [[goblin(),{type:"feat",name:"Ярость мелкого",system:{identifier:fury.id}}],
        [ch,rush()],[goblin(),main("raceFeature",{raceId:"орки",featureId:fury.mainId})],
        [goblin(),{type:"feat",_stats:{compendiumSource:"Compendium.world.random.Item."+fury.packId},system:{}}]]){
        assert.ok(!originRule(importHero(fromMain(rejected)),"fury-small"))
    }
})
test("known world UUID, level and capped, partially spent or exhausted resources survive import",()=>{
    const item={type:"feat",id:"embedded",name:"Вариант",_stats:{
        compendiumSource:"Compendium.world.rebreya-race-features.Item."+fury.packId},system:{uses:{value:0,spent:3,max:3}}}
    const fighter=importHero(fromMain([goblin(),item]))
    const r=originRule(fighter,"fury-small")
    assert.ok(r)
    assert.equal(fighter.pools[r.resource],0)
    assert.equal(duel(fighter).hit(),10)
})
test("preset accepts only recognized rule references and canonical effect parameters",()=>{
    const hero=importHero(fromMain([goblin(),rush()]))
    const encoded=JSON.stringify({version:2,combatants:[hero],options:{}})
    const restore=(edit)=>{
        const data=JSON.parse(encoded)
        edit?.(data.combatants[0].srd.origins)
        return new CombatantModel(readPreset(JSON.stringify(data),true).combatants[0])
    }
    assert.equal(duel(restore()).hit(),16)
    for(const change of [o=>o.id="forged",o=>o.rules["fury-small"][0].amount="100d100",
        o=>o.rules["fury-small"][0].resource="spell1",o=>o.rules["fury-small"]=null,
        o=>o.rules["fury-small"][0].owner="unrelated",o=>o.rules["fury-small"].push(o.rules["fury-small"][0]),o=>o.expertise="ath",
        o=>o.rules["custom"]=[],o=>o.rules["fury-small"][0].ref="untrusted"]){
        assert.throws(()=>restore(change),/Некорректные данные/)
    }
    const old=readPreset(JSON.stringify({combatants:[{team:"enemy",name:"старый"}]}),true)
    assert.equal(old.combatants[0].name,"старый")
})

run("name matching never turns Fury of the Small into rage, including on a barbarian",async()=>{
    for(const cls of ["fighter","barbarian"])for(const id of [race.id,"dndsu-166","dndsu-294"]){
        const hero=importHero(await raw(id,{},cls))
        assert.ok(!hero.actions.some(a=>a.name==="Ярость мелкого"))
        assert.equal(hero.actions.filter(a=>a.effect?.kind==="rage").length,Number(cls==="barbarian"),cls+" "+id)
    }
})
run("armor, initiative, movement, vision and attacks reach the imported SRD simulation with no duplicate source bonus",async()=>{
    const feat=n=>featByHeading.get(n).id
    const base=await raw(race.id,{"background-feat":feat(671),"style-1":feat(2753)})
    const h=importHero(base)
    assert.equal(h.initiativeBonus,h.abilityMods.dex+3)
    const prepared=await raw(race.id,{"background-feat":feat(671)})
    prepared.system.attributes.init.total=prepared.system.abilities.dex.mod+3
    assert.equal(importHero(prepared).initiativeBonus,h.initiativeBonus)
    const normal=importHero(await raw(race.id))
    const damage=f=>f.actions.find(a=>a.name.includes("Longsword")).averageDamage
    assert.equal(damage(h)-damage(normal),4)
    const archer=importHero(await raw(race.id,{"style-1":feat(2765)}))
    const bow=f=>f.actions.find(a=>a.name.includes("Longbow"))
    assert.equal(bow(archer).attackBonus-bow(normal).attackBonus,1)
    assert.equal(bow(archer).attacks[0].attackBonus-bow(normal).attackBonus,1)
    assert.equal(importHero(await raw("dndsu-184")).AC,19)
    assert.equal(importHero(await raw("dndsu-92",{},"wizard")).movement.fly,50)
    assert.equal(importHero(await raw("dndsu-92")).movement.fly,0)
    assert.equal(importHero(await raw(race.id,{"style-1":feat(2767)})).senses.blindsight,10)
    assert.equal(normal.srd.origins.armor,"heavy")
})
run("High elf slot and source expansions are real spending pools, owned by neither a fighter nor a pact caster",async()=>{
    const key=rebreyaRaces.find(r=>r.mainId==="высшие-эльфы").id
    for(const [level,circle,expected] of [[1,1,3],[3,1,5],[5,2,4],[20,8,2]]){
        const actor=await raw(key,{},"wizard",level)
        const pool=actor.system.spells["spell"+circle]
        assert.equal(pool.override,expected)
        const h=importHero(actor)
        assert.deepEqual([h.spellSlots[circle].max,h.spellSlots[circle].value],[expected,expected])
        actor.system.spells["spell"+circle].value--
        assert.equal(importHero(actor).spellSlots[circle].value,expected-1)
    }
    const expanded=await raw(key,{"improvement-4":featByHeading.get(1802).id,
        "improvement-8":featByHeading.get(1802).id},"wizard",8)
    assert.equal(expanded.system.spells.spell1.value,5)
    assert.equal(expanded.system.spells.spell2.value,4)
    assert.equal(expanded.system.spells.spell3.value,4)
    for(const cls of ["fighter","warlock"]){
        const actor=await raw(key,{},cls,5)
        assert.ok(!actor.system.spells.spell1.value)
    }
})
run("limited hexblood spell always spends exactly one innate cast or a slot, no free unlimited mark",async()=>{
    const hero=importHero(await raw("dndsu-192",{},"wizard"))
    const options=hero.actions.filter(a=>a.effect?.kind==="hex")
    assert.equal(options.length,2)
    const limited=options.find(a=>!a.requiresSpellSlot)
    const slot=options.find(a=>a.requiresSpellSlot)
    assert.equal(limited.actionSlot,"bonus")
    assert.equal(limited.costs[0].remaining,1)
    assert.ok(slot.consumesSpellSlot && !slot.costs.length)
    const sim=new EncounterSimulator({combatants:[hero]})
    sim.consumeAction(hero,limited)
    assert.equal(hero.pools[limited.costs[0].key],0)
    assert.equal(hero.spellSlots[1].value,4)
    assert.equal(sim.isActionAvailable(limited,sim.options,hero),false)
})
run("replaying a preset and a second seeded run preserves the party resources and result",async()=>{
    const hero=importHero(await raw(race.id,{},"fighter"))
    hero.position={x:0,y:0}
    const foe=Adapter.fromManualRow({name:"Соперник",id:"foe",attackBonus:6,maxHP:54,damageFormula:"1d10+4",ac:14},"enemy")
    foe.position={x:1,y:0}
    const payload={version:2,combatants:[hero,foe],options:{seed:"origins",maxRounds:6}}
    const snapshot=JSON.stringify(payload)
    const sim=new EncounterSimulator(payload)
    const run=sim=>{
        const r=sim.runOnce(0)
        return [r.winner,r.rounds,r.party.map(x=>x.hp),r.enemies.map(x=>x.hp)]
    }
    const expected=run(sim)
    assert.deepEqual(run(sim),expected)
    assert.deepEqual(run(new EncounterSimulator(readPreset(snapshot,true))),expected)
    assert.equal(JSON.stringify(payload),snapshot)
})

test("a hybrid missing a canonical parent retains its exact Main traits and has no inferred siblings",()=>{
    const f=importHero(fromMain([rush()]))
    assert.ok(originRule(f,"fury-small"))
    assert.equal(Object.keys(f.srd.origins.rules).length,1)
    assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
})
test("a preset cannot give a goblin a forged extended reach",()=>{
    const hero=importHero(fromMain([goblin(),rush()]))
    hero.actions=[strikeForPreset()]
    function strikeForPreset(){
        return new CombatActionModel({name:"удар",id:"m",type:"attack",tags:["melee"],reach:10,srd:{turnReach:5}})
    }
    const save=()=>readPreset(JSON.stringify({combatants:[hero]}),true)
    assert.throws(save,/Некорректные данные/)
    delete hero.actions[0].srd.turnReach
    assert.ok(save())
})

run("преген считывает остаток Костей Хитов класса и изолирует расход между прогонами",async()=>{
    const a=await raw("dndsu-291")
    const cls=a.items.find(i=>i.type==="class")
    cls.system.hd={denomination:"d10",spent:2}
    const hero=Adapter.fromActor(a,{team:"party",trial:true})
    assert.equal(hero.pools["hd:d10"],3)
    const copy=hero.cloneForRun()
    copy.pools["hd:d10"]--
    assert.equal(hero.pools["hd:d10"],3)
})

import {srdTargets,srdActionScore} from "../../scripts/srd/effects.mjs"
import {srdCanTarget,effect} from "../../scripts/srd/core.mjs"
const innate=async(id,variant,name,level=5)=>{
    const c=duel(importHero(await raw(id,{[id+"-variant"]:variant},"fighter",level)))
    c.actor.position={x:1,y:1}
    c.target.position={x:2,y:1}
    c.actor.actionSlotsRemaining=1
    c.state.turn={actor:c.actor}
    c.action=c.actor.actions.find(a=>a.srd?.grant===name)
    assert.ok(c.action,name)
    return c
}
run("Реальный преген дженази земли получает Защиту от оружия и расходуемое бонусное действие, оба сохраняются в повторе",async()=>{
    const c=await innate("dndsu-291","earth","blade-ward")
    const [base,quick]=c.actor.actions.filter(a=>a.srd?.key==="blade-ward").sort((a,b)=>a.actionSlot.localeCompare(b.actionSlot))
    assert.deepEqual([base?.actionSlot,quick?.actionSlot],["action","bonus"])
    assert.equal(c.actor.pools[quick.costs[0].key],3)
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,quick,c.roller,c.roundStats))
    assert.equal(c.actor.pools[quick.costs[0].key],2)
})
run("Врождённая магия дуэргара с PHB/SCAG не даёт увеличить противника или обойти запрет прямого солнечного света",async()=>{
    const c=await innate("dndsu-78","duergar","enlarge-reduce")
    assert.equal(c.action.srd.sizeMode,"self-enlarge")
    assert.equal(srdCanTarget(c.actor,c.target,c.action),false)
    assert.deepEqual(srdTargets(c).map(t=>t.id),[c.actor.id])
    c.state.world={sunlight:()=>true}
    assert.deepEqual(srdTargets(c),[])
})
run("Дружба с животными юань-ти ограничена змеями по ID бестиария, имя не влияет",async()=>{
    const c=await innate("dndsu-189","","animal-friendship")
    c.target.srd.kind="beast"
    c.target.name="Змея"
    c.target.srd.identifier="wolf"
    assert.ok(!srdCanTarget(c.actor,c.target,c.action))
    c.target.name="Другое"
    c.target.srd.identifier="poisonous-snake"
    assert.ok(srdCanTarget(c.actor,c.target,c.action))
})
run("Метка создания даёт Магическое оружие на час без снятия текущей концентрации",async()=>{
    const c=await innate("dndsu-81","making","magic-weapon",1)
    c.actor.concentration={id:"another",actionName:"Важная магия"}
    assert.ok(srdActionScore(c)>0)
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
    assert.equal(c.actor.concentration.id,"another")
    assert.equal(effect(c.actor,"magic-weapon").remaining,600)
})

run("Скорость дварфа сохраняется в тяжёлом доспехе через штатный флаг системы",async()=>{
    const d=await raw("dndsu-78",{},"wizard")
    assert.equal(d.flags.dnd5e.ignoreArmorSpeedReduction,true)
    assert.ok(!(await raw("dndsu-215",{},"wizard")).flags.dnd5e.ignoreArmorSpeedReduction)
})
run("Гифф владеет обоими видами из системы и игнорирует перезарядку и дальнюю дистанцию только для соответствующих атак",async()=>{
    const rawGiff=await raw("dndsu-215",{},"wizard")
    const weapons=rawGiff.system.traits.weaponProf.value
    assert.ok(Array.from(weapons).includes("musket") && Array.from(weapons).includes("pistol"))
    async function sample(raceId,baseItem){
        const d=await raw(raceId)
        const b=d.items.find(i=>i.type==="weapon" && i.name.includes("Longbow"))
        b.system.type.baseItem=baseItem
        b.system.properties.push("lod")
        b.system.range={value:30,long:90,units:"ft"}
        const f=importHero(d)
        const a=f.actions.find(a=>a.name.includes("Longbow"))
        const c=duel(f)
        c.actor.position={x:0,y:0}
        c.target.position={x:12,y:0}
        const mode={}
        const {srdEvent}=await import("../../scripts/srd/events.mjs")
        srdEvent({...c,action:a},"attackMode",{mode,target:c.target,action:a})
        return [a.attacks.length,a.tags.includes("loading"),!!mode.disadvantage]
    }
    assert.deepEqual(await sample("dndsu-215","musket"),[2,false,false])
    assert.deepEqual(await sample("dndsu-215","heavycrossbow"),[1,true,true])
    assert.deepEqual(await sample("dndsu-214","musket"),[1,true,true])
})

run("Цепочка барда сохраняет один запас 3к6 и короткий отдых после импорта из листа и пресета",async()=>{
    const feat=n=>featByHeading.get(n).id
    const d=await raw(race.id,{"improvement-4":feat(1984),"improvement-8":feat(1989),
        "improvement-12":feat(1995)},"sorcerer",12)
    const i=d.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===feat(1984))
    assert.ok(i)
    assert.equal(i.system.uses.max,3)
    assert.equal(i.system.uses.recovery[0].period,"sr")
    i.system.uses.spent=1
    i.system.uses.value=2
    const f=importHero(d)
    const act=f.actions.filter(a=>a.srd?.key==="bardic-inspiration")
    assert.equal(act.length,1)
    assert.equal(f.pools[act[0].costs[0].key],2)
    assert.equal(act[0].actionSlot,"bonus")
    assert.ok(f.actions.some(a=>a.srd?.key==="countercharm"))
    assert.ok(!f.srd.classes.bard)
    const again=readPreset(JSON.stringify({combatants:[f],options:{}}),true).combatants[0]
    assert.equal(again.pools[act[0].costs[0].key],2)
})

run("Высшие ступени Ци, два новых спасброска и резерв Второго дыхания не размножают ресурсы",async()=>{
    const chain=(levels,rows)=>Object.fromEntries(levels.map((l,i)=>["improvement-"+l,featByHeading.get(rows[i]).id]))
    const a=await raw(race.id,chain([4,6,8,12,16],[2190,2194,2200,2207,2212]),"fighter",16)
    const f=importHero(a)
    const ki=f.srd.poolKeys["monks-focus"]
    assert.ok(ki)
    assert.equal(f.pools[ki],6)
    assert.equal(f.actions.filter(a=>a.srd?.key==="flurry-of-blows").length,1)
    assert.equal(f.actions.filter(a=>a.srd?.key==="patient-defense").length,1)
    assert.equal(Object.values(a.system.abilities).filter(x=>x.proficient).length,4)
    assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    const b=await raw(race.id,chain([4,8,12],[2021,2026,2031]),"rogue",12)
    const g=importHero(b)
    const rules=g.srd.origins.rules
    assert.equal(g.pools[rules["reb-second-wind"][0].resource],6)
    assert.ok(readPreset(JSON.stringify({combatants:[g]}),true))
})

run("Воин-орк получает МУ 2 на оружии из пака и сохраняет параметры в пресете",async()=>{
    const key=rebreyaRaces.find(r=>r.mainId==="орки").id
    const f=importHero(await raw(key,{"improvement-4":featByHeading.get(2453).id}))
    const saved=new CombatantModel(readPreset(JSON.stringify({combatants:[f]}),true).combatants[0])
    const {actor,sim,state,target,roller,roundStats}=duel(saved)
    const rule=originRule(actor,"orc-fury")
    assert.equal(rule?.dice,2)
    const attack=actor.actions.find(a=>a.tags.includes("martial") && a.tags.includes("mwak"))
    assert.ok(attack)
    sim.resolveAttackDamage(state,actor,target,attack,roller,roundStats)
    assert.equal(actor.pools[rule.resource],2)
    assert.equal(f.pools[rule.resource],3)
})

run("Два дара гениев следуют выбранной стихии. Смена не оставляет старую активацию или врождённое заклинание",async()=>{
    const r=rebreyaRaces.find(r=>r.mainId==="гении")
    const key=r.id+"-"+r.features[0].id+"-element"
    for(const element of ["water","fire","air","earth"]){
        const doc=await raw(r.id,{[key]:element,"improvement-4":featByHeading.get(2540).id,
            "improvement-8":featByHeading.get(2551).id},"fighter",8)
        const f=importHero(doc),burst=originRule(f,"element-burst")
        assert.equal(burst?.element,element)
        assert.equal(f.pools[burst.resource],element==="fire"?2:3)
        assert.equal(!!f.conditionImmunities.includes("poisoned"),element==="water")
        assert.equal(!!f.resistances.includes("poison"),element==="water")
        assert.equal(doc.items.some(i=>i.system.identifier==="identify"),element==="earth")
        const spell=f.actions.find(a=>a.srd?.key==="dust-devil")
        assert.equal(!!spell,element==="air")
        if(spell){assert.equal(spell.saveDC,15);assert.equal(spell.consumesSpellSlot,false)}
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    }
})
run("Наследие полувеликана следует всем шести ветвям племени без второго выбора",async()=>{
    const r=rebreyaRaces.find(r=>r.mainId==="полувеликаны")
    const key=r.id+"-"+r.features[2].id+"-tribe"
    for(const [i,id] of ["hill","stone","frost","fire","cloud","storm"].entries()){
        const o=r.features[2].choices[0].options[i]
        const doc=await raw(r.id,{mythic:"yes",[key]:o.id,"improvement-8":featByHeading.get(2670).id},"fighter",8)
        const f=importHero(doc),rule=originRule(f,"giant-legacy")
        assert.equal(rule?.tribe,id)
        if(id==="stone")assert.equal(f.senses.darkvision,60)
        if(id==="fire")assert.ok(f.resistances.includes("fire"))
        if(id!=="hill")assert.equal(f.pools[rule.resource],id==="cloud"?2:3)
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    }
})

run("Дар цветного дракона хранит независимо 1 инфузию и БМ реакций, включая потраченные применения",async()=>{
    const doc=await raw(race.id,{"improvement-4":featByHeading.get(779).id})
    const item=doc.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===featByHeading.get(779).id)
    assert.equal(Number(item.system.uses.max),3)
    const second=Object.values(item.system.activities).find(a=>a.name==="Цветная инфузия")
    assert.equal(second?.activation.type,"bonus")
    assert.equal(Number(second.uses.max),1)
    item.system.uses.spent=1
    item.system.uses.value=2
    second.uses.spent=1
    second.uses.value=0
    const f=importHero(doc)
    const first=originRule(f,"chromatic-reaction").resource,other=originRule(f,"chromatic-infusion").resource
    assert.notEqual(first,other)
    assert.equal(f.pools[first],2)
    assert.equal(f.pools[other],0)
    assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
})

run("Меньшее из зол заменяет аспекты с новым пределом и не суммирует нейтральные и усиленные варианты",async()=>{
    const r=rebreyaRaces.find(r=>r.mainId==="нефилимы")
    const key=r.id+"-"+r.features[0].id+"-"
    const chosen={mythic:"yes",[key+"Крылья"]:"demon",[key+"Сопротивление"]:"fire",[key+"Глаза"]:"demon"}
    const boost={"improvement-8":featByHeading.get(2702).id}
    const make=async data=>importHero(await raw(r.id,data,"fighter",8))
    const a=await make(chosen),b=await make({...chosen,...boost}),c=await make({mythic:"yes",...boost,[key+"Руки"]:"claws"})
    assert.equal(a.movement.fly,25)
    assert.equal(b.movement.fly,30)
    assert.equal(a.senses.darkvision,30)
    assert.equal(b.senses.darkvision,0)
    assert.equal(b.senses.blindsight,10)
    assert.ok(b.resistances.includes("fire") && b.resistances.includes("acid"))
    assert.ok(!a.resistances.includes("acid"))
    assert.equal(c.movement.climb,c.movement.walk)
    assert.equal(c.movement.swim,c.movement.walk)
    assert.match(c.actions.find(a=>a.srd?.originKey==="natural-attack").damageFormula,/^2d4/)
    assert.equal(c.srd.origins.rules["flat-skill"].length,1)
    assert.equal(originRule(c,"flat-skill").bonus,3)
    assert.ok(readPreset(JSON.stringify({combatants:[c]}),true))
})
run("Святая святость даёт ровно одно из восьми благословений, сохраняет характеристику и дополнительные заклинания",async()=>{
    const r=rebreyaRaces.find(r=>r.mainId==="кирисан")
    const feat=featByHeading.get(2459),slot="improvement-8"
    const gods=["storm","war","life","knowledge","nature","sun","death","trickery"]
    assert.deepEqual(feat.choices?.[0].options.map(o=>o.id),gods)
    for(const god of gods){
        const doc=await raw(r.id,{[slot]:feat.id,[slot+"-"+feat.id+"-god"]:god},"fighter",8)
        const f=importHero(doc)
        assert.equal(originRule(f,"holy-path")?.god,god)
        if(god==="storm")assert.ok(f.resistances.includes("lightning"))
        const spells=doc.items.filter(i=>i.type==="spell")
        const light=spells.find(i=>i.system.identifier==="sacred-flame")
        assert.ok(light)
        if(god==="sun")assert.equal(spells.find(i=>i.system.identifier==="word-of-radiance")?.system.ability,light.system.ability)
        if(god==="knowledge")assert.ok(spells.some(i=>i!==light && !i.system.level && i.system.ability===light.system.ability))
        if(god==="death")assert.ok(spells.some(i=>i.system.identifier==="gentle-repose" && i.system.uses.max))
        if(god==="trickery")assert.ok(spells.some(i=>i.system.level===1 && i.system.school==="ill"))
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    }
})

run("Экспертный боец даёт вторую атаку оружием, не складывается с классом и исчезает при снятии черты",async()=>{
    const choices={"improvement-4":featByHeading.get(2065).id,"improvement-8":featByHeading.get(1911).id}
    for(const [cl,level,total,without] of [["rogue",8,2,1],["bard",8,2,1],["fighter",11,3,3]]){
        const doc=await raw(race.id,choices,cl,level)
        const max=()=>Math.max(...importHero(doc).actions.filter(a=>a.type==="attack"&&a.actionSlot==="action").map(a=>a.attackCount))
        assert.ok(originRule(importHero(doc),"extra-attack"),cl)
        assert.equal(max(),total,cl)
        doc.items=doc.items.filter(i=>i.flags?.["rebreya-gen"]?.origin?.featId!==choices["improvement-8"])
        assert.equal(max(),without,cl)
    }
})
run("Мастер средних доспехов меняет только надетый средний доспех, импорт не удваивает КД и не меняет лист",async()=>{
    const skill={"improvement-4":featByHeading.get(920).id}
    const find=a=>a.items.find(i=>i.type==="equipment" && i.system?.equipped && i.system.type?.value!=="shield")
    const priest=await raw(race.id,skill,"cleric",8),gear=find(priest).system
    assert.equal(gear.type.value,"medium")
    assert.equal(gear.armor.dex,3)
    assert.ok(!gear.properties.includes("stealthDisadvantage"))
    assert.equal(importHero(priest).srd.noisyArmor,false)
    const heavy=await raw(race.id,skill,"fighter",8)
    assert.equal(find(heavy).system.armor.dex,0)
    assert.ok(importHero(heavy).srd.noisyArmor)
    const ranger=await raw(race.id,skill,"ranger",8)
    assert.equal(find(ranger).system.armor.dex,null)
    const item=find(ranger).system
    item.type.value="medium"
    item.properties=["stealthDisadvantage"]
    item.armor={value:14,dex:2}
    ranger.system.attributes.ac={calc:"default",value:16,clamped:{dex:2}}
    const before=JSON.stringify(ranger)
    const hero=importHero(ranger)
    assert.equal(hero.AC,17)
    assert.equal(hero.srd.noisyArmor,false)
    assert.equal(JSON.stringify(ranger),before)
    ranger.system.attributes.ac={calc:"default",value:17,clamped:{dex:3}}
    assert.equal(importHero(ranger).AC,17)
    ranger.system.attributes.ac={calc:"flat",flat:15,value:15}
    assert.equal(importHero(ranger).AC,15)
})

run("Четыре ступени егеря используют один запас меток. Мастерство и Расширенные знания попадают в лист и пресет",async()=>{
    const feat=n=>featByHeading.get(n).id
    const choices={"improvement-4":feat(2065),"improvement-8":feat(2070),"improvement-12":feat(2076),"improvement-16":feat(2081)}
    const doc=await raw(race.id,choices,"rogue",16)
    const source=i=>doc.items.find(t=>t.flags?.["rebreya-gen"]?.origin?.featId===feat(i))
    const hero=importHero(doc),r=originRule(hero,"hunter-mark")
    assert.equal(hero.pools[r.resource],4)
    assert.equal(Number(source(2065).system.uses.max),4)
    assert.equal(Number(source(2076).system.uses.max),hero.proficiencyBonus)
    assert.equal(Number(source(2081).system.uses.max),1)
    assert.equal(hero.movement.walk,35)
    assert.equal(hero.movement.swim,35)
    assert.equal(hero.movement.climb,35)
    const plain=await raw(race.id,{},"rogue",16)
    const known=doc=>Object.values(doc.system.skills).filter(s=>s.value===2).length
    assert.ok(known(doc)>known(plain))
    source(2065).system.uses.spent=3
    source(2065).system.uses.value=1
    const next=importHero(doc)
    assert.equal(next.pools[r.resource],1)
    assert.ok(readPreset(JSON.stringify({combatants:[next]}),true))
})

run("Ловец всегда использует Мудрость, Мастер ловец усиливает только данное чертой заклинание",async()=>{
    const choices={"improvement-4":featByHeading.get(825).id}
    const feat=await raw(race.id,choices,"fighter",8)
    const mark=d=>d.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.grant==="hunters-mark")
    assert.equal(mark(feat).system.ability,"wis")
    assert.ok(importHero(feat).actions.find(a=>a.srd?.grant==="hunters-mark").effect.concentration)
    const master=await raw(race.id,{...choices,"improvement-8":featByHeading.get(1511).id},"fighter",8)
    assert.ok(!mark(master).system.properties.includes("concentration"))
    const f=importHero(master)
    const modes=f.actions.filter(a=>a.srd?.grant==="hunters-mark")
    assert.equal(modes.length,2)
    for(const a of modes){
        assert.ok(!a.effect.concentration)
        assert.ok(!a.tags.includes("concentration"))
        assert.equal(a.effect.weaponDamageParts[0].formula,"1d8")
    }
    assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    const {battle}=await import("./battle.mjs")
    const {rule}=await import("./fixture.mjs")
    const {moveMarkChoice,moveMark}=await import("../../scripts/combat/hunters-mark.mjs")
    const {criticalRange}=await import("../../scripts/origins/precision.mjs")
    const c=battle(rule("hunter-master"))
    const {actor:a,target:t,state}=c
    a.actions.push(...modes)
    const pool=modes.find(m=>!m.consumesSpellSlot).costs[0].key
    a.pools[pool]=1
    assert.equal(c.sim.effectChoices(state,a,a.actions,[t],[a],"bonus","preAction").size,0)
    a.concentration={id:"another"}
    a.bonusSpent=true
    c.roll(0)
    c.attempt()
    assert.equal(a.pools[pool],1)
    c.roll(.5)
    c.attempt()
    assert.equal(t.currentHP,120-7-5)
    assert.equal(a.pools[pool],0)
    assert.equal(a.concentration.id,"another")
    assert.equal(a.actionSlotsRemaining,1)
    assert.equal(a.spellSlots[1].value,2)
    assert.equal(criticalRange(c,t,{}),1)
    c.roll(.9)
    const before=t.currentHP
    c.attempt()
    assert.equal(before-t.currentHP,6*2+3+8*3)
    const next=c.enemy("next")
    c.hit(300)
    assert.ok(!moveMarkChoice(c.sim,state,a))
    c.next()
    const transfer=moveMarkChoice(c.sim,state,a)
    assert.ok(transfer)
    assert.ok(moveMark(c.sim,state,a,transfer))
    assert.equal(a.concentration.id,"another")
    assert.equal(a.spellSlots[1].value,2)
    assert.equal(criticalRange(c,next,{}),1)
    c.roll(.5)
    c.attempt(next)
    assert.equal(next.currentHP,120-7-5)
    c.sim.endConcentration(state,a)
    assert.equal(criticalRange(c,next,{}),1)
    c.sim.endActiveEffects(a,e=>e.kind==="hunters-mark")
    assert.equal(criticalRange(c,next,{}),0)
    c.next()
    c.attempt(next)
    assert.equal(a.spellSlots[1].value,1)
    assert.equal(a.bonusSpent,false)
})

run("Улучшенное тело даёт ровно одну из пяти аугментаций. Замена не переносит дар с предыдущей сборки",async()=>{
    const id=rebreyaRaces.find(r=>r.mainId==="железорождённые").id
    const feat=featByHeading.get(2523),slot="improvement-8"
    const ways=["universal-shield","nanomachines","scanner","strong-frame","embedded-arm"]
    for(const mode of ways){
        const doc=await raw(id,{[slot]:feat.id,[slot+"-"+feat.id+"-augmentation"]:mode},"fighter",8)
        const a=importHero(doc)
        assert.deepEqual(ways.filter(k=>originRule(a,k)),[mode])
        assert.equal(a.srd.shieldBonus,mode==="universal-shield"?1:2)
        if(mode==="scanner")assert.ok(a.senses.darkvision>=60)
        if(mode==="strong-frame")assert.ok(doc.flags.dnd5e.ignoreArmorSpeedReduction)
        if(mode==="embedded-arm"){
            const weapon=a.actions.find(w=>w.srd?.embedded && w.type==="attack")
            const draw=a.actions.find(w=>w.srd?.originKey==="embedded-arm")
            assert.ok(weapon && draw)
            const d=duel(a),actor=d.actor
            const sim=d.sim,state=d.state
            actor.actionSlotsRemaining=1
            assert.equal(sim.isActionAvailable(weapon,state.options,actor),false)
            sim.resolveTurnAction(state,actor,actor.actions.find(w=>w.id===draw.id),d.roller,d.roundStats)
            assert.ok(actor.bonusSpent)
            assert.ok(sim.isActionAvailable(weapon,state.options,actor))
        }
        assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    }
})

run("Адепт заклинаний открывает один дополнительный выбор и влияет только на выбранную школу",async()=>{
    const id=featByHeading.get(1316).id
    for(const name of ["wizard","cleric","bard"]){
        const base=await raw(race.id,{"improvement-8":id},name,8)
        assert.equal(base.flags["rebreya-gen"].hero.choices["improvement-8"],id,name)
        const choices=Object.keys(base.flags["rebreya-gen"].hero.choices)
        const n=k=>choices.filter(x=>x.startsWith(k+"-")).length
        if(name==="wizard"){
            assert.equal(n("known"),21)
            const int=base.system.abilities.int.value
            assert.equal(n("prepared"),9+Math.floor((int-10)/2))
        }else if(name==="cleric")assert.equal(n("prepared"),9+Math.floor((base.system.abilities.wis.value-10)/2))
        else assert.equal(n("known"),12)
    }
    const get=async s=>importHero(await raw(race.id,{"improvement-8":id,["improvement-8-"+id+"-school"]:s},"wizard",12))
    const enc=await get("enc"),evo=await get("evo")
    const find=(f,k)=>f.actions.find(a=>a.srd?.key===k)
    assert.equal(find(enc,"hold-person").saveDC,find(evo,"hold-person").saveDC+1)
    assert.equal(find(evo,"fireball").saveDC,find(enc,"fireball").saveDC+1)
    assert.equal(find(evo,"fire-bolt").attackBonus,find(enc,"fire-bolt").attackBonus)
    assert.deepEqual(evo,importHero(await raw(race.id,{"improvement-8":id,["improvement-8-"+id+"-school"]:"evo"},"wizard",12)))
})
run("Ломающий ограничения получает альтернативную цену действия, обычные чары сохраняют стоимость",async()=>{
    const f=await raw(race.id,{"improvement-8":featByHeading.get(1436).id},"wizard",12)
    const hero=importHero(f)
    const modes=hero.actions.filter(a=>a.srd?.key==="misty-step")
    assert.deepEqual(modes.map(a=>a.actionSlot).sort(),["action","bonus"])
    assert.notEqual(modes[0].id,modes[1].id)
    assert.ok(modes.every(a=>a.consumesSpellSlot))
    const normal=importHero(await raw(race.id,{},"wizard",12))
    assert.deepEqual(normal.actions.filter(a=>a.srd?.key==="misty-step").map(a=>a.actionSlot),["bonus"])
    assert.ok(readPreset(JSON.stringify({combatants:[hero]}),true))
})

run("Высшее Чародейство даёт заговор и два различных заклинания, мантия добавляет вторую ступень с той же характеристикой",async()=>{
    const start=featByHeading.get(1078).id
    const prefix="background-feat-"+start
    for(const [color,ix,ids] of [["white",1322,["shield","detect-evil-and-good"]],["red",1328,["color-spray","longstrider"]],["black",1334,["dissonant-whispers","hex"]]]){
        const rawDoc=await raw(race.id,{"background-feat":start,[prefix+"-faction"]:color,[prefix+"-casting"]:"cha",
            [prefix+"-spell-1"]:ids[0],[prefix+"-spell-2"]:ids[1],"improvement-4":featByHeading.get(ix).id},"wizard",4)
        const grant=x=>x.flags?.["rebreya-gen"]?.origin
        const items=rawDoc.items.filter(i=>grant(i)?.role==="spell")
        assert.deepEqual(items.map(i=>i.system.level).sort(),[0,1,1,2])
        assert.deepEqual(items.filter(i=>i.system.level===1).map(i=>grant(i).grant),ids)
        assert.ok(items.every(i=>i.system.ability==="cha"))
        assert.ok(items.filter(i=>i.system.level>0).every(i=>i.system.uses.max===1 && i.system.uses.value===1 && grant(i).slots))
        const f=importHero(rawDoc),power=f.srd.origins.rules[color+"-moon"][0]
        assert.equal(power.attribute,"cha")
        assert.equal(!!power.resource,color==="red")
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
        if(color==="black")assert.equal(f.actions.filter(a=>a.srd?.key==="dissonant-whispers").length,2)
    }
})

run("Оба пути компетентности добавляют второй независимый выбор на уровне 10, Тайны магии дают ещё два всегда подготовленных заклинания",async()=>{
    const feat=n=>featByHeading.get(n).id
    for(const [first,second] of [[1984,1989],[2267,2271]])for(const level of [8,10]){
        const d=await raw(race.id,{"improvement-4":feat(first),"improvement-8":feat(second)},"sorcerer",level)
        const ids=Object.entries(d.flags["rebreya-gen"].hero.choices).filter(([k])=>k.startsWith("improvement-8-"+feat(second)) && k.includes("-expert-")).map(([,v])=>v)
        assert.equal(ids.length,level>=10?2:1,second+" / "+level)
        assert.equal(new Set(ids).size,ids.length)
        assert.ok(ids.every(id=>d.system.skills[id].value===2))
    }
    const d=await raw(race.id,{"improvement-4":feat(1984),"improvement-8":feat(1989),
        "improvement-12":feat(1995),"improvement-16":feat(2000)},"sorcerer",16)
    const ids=Object.entries(d.flags["rebreya-gen"].hero.choices).filter(([k])=>k.startsWith("secret-feat-")).map(([,v])=>v)
    assert.equal(new Set(ids).size,2)
    for(const id of ids){
        const rows=d.items.filter(i=>i._stats?.compendiumSource===id)
        assert.equal(rows.length,1)
        assert.equal(rows[0].system.prepared,2)
        assert.ok(rows[0].system.level<=8)
    }
})
run("Два разных варианта Метамагии занимают один запас. Дальнее и ускоренное заклинание доступны без класса чародея",async()=>{
    const key=featByHeading.get(2288).id
    const prefix="improvement-4-"+key
    for(const level of [4,8]){
        const d=await raw(race.id,{"improvement-4":key,"improvement-8":featByHeading.get(2293).id,
            [prefix+"-meta1"]:"quickened-spell",[prefix+"-meta2"]:"distant-spell"},"bard",level)
        const src=d.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===key)
        assert.equal(src.system.uses.max,level===4?2:4)
        assert.equal(src.system.uses.recovery[0].period,"lr")
        const f=importHero(d)
        assert.ok(!f.srd.classes.sorcerer)
        const pool=f.srd.origins.rules.metamagic.find(r=>r.resource).resource
        assert.equal(f.pools[pool],level===4?2:4)
        const q=f.actions.find(a=>a.srd?.metamagic==="quickened-spell" && a.srd?.key==="vicious-mockery")
        const normal=f.actions.find(a=>a.sourceId===q.sourceId && !a.srd?.metamagic)
        const far=f.actions.find(a=>a.sourceId===q.sourceId && a.srd?.metamagic==="distant-spell")
        assert.equal(q.actionSlot,"bonus")
        assert.equal(far.range,2*normal.range)
        assert.equal(f.actions.find(a=>a.srd?.metamagic==="distant-spell" && a.srd?.key==="light").range,30)
        assert.equal(q.costs.at(-1).key,pool)
        assert.equal(q.costs.at(-1).cost,2)
        const {actor,sim,state}=duel(f)
        sim.consumeAction(actor,actor.actions.find(a=>a.id===q.id))
        assert.equal(actor.pools[pool],level===4?0:2)
        assert.equal(sim.isActionAvailable(far,state.options,actor),level===8)
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    }
    const d=await raw(race.id,{"improvement-4":key,[prefix+"-meta1"]:"distant-spell",[prefix+"-meta2"]:"distant-spell"},"bard",4)
    const choices=d.flags["rebreya-gen"].hero.choices
    assert.notEqual(choices[prefix+"-meta1"],choices[prefix+"-meta2"])
})

run("Чародей с Адептом метамагии может оплатить одну технику двумя пулами, без дублей и подмены классового резерва",async()=>{
    const key=featByHeading.get(2288).id
    const f=importHero(await raw(race.id,{"improvement-4":key,"improvement-8":featByHeading.get(2293).id},"sorcerer",8))
    assert.equal(new Set(f.actions.map(a=>a.id)).size,f.actions.length)
    const {sim,state,actor}=duel(f)
    const own=actor.srd.poolKeys["font-of-magic"],extra=actor.srd.origins.rules.metamagic[0].resource
    assert.notEqual(own,extra)
    const q=actor.actions.find(a=>a.srd?.metamagic==="quickened-spell" && a.srd.key==="fire-bolt")
    assert.ok(q)
    actor.pools[own]=1
    actor.pools[extra]=1
    assert.ok(sim.isActionAvailable(q,state.options,actor))
    sim.consumeAction(actor,q)
    assert.deepEqual([actor.pools[own],actor.pools[extra]],[0,0])
    assert.equal(actor.resourcesUsed,2)
    assert.ok(!sim.isActionAvailable(q,state.options,actor))
    assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
})

run("Порядок предметов в сохранённом листе не меняет доступ к Метамагии",async()=>{
    const d=await raw(race.id,{"improvement-4":featByHeading.get(2288).id,
        "improvement-8":featByHeading.get(2293).id},"bard",8)
    d.items.reverse()
    const f=importHero(d)
    assert.ok(f.actions.find(a=>a.srd?.metamagic==="quickened-spell"))
})
run("Дополнительная настройка изменяет штатное поле D&D и суммируется с последней ступенью изобретателя",async()=>{
    const feat=n=>featByHeading.get(n).id
    const d=await raw(race.id,{"improvement-4":feat(2165),"improvement-8":feat(2170),"improvement-12":feat(2176),
        "improvement-16":feat(2179),"improvement-19":feat(1517)},"wizard",20)
    assert.equal(d.system.attributes.attunement.max,6)
    const f=importHero(d)
    const r=f.srd.origins.rules["flash-of-genius"][0]
    assert.equal(f.pools[r.resource],Math.max(1,f.abilityMods.int))
})

const oathStats={"score-order":"custom","score-15":"cha","score-14":"str"}
run("Семь клятв Ребреи дают выбранные догматы, магию только за ячейки и оба догмата пятого уровня",async()=>{
    const id=i=>featByHeading.get(i).id
    const opts=(name,terms)=>({...oathStats,"minor-3":id(2240),["minor-3-"+id(2240)+"-oathName"]:name,
        ["minor-3-"+id(2240)+"-oathName-"+name+"-terms"]:terms,"improvement-4":id(2246),"improvement-8":id(2254)})
    const spells=d=>d.items.filter(i=>i.flags?.["rebreya-gen"]?.origin?.role==="spell")
    for(const [name,one,two,three,four] of [
        ["devotion","protection-from-evil-and-good","sanctuary","lesser-restoration","see-invisibility"],
        ["vengeance","hunters-mark","bane","hold-person","misty-step"],
        ["heroism","heroism","guiding-bolt","enhance-ability","aid"],
        ["breaker","hellish-rebuke","inflict-wounds","darkness","misty-step"],
        ["nir","hunters-mark","disguise-self","pass-without-trace","darkness"],
        ["arcana","absorb-elements","detect-magic","enhance-ability","mirror-image"],
        ["law","command","comprehend-languages","zone-of-truth","detect-thoughts"]
    ]){
        const doc=await raw(race.id,opts(name,"both"),"bard",8)
        const grants=spells(doc)
        assert.deepEqual(grants.map(i=>i.system.identifier),[one,two,three,four],name)
        assert.ok(grants.every(i=>i.system.prepared===2 && i.system.ability==="cha" && !Number(i.system.uses?.max)))
        const f=importHero(doc)
        assert.equal(originRule(f,"oath").name,name)
        assert.ok(originRule(f,"oath-feature"))
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
        if(name==="arcana"){
            const a=f.actions.find(a=>a.reaction?.kind==="absorb-elements")
            assert.ok(a?.consumesSpellSlot)
        }
    }
    for(const [selection,expected] of [["first","heroism"],["second","guiding-bolt"]]){
        const d=await raw(race.id,opts("heroism",selection),"warlock",3)
        assert.deepEqual(spells(d).map(i=>i.system.identifier),[expected])
    }
    assert.equal(spells(await raw(race.id,opts("heroism","both"),"fighter",8)).length,0)
})
run("Жречество SRD Жизнь по числу черт, запрет бесплатной магии и два применения канала на выбор",async()=>{
    const k=i=>featByHeading.get(i).id
    const choices={"minor-3":k(2087),"improvement-4":k(2097),"minor-6":k(2093),"improvement-8":k(2106),"improvement-12":k(2102)}
    for(const [level,n,cantrips] of [[3,2,0],[6,6,1],[8,8,2],[12,10,3]]){
        const doc=await raw(race.id,choices,"druid",level)
        const items=doc.items.filter(i=>i.flags?.["rebreya-gen"]?.origin?.role==="spell")
        const spells=items.filter(i=>i.system.level)
        const free=items.filter(i=>!i.system.level)
        assert.equal(spells.length,n)
        assert.ok(spells.every(i=>i.system.prepared===2 && i.system.ability==="wis" && !Number(i.system.uses?.max)))
        assert.equal(new Set(free.map(i=>i.system.identifier)).size,cantrips)
        const f=importHero(doc)
        assert.equal(!!f.srd.features["disciple-of-life"],level>=4)
        assert.equal(!!f.srd.features["blessed-healer"],level>=12)
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
        if(level>=8){
            const modes=f.actions.filter(a=>a.srd?.originKey==="channel-divinity")
            assert.equal(modes.length,2)
            assert.equal(modes[0].costs[0].key,modes[1].costs[0].key)
            assert.equal(f.pools[modes[0].costs[0].key],1)
        }
    }
    const monk=await raw(race.id,choices,"monk",8)
    assert.ok(!monk.items.some(i=>i.system.level && i.flags?.["rebreya-gen"]?.origin?.role==="spell"))
})

run("Клятвы на листе. Закон раз за отдых, Аркана и Клятвопреступник не меняют запас друг друга",async()=>{
    const k=n=>featByHeading.get(n).id
    for(const name of ["law","breaker","arcana"]){
        const d=await raw(race.id,{...oathStats,"minor-3":k(2240),["minor-3-"+k(2240)+"-oathName"]:name,
            "improvement-4":k(2246),"minor-6":k(2225),"improvement-8":k(2254),"improvement-12":k(2230)},"bard",12)
        const hands=d.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===k(2230))
        assert.ok(hands)
        assert.equal(hands.system.uses.max,name==="breaker"?12:20)
        const f=importHero(d)
        const pool=originRule(f,"lay-on-hands").resource
        assert.equal(f.pools[pool],name==="breaker"?12:20)
        if(name==="law"){
            assert.equal(f.pools[originRule(f,"oath-channel").resource],1)
            assert.equal(f.actions.filter(a=>a.srd?.originKey==="oath-channel").length,5)
        }
        const action=f.actions.find(a=>a.srd?.originKey==="lay-on-hands")
        assert.equal(action?.type,name==="breaker"?"attack":"srd")
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    }
})

run("Взгляд и Мощь исчадия действуют на бойца без ячеек и уровней колдуна",async()=>{
    const k=featByHeading.get(2183).id
    const f=importHero(await raw(race.id,{...oathStats,"minor-3":k,["minor-3-"+k+"-invocation"]:"devils-sight",
        "minor-6":k,["minor-6-"+k+"-invocation"]:"fiendish-vigor"},"fighter",6))
    assert.equal(f.srd.classes.warlock,undefined)
    assert.ok(f.srd.features["devils-sight"])
    const c=duel(f)
    const power=c.actor.actions.find(a=>a.srd?.key==="fiendish-vigor")
    assert.ok(power && !power.consumesSpellSlot)
    c.sim.resolveTurnAction(c.state,c.actor,power,c.roller,c.roundStats)
    assert.equal(c.actor.tempHP,7)
    assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
})

run("Мастеру проклятий достаточно Сглаза, выбранного в Высшем Чародействе. Выбор характеристики проходит через пресет",async()=>{
    const initiation=featByHeading.get(1078).id
    const key="background-feat-"+initiation
    const id=featByHeading.get(891).id
    const a=await raw(race.id,{"background-feat":initiation,[key+"-faction"]:"black",
        [key+"-spell-1"]:"hex",[key+"-spell-2"]:"false-life","improvement-4":id,["improvement-4-"+id+"-hex"]:"cha"},"wizard",4)
    const fighter=importHero(a)
    assert.equal(fighter.srd.origins.rules["hex-master"]?.[0]?.stat,"cha")
    assert.ok(fighter.actions.some(a=>a.effect?.kind==="hex"))
    assert.ok(readPreset(JSON.stringify({combatants:[fighter]}),true))
})

run("Мастер телекинеза поднимает предел одной характеристики на 2, текущее значение сохраняется",async()=>{
    const k=ix=>featByHeading.get(ix).id
    const learn={"minor-3":k(564),"improvement-4":k(1234),["improvement-4-"+k(1234)+"-ability"]:"int"}
    const first=await raw(race.id,learn,"wizard",7)
    const advanced=await raw(race.id,{...learn,"improvement-8":k(1655),["improvement-8-"+k(1655)+"-ability"]:"int"},"wizard",8)
    assert.equal(advanced.system.abilities.int.value,first.system.abilities.int.value)
    assert.equal(advanced.system.abilities.int.max,22)
    const hand=advanced.items.find(i=>i.type==="spell" && i.system.identifier==="mage-hand" && i.flags?.["rebreya-gen"]?.origin)
    assert.ok(hand)
    assert.equal(hand.system.duration.units,"minute")
    assert.equal(Number(hand.system.duration.value),10)
    assert.ok(![...hand.system.properties].some(p=>p==="somatic" || p==="vocal"))
    const hero=importHero(advanced)
    assert.ok(hero.actions.some(a=>a.srd?.originKey==="telekinesis" && a.costs[0]?.remaining===1))
})

run("Предел Мастера телекинеза доступен следующим повышениям и строится заново при изменении выбора",async()=>{
    const k=ix=>featByHeading.get(ix).id
    const choices={"minor-3":k(564),"improvement-4":k(1234),["improvement-4-"+k(1234)+"-ability"]:"int",
        "improvement-8":k(1655),["improvement-8-"+k(1655)+"-ability"]:"int"}
    for(const at of [8,12,16,19]){
        const d=await raw(race.id,choices,"wizard",at)
        assert.equal(d.system.abilities.int.value,at===8?18:at===12?20:22)
        assert.equal(d.system.abilities.int.max,22)
    }
    const wis=await raw(race.id,{...choices,["improvement-8-"+k(1655)+"-ability"]:"wis"},"wizard",16)
    assert.equal(wis.system.abilities.int.value,20)
    assert.equal(wis.system.abilities.wis.max,22)
})

run("Самоцветные глаза. Все разновидности проходят генератор и импорт без накопления бонуса на листе",async()=>{
    const id=featByHeading.get(1110).id
    for(const mode of ["amethyst-arc-nat","emerald-dec-per","topaz","diamond","ruby","sapphire"]){
        const a=await raw(race.id,{gmFeats:"yes","improvement-4":id,["improvement-4-"+id+"-gem"]:mode},"fighter",5)
        const f=importHero(a)
        const [gem,...skills]=mode.split("-")
        assert.equal(originRule(f,"gem-eyes")?.gem,gem)
        if(skills.length){
            for(const skill of skills){
                assert.ok(a.system.skills[skill].value)
                assert.equal(a.system.skills[skill].roll.bonus,"1")
                const row=f.srd.skills[skill]
                assert.equal(row.total,f.abilityMods[row.ability]+f.proficiencyBonus*a.system.skills[skill].value+1)
            }
        }
        if(gem==="topaz")assert.equal(f.senses.darkvision,90)
        if(gem==="diamond")assert.ok(f.srd.origins.saveTraining.includes("str"))
        if(gem==="sapphire" || gem==="emerald"){
            const spell=a.items.find(i=>i.system.identifier===(gem==="sapphire"?"detect-thoughts":"identify"))
            assert.ok(spell)
            if(gem==="sapphire")assert.equal(Number(spell.system.uses.max),1)
        }
        assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
    }
})

run("Заточка идёт сверх штатного +1 оружия прегена только на выбранном клинке. Меняется исходный Item черновика",async()=>{
    const selection={"improvement-4":featByHeading.get(2501).id}
    const original=await raw(race.id,selection)
    const blade=a=>a.items.find(i=>i.system.type?.baseItem==="longsword")
    const id=blade(original)._id
    const prepared=await raw(race.id,{...selection,sharpened:id})
    const a=importHero(original),b=importHero(prepared)
    const w=f=>f.actions.find(i=>i.sourceId===id && i.actionSlot==="action")
    assert.equal(blade(original).system.magicalBonus,1)
    assert.equal(blade(prepared).system.magicalBonus,1)
    assert.equal(blade(original).system.damage.base.bonus,"")
    assert.equal(blade(prepared).system.damage.base.bonus,"1")
    assert.equal(w(b).attackBonus,w(a).attackBonus+1)
    const value=f=>new DiceRoller(()=>.5).roll(w(f).damageParts[0].formula)
    assert.equal(value(b),value(a)+1)
    const arrow=original.items.find(i=>i.system.type?.subtype==="arrow")
    const quiver=await raw(race.id,{...selection,sharpened:arrow._id})
    const q=importHero(quiver)
    assert.equal(w(q).attackBonus,w(a).attackBonus)
    const shot=q.actions.find(i=>i.srd?.ammunition?.some(r=>r.key==="quantity:"+arrow._id))
    assert.equal(shot.srd.ammunition[0].sharpened,20)
})

run("Особые боеприпасы только из выбранного имеющегося запаса. Преген и обычный импорт распознают тот же эффект",async()=>{
    const s={"background-feat":featByHeading.get(399).id,"improvement-4":featByHeading.get(1137).id}
    const blank=await raw(race.id,s)
    const arrow=a=>a.items.find(i=>i.system.type?.subtype==="arrow")
    const chosen=await raw(race.id,{...s,preparedQuiver:arrow(blank)._id,specialAmmo:"blind"})
    const f=importHero(chosen)
    assert.ok(originRule(f,"special-ammo"))
    assert.equal(arrow(blank).flags?.["rebreya-gen"]?.originAmmo,undefined)
    assert.equal(arrow(chosen).flags["rebreya-gen"].originAmmo,"blind")
    const bow=f.actions.find(a=>a.srd?.ammunition?.[0]?.payload==="blind")
    assert.ok(bow)
    assert.equal(f.pools[bow.srd.ammunition[0].key],arrow(blank).system.quantity)
    assert.ok(readPreset(JSON.stringify({combatants:[f]}),true))
})

const quickBook=async (classId,keep,learn)=>{
    const doc=await raw(race.id,{"improvement-4":featByHeading.get(117).id},classId,7)
    doc.items=doc.items.filter(x=>x.type!=="spell" || [keep,learn].includes(x.system.identifier) || x.system.prepared===2)
    return importHero(doc)
}
run("Быстрая память меняет одно подготовленное заклинание на заклинание из книги. Бонус тратится, ячейка остаётся",async()=>{
    const f=await quickBook("wizard","banishment","lightning-bolt")
    const c=duel(f),a=c.actor
    const swap=a.actions.find(x=>x.srd?.originKey==="quick-prepare")
    assert.ok(swap)
    assert.equal(swap.actionSlot,"bonus")
    assert.ok(!a.actions.some(x=>x.srd?.key==="lightning-bolt"))
    assert.ok(a.actions.some(x=>x.srd?.key==="banishment"))
    const slots=structuredClone(a.spellSlots)
    assert.ok(c.sim.resolveTurnAction(c.state,a,swap,c.roller,c.roundStats))
    assert.equal(a.bonusSpent,true)
    assert.equal(a.pools[swap.costs[0].key],0)
    assert.deepEqual(a.spellSlots,slots)
    assert.ok(!a.actions.some(x=>x.srd?.key==="banishment"))
    const spell=a.actions.find(x=>x.srd?.key==="lightning-bolt")
    assert.ok(spell?.consumesSpellSlot && c.sim.isActionAvailable(spell,c.state.options,a))
    assert.ok(c.sim.resolveTurnAction(c.state,a,spell,c.roller,c.roundStats))
    assert.equal(a.spellSlots[3].value,slots[3].value-1)
    assert.ok(c.target.currentHP<120)
    assert.ok(!f.actions.some(x=>x.srd?.key==="lightning-bolt"))
    const saved=JSON.parse(JSON.stringify({combatants:[f]}))
    assert.doesNotThrow(()=>readPreset(JSON.stringify(saved),true))
    saved.combatants[0].srd.book.reserve[0].type="attack"
    assert.throws(()=>readPreset(JSON.stringify(saved),true))
})
run("Быстрая память не подменяет заговоры, доменные заклинания или подготовку ниже требуемого круга",async()=>{
    for(const [cls,keeper,learn] of [["wizard","magic-missile","lightning-bolt"],["wizard","fire-bolt","sleep"],
        ["cleric","healing-word","mass-healing-word"]]){
        const f=await quickBook(cls,keeper,learn)
        const {actor,sim,state,roller,roundStats}=duel(f)
        const swap=actor.actions.find(x=>x.srd?.originKey==="quick-prepare")
        assert.ok(swap)
        assert.ok(!sim.resolveTurnAction(state,actor,swap,roller,roundStats))
        assert.equal(actor.pools[swap.costs[0].key],1)
        assert.ok(!actor.actions.some(x=>x.srd?.key===learn))
    }
})

test("Отдельная незаконченная черта Main выдаёт предупреждение и не открывает книгу заклинаний",()=>{
    const f=importHero(fromMain([main("feat",{featId:featByHeading.get(1972).id})]))
    assert.ok(f.warnings.some(x=>x.includes("незавершённая")))
    assert.equal(f.srd?.book,undefined)
})
run("ИИ вспоминает Молнию вместо недоступного Изгнания только при наличии свободной ячейки",async()=>{
    const f=await quickBook("wizard","banishment","lightning-bolt")
    const {actor,sim,state}=duel(f)
    actor.spellSlots[4].value=0
    const choose=()=>sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})?.srd?.originKey
    assert.equal(choose(),"quick-prepare")
    actor.spellSlots[3].value=0
    assert.notEqual(choose(),"quick-prepare")
})

run("Телепат получает Обнаружение мыслей без компонентов, с выбранной характеристикой и одним бесплатным применением",async()=>{
    const id=featByHeading.get(564).id
    const doc=await raw(race.id,{"minor-3":id,["minor-3-"+id+"-casting"]:"cha"})
    const spell=doc.items.find(i=>i.system.identifier==="detect-thoughts")
    assert.ok(spell)
    assert.equal(spell.system.ability,"cha")
    assert.equal(Number(spell.system.uses.max),1)
    assert.deepEqual([...spell.system.properties].filter(k=>["vocal","somatic","material"].includes(k)),[])
    assert.ok([...spell.system.properties].includes("concentration"))
})

run("Конструктор учитывает только оплаченные детали, БМ и уже развёрнутый запас, без списаний с исходного героя",async()=>{
    const f=i=>featByHeading.get(i).id
    const choices={"background-feat":f(163),"minor-3":f(371),["minor-3-"+f(371)+"-materials"]:"available",
        "improvement-4":f(802)}
    for(const [n,extra,expected] of [[0,{},0],[1,{},1],[6,{},3],[0,{"improvement-8":f(1953)},3],[0,{"improvement-8":f(1389)},3]]){
        const d=await raw(race.id,{...choices,...extra,["improvement-4-"+f(802)+"-stock"]:"count-"+n},"wizard",8)
        const t=d.items.find(x=>x.flags?.["rebreya-gen"]?.origin?.featId===f(802))
        assert.ok(t)
        assert.equal(Number(t.system.uses.max),expected)
        if(expected){
            t.system.uses.spent=1
            if(n===1)delete t.system.uses.value
            else t.system.uses.value=expected-1
        }
        const actor=importHero(d)
        const power=actor.srd.origins.rules.turrets[0]
        assert.ok(actor.srd.origins.rules.barricade)
        assert.equal(actor.pools[power.resource],Math.max(0,expected-1))
        assert.ok(actor.actions.some(x=>x.srd?.originVariant==="order"))
        assert.doesNotThrow(()=>readPreset(JSON.stringify({combatants:[actor]}),true))
    }
})

run("Разведчик вместо повышения характеристики занимает одно место дрона только после подготовки. Привязанный конструкт не атакует",async()=>{
    const f=i=>featByHeading.get(i).id
    for(const [mode,capacity] of [["ability",3],["learned",3],["scout",2]]){
        const d=await raw(race.id,{"background-feat":f(163),"minor-3":f(371),"improvement-4":f(802),
            "improvement-8":f(1389),["improvement-8-"+f(1389)+"-upgrade"]:mode},"wizard",8)
        const t=d.items.find(x=>x.flags?.["rebreya-gen"]?.origin?.featId===f(1389))
        assert.equal(Boolean(t.flags["rebreya-gen"].origin.ability),mode==="ability")
        t.uuid="Actor.engineer.Item.scout"
        const a=importHero(d)
        assert.equal(a.pools[originRule(a,"turrets").resource],capacity)
        assert.equal(a.srd.familiarOrigins.includes(t.uuid),mode==="scout")
        const construct=new CombatantModel({id:"scout",team:"party",srd:{kind:"construct",summonOrigin:t.uuid},
            actions:[{type:"attack",name:"Недоступная атака",damageFormula:"1d8",attackBonus:9,tags:["weaponAttack"]}]})
        const sim=new EncounterSimulator({combatants:[a,construct]})
        const state=new SimulationState({combatants:[a,construct],options:sim.options,rng:()=>.5})
        assert.equal(state.familiarCount,mode==="scout"?1:0)
        assert.equal(sim.isActionAvailable(construct.actions[0],sim.options,construct),mode!=="scout")
    }
})

run("Язык, интриги, два источника умений и маскировка переживают повторный импорт",async()=>{
    const title=featByHeading.get(71).id,crime=featByHeading.get(455).id
    const k="background-feat-"+title+"-",m="minor-3-"+crime+"-"
    const d=await raw(race.id,{gmFeats:"yes","background-feat":title,[k+"benefits"]:title+"-secular-education",
        [k+"benefit2"]:title+"-aristocratic-intrigue",[k+"benefit2-"+title+"-aristocratic-intrigue-intrigue"]:"inv",
        [k+"benefit3"]:title+"-historical-references","minor-3":crime,[m+"benefits"]:"law",[m+"benefit2"]:"disguise"})
    const a=importHero(d)
    assert.ok(originRule(a,"social-history"))
    assert.deepEqual(originRule(a,"flat-skill").skills,["inv"])
    assert.equal(originRule(a,"criminal-benefits").mode,"law")
    assert.equal(d.items.filter(i=>i.system.identifier==="disguise-self").length,1)
    const b=readPreset(JSON.stringify({combatants:[a]}),true)
    assert.ok(b)
})

run("Ритуальная книга даёт ровно два разных ритуала 1-го круга из списка выбранного класса, без действий в бою",async()=>{
    const f=featByHeading.get(1796).id,prefix="improvement-4-"+f
    for(const [cls,ability] of Object.entries({wizard:"int",sorcerer:"cha",warlock:"cha",cleric:"wis",bard:"cha",druid:"wis"})){
        const d=await raw(race.id,{"improvement-4":f,[prefix+"-tradition"]:cls,
            [prefix+"-spell-0"]:"detect-magic",[prefix+"-spell-1"]:"detect-magic"},"wizard",6)
        const spells=d.items.filter(i=>i.type==="spell" && i.system.method==="ritual")
        assert.equal(new Set(spells.map(i=>i.system.identifier)).size,2,cls)
        const a=importHero(d)
        for(const i of spells){
            assert.ok(catalog.lists.get(cls).some(p=>p.system.identifier===i.system.identifier))
            assert.equal(i.system.level,1)
            assert.equal(i.system.ability,ability)
            assert.ok(i.system.properties.includes("ritual"))
            assert.ok(!Number(i.system.uses?.max))
            assert.ok(!a.actions.some(x=>x.sourceId===i.id))
        }
    }
})
test("Способ сотворения ritual не даёт использовать заклинание за действие даже при prepared=2",()=>{
    const base={id:"ritual",name:"Magic Missile",type:"spell",system:{identifier:"magic-missile",method:"ritual",
        level:1,prepared:2,school:"evo",properties:["ritual"],activation:{type:"action"},activities:{}}}
    const doc={id:"mage",type:"character",name:"Mage",system:{attributes:{hp:{value:20,max:20}},spells:{spell1:{value:2,max:2}}},
        items:[base,{...base,id:"ordinary",system:{...base.system,method:"spell"}}]}
    const a=importHero(doc)
    const ids=a.actions.map(x=>x.sourceId)
    assert.ok(ids.includes("ordinary"))
    assert.ok(!ids.includes("ritual"))
})

run("Мифический кентавр получает настоящую прибавку к скорости и ограниченные применения защиты всадника",async()=>{
    const id=rebreyaRaces.find(r=>r.mainId==="кентавры").id
    const a=await raw(id,{mythic:"yes"},"fighter",6)
    const b=await raw(id,{mythic:"yes","minor-6":featByHeading.get(2658).id},"fighter",6)
    const base=importHero(a),gift=importHero(b)
    assert.equal(gift.movement.walk,base.movement.walk+5)
    assert.equal(gift.pools[originRule(gift,"mount-size").resource],3)
    const ally=await raw(race.id,{"background-feat":featByHeading.get(1362).id})
    ally.flags["rebreya-gen"].ride={tokenId:"horse",shareHP:true}
    const h=importHero(ally)
    assert.deepEqual(h.srd.ride,{tokenId:"horse",shareHP:true})
    assert.ok(readPreset(JSON.stringify({combatants:[h]}),true))
    h.srd.ride.shareHP=1
    assert.throws(()=>readPreset(JSON.stringify({combatants:[h]}),true))
})

run("Пожиратель выбирает две разные характеристики заранее, не повышая их без проклятых предметов",async()=>{
    const f=featByHeading.get(1749).id,k="improvement-4-"+f+"-"
    const d=await raw(race.id,{gmFeats:"yes","improvement-4":f,[k+"stat1"]:"int",[k+"stat2"]:"int"})
    const pair=d.flags["rebreya-gen"].curseAbilities
    assert.equal(pair?.[0],"int")
    assert.equal(new Set(pair).size,2)
    assert.ok(!importHero(d).srd.curseEater)
})

const engraver=async(cls="fighter",count=2,level=8,gem="fireball",school="wizard")=>{
    const f=n=>featByHeading.get(n).id,k="improvement-4-"+f(760)+"-"
    const choices={"background-feat":f(163),"minor-3":f(399),"improvement-4":f(760),[k+"gems"]:String(count)}
    for(let i=1;i<=count;i++){
        choices[k+"gem-"+i+"-class"]=school
        choices[k+"gem-"+i+"-spell"]=gem
    }
    return raw(race.id,choices,cls,level)
}
const stones=d=>d.items.filter(i=>i.flags?.["rebreya-gen"]?.origin?.gem)
run("Гравировщик размещает не больше половины БМ готовых камней. Реакции и неподходящие круги отсекаются",async()=>{
    for(const [n,level] of [[0,4],[1,4],[2,8],[3,15]]){
        const d=await engraver("fighter",n,level)
        const gems=stones(d)
        assert.equal(gems.length,n)
        assert.equal(new Set(gems.map(g=>g.id)).size,n)
        for(const g of gems){
            assert.equal(g.system.identifier,"fireball")
            assert.equal(g.system.activation.type,"action")
            assert.equal(Number(g.system.uses.max),1)
            assert.deepEqual(g.system.uses.recovery,[])
            assert.ok(!g.system.properties.some(k=>["vocal","somatic","material"].includes(k)))
        }
    }
    assert.ok(stones(await engraver("fighter",2,4)).length<=1)
    for(const id of ["counterspell","misty-step","chain-lightning"])
        assert.notEqual(stones(await engraver("wizard",1,8,id))[0].system.identifier,id)
})
run("Заряд камня сгорает при провале проверки и не тратит ячейку. Два одинаковых камня независимы",async()=>{
    const d=await engraver("fighter",2,8,"magic-missile")
    const a=importHero(d)
    assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    const c=duel(a)
    const spells=c.actor.actions.filter(x=>x.srd?.gem)
    assert.equal(spells.length,2)
    const [first,second]=spells
    assert.equal(first.srd.gem.ability,"int")
    assert.ok(!first.consumesSpellSlot)
    const use=(x,rng)=>c.sim.resolveTurnAction(c.state,c.actor,x,new DiceRoller(()=>rng),c.roundStats)
    const before=c.target.currentHP
    assert.ok(use(first,.01))
    assert.equal(c.target.currentHP,before)
    assert.ok(!c.sim.isActionAvailable(first,c.state.options,c.actor))
    assert.ok(c.sim.isActionAvailable(second,c.state.options,c.actor))
    c.actor.turnActionSpent=false
    c.actor.actionSlotsRemaining=1
    assert.ok(use(second,.95))
    assert.ok(c.target.currentHP<before)
    assert.ok(!c.sim.isActionAvailable(second,c.state.options,c.actor))
    assert.equal(a.pools["uses:"+first.sourceId],1)
})
run("Своя Сл, круг и характеристика заклинателя определяют применение подготовленного самоцвета",async()=>{
    const d=await engraver("wizard",1,8,"fireball")
    const a=importHero(d)
    const s=a.actions.find(x=>x.srd?.gem)
    assert.equal(s.srd.gem.ability,"int")
    assert.equal(s.saveDC,a.srd.spellDC)
    assert.ok(!s.srd.gem.check)
    assert.ok(!s.consumesSpellSlot)
    const high=importHero(await engraver("warlock",1,8,"cone-of-cold"))
    const h=high.actions.find(x=>x.srd?.gem)
    assert.equal(h.srd.gem.check,15)
    assert.equal(h.srd.gem.ability,"cha")
})

run("Запись из камня не превращается в бесплатное заклинание в пресете. Подмена кругов и цены отклоняется",async()=>{
    const d=await engraver("fighter",1,8,"fireball")
    const h=importHero(d)
    const g=h.actions.find(x=>x.srd?.gem)
    assert.equal(g.saveDC,15)
    assert.equal(g.srd.gem.check,13)
    assert.ok(readPreset(JSON.stringify({combatants:[h]}),true))
    for(const change of [x=>x.srd.gem.check=0,x=>x.costs=[],x=>x.spellLevel=8,x=>x.srd.gem.ability="dex"]){
        const a=h.cloneForRun()
        change(a.actions.find(x=>x.srd?.gem))
        assert.throws(()=>readPreset(JSON.stringify({combatants:[a]}),true))
    }
    const uses=stones(d)[0].system.uses
    uses.spent=1
    delete uses.value // Raw export before Foundry derives the remaining value.
    const c=duel(importHero(d))
    assert.ok(c.actor.actions.filter(x=>x.srd?.gem).every(x=>!c.sim.isActionAvailable(x,c.state.options,c.actor)))
})

const artificer=async(mode,level=10,more={},cls="fighter")=>{
    const f=featByHeading.get(2165).id,k="improvement-4-"+f+"-"
    const mapped=Object.fromEntries(Object.entries(more).map(([id,v])=>[k+id,v]))
    return raw(race.id,{"score-order":"custom","score-15":"int","improvement-4":f,
        "weaponKit":"starting",[k+"infusion"]:mode,...mapped},cls,level)
}
const infused=d=>d.items.filter(i=>i.flags?.["rebreya-gen"]?.infusion)
run("Инфузия кладётся только на один допустимый предмет и не складывается с уровневой магией",async()=>{
    const base=await artificer("defense",10,{host:"none"})
    const d=await artificer("defense")
    assert.equal(infused(d).length,1)
    assert.equal(infused(base).length,0)
    assert.equal(importHero(d).AC,importHero(base).AC+1)
    const pro=await artificer("weapon")
    const [blade]=infused(pro)
    assert.ok(blade.system.properties.includes("mgc"))
    assert.equal(blade.system.magicalBonus,1)
    const hit=(sheet,id)=>importHero(sheet).actions.find(a=>a.type==="attack" && a.sourceId===id)
    assert.equal(hit(pro,blade.id).attackBonus,hit(base,blade.id).attackBonus+1)
    const enchanted=await raw(race.id,{"score-order":"custom","score-15":"int","improvement-4":featByHeading.get(2165).id,
        ["improvement-4-"+featByHeading.get(2165).id+"-infusion"]:"weapon"},"fighter",11)
    assert.equal(infused(enchanted).length,0)
    assert.equal(enchanted.items.find(i=>i.id===blade.id).system.magicalBonus,3)
})
run("Возвращение и Повторный выстрел оставляют количество исходного снаряжения и не запрещают следующую атаку",async()=>{
    for(const mode of ["returning","repeating"]){
        const d=await artificer(mode)
        const [gear]=infused(d)
        assert.ok(gear,mode)
        const f=importHero(d)
        const attacks=f.actions.filter(a=>a.sourceId===gear.id && a.tags.includes("ranged") && a.type==="attack")
        assert.ok(attacks.length,mode)
        for(const a of attacks){
            assert.ok(!a.srd?.ammunition,mode)
            assert.ok(!a.tags.includes("loading"))
            assert.ok(!a.costs.some(c=>c.key.startsWith("quantity:")))
        }
    }
})
run("Доспех сопротивления и инфузии с зарядами учитывают выбранный предмет и оставшийся запас",async()=>{
    const d=await artificer("resistance",10,{element:"lightning"})
    assert.ok(importHero(d).resistances.includes("lightning"))
    infused(d)[0].system.equipped=false
    assert.ok(!importHero(d).resistances.includes("lightning"))
    const early=await artificer("resistance",9)
    assert.notEqual(originRule(importHero(early),"infusions").mode,"resistance")
    for(const [mode,n] of [["strength",6],["mind",4],["repulsion",4],["radiant",4]]){
        const sheet=await artificer(mode)
        const a=importHero(sheet),r=originRule(a,"infusions")
        assert.equal(r.mode,mode)
        assert.equal(a.pools[r.resource],n)
        const item=sheet.items.find(i=>i.id===r.owner)
        item.system.uses.spent=2
        item.system.uses.value=n-2
        assert.equal(importHero(sheet).pools[r.resource],n-2)
        assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    }
})

run("Подготовленные кольцо, сапоги и палочка остаются отдельными надетыми предметами, новых по умолчанию нет",async()=>{
    for(const mode of ["ring","boots","focus","servant"]){
        const blank=await artificer(mode)
        if(mode!=="focus")assert.equal(infused(blank).length,0)
        const sheet=await artificer(mode,10,{supply:"ready"})
        const item=infused(sheet)[0]
        assert.ok(item,mode)
        assert.equal(item._id.length,16)
        if(mode==="servant")assert.equal(item.system.price.value,100)
        else assert.ok(item.system.equipped && item.system.attuned)
        const a=importHero(sheet)
        assert.deepEqual(a.srd.infusion,{mode,id:item.id})
        assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
        a.srd.infusion.mode="mind"
        assert.throws(()=>readPreset(JSON.stringify({combatants:[a]}),true))
    }
})

run("Выживальщик получает Сигнал тревоги без ячейки с восстановлением после отдыха, Коренная магия — мешочки",async()=>{
    const minor=i=>featByHeading.get(i).id
    const sheet=await raw(race.id,{"minor-3":minor(151),"minor-6":minor(301)},"fighter",11)
    const found=sheet.items.find(i=>i.type==="spell" && i.system.identifier==="alarm")
    assert.ok(found)
    assert.equal(found.system.uses.max,1)
    assert.equal(found.system.uses.recovery[0].period,"lr")
    const f=importHero(sheet)
    assert.equal(f.pools[originRule(f,"root-magic").resource],2)
})

run("Приготовленная ремесленником заточка сохраняется с черновиком, не удваивается при импорте",async()=>{
    const selection={"background-feat":featByHeading.get(399).id,["background-feat-"+featByHeading.get(399).id+"-specialty"]:"sharpen"}
    const a=await raw(race.id,selection)
    const id=a.items.find(i=>i.system.type?.baseItem==="longsword")._id
    const b=await raw(race.id,{...selection,artisanEdge:id})
    const w=doc=>importHero(doc).actions.find(i=>i.sourceId===id&&i.actionSlot==="action")
    const before=w(a),after=w(b)
    assert.equal(b.items.find(i=>i._id===id).system.damage.base.bonus,"1")
    assert.equal(before.attackBonus,after.attackBonus)
    const roller=new DiceRoller(()=>.5)
    assert.equal(roller.roll(after.damageParts[0].formula),roller.roll(before.damageParts[0].formula)+1)
})

run("Рыболов передаёт выбор одного освоенного оружия через сборку и пресет",async()=>{
    const selection={"minor-3":featByHeading.get(509).id}
    const a=await raw(race.id,selection)
    const id=a.items.find(i=>i.system.type?.baseItem==="longsword")._id
    const b=await raw(race.id,{...selection,fishingWeapon:id})
    const hero=importHero(b)
    assert.equal(hero.srd.origins.fishingWeapon,id)
    assert.ok(readPreset(JSON.stringify({combatants:[hero]}),true))
})

const tattooist=(count=0,first="magic-missile",second="healing-word",extra={},level=8)=>{
    const id=ix=>featByHeading.get(ix).id
    const key="improvement-4-"+id(1643)
    return raw(race.id,{"minor-3":id(408),"improvement-4":id(1643),[key+"-formula-1"]:first,[key+"-formula-2"]:second,
        [key+"-worn"]:String(count),[key+"-tattoo-1"]:first,[key+"-tattoo-2"]:second,...extra},"fighter",level)
}
const spellTattoos=a=>a.items.filter(i=>i.flags?.["rebreya-gen"]?.origin?.tattoo)
run("Рецепты мастера не создают бесплатное заклинание. Два разных заклинания барда или волшебника первого круга",async()=>{
    const a=await tattooist(0,"magic-missile","magic-missile")
    assert.equal(spellTattoos(a).length,0)
    const item=a.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===featByHeading.get(1643).id)
    const recipes=item.flags["rebreya-gen"].origin.formulas
    assert.equal(new Set(recipes).size,2)
    assert.ok(recipes.includes("magic-missile"))
    assert.ok(!importHero(a).actions.some(a=>a.srd?.tattoo || a.srd?.key==="magic-missile"))
})
run("Одноразовая татуировка расходуется один раз без ячейки. Для Лечащего слова сохраняются бонусное действие и +3",async()=>{
    const d=await tattooist(2)
    assert.equal(spellTattoos(d).length,2)
    for(const i of spellTattoos(d)){
        assert.ok(!i.system.properties.includes("material"))
        assert.ok(i.system.properties.includes("vocal"))
        assert.deepEqual(i.system.uses.recovery,[])
        assert.equal(Number(i.system.uses.max),1)
    }
    const a=importHero(d)
    assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    const c=duel(a)
    const w=c.actor.actions.find(x=>x.srd?.tattoo && x.srd?.key==="healing-word")
    assert.equal(w?.actionSlot,"bonus")
    assert.equal(w.srd.castMod,3)
    assert.ok(!w.consumesSpellSlot && !w.requiresSpellSlot)
    c.actor.currentHP=5
    assert.ok(c.sim.resolveTurnAction(c.state,c.actor,w,c.roller,c.roundStats))
    assert.equal(c.actor.currentHP,11)
    assert.equal(c.actor.pools["uses:"+w.sourceId],0)
    assert.ok(!c.sim.isActionAvailable(w,c.state.options,c.actor))
    const other=c.actor.actions.find(x=>x.srd?.tattoo && x.srd?.key==="magic-missile")
    assert.equal(c.actor.pools["uses:"+other.sourceId],1)
})
run("Атака татуировкой имеет +5 и Сл 13 независимо от БМ. Загруженный пресет не позволяет изменить стоимость",async()=>{
    const k="improvement-4-"+featByHeading.get(1643).id
    const d=await tattooist(2,"magic-missile","burning-hands",{[k+"-tattoo-1"]:"copy",[k+"-copy-1"]:"scorching-ray"})
    const a=importHero(d),spells=a.actions.filter(x=>x.srd?.tattoo)
    assert.equal(spells.length,2)
    const save=spells.find(a=>a.srd.grant==="burning-hands")
    assert.equal(save?.saveDC,13)
    const initial=spells.find(a=>a.srd.grant==='scorching-ray')
    assert.equal(initial.attackBonus,5)
    assert.equal(initial.srd.castMod,3)
    assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    for(const change of [v=>v.spellLevel=6,v=>v.srd.castMod=12,v=>v.costs=[],v=>v.consumesSpellSlot=true]){
        const json=JSON.parse(JSON.stringify(a))
        change(json.actions.find(x=>x.srd?.tattoo))
        assert.throws(()=>readPreset(JSON.stringify({combatants:[json]}),true))
    }
})
run("Слоты готовых татуировок не превышают БМ при изменении уровня. Расход учитывается отдельно от татуировок заклинаний",async()=>{
    const key="minor-3-"+featByHeading.get(408).id+"-ink"
    const d=await tattooist(2,"magic-missile","healing-word",{[key]:"3"})
    const ink=d.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===featByHeading.get(408).id)
    assert.equal(Number(ink.system.uses.max),3)
    Object.assign(ink.system.uses,{spent:1,value:2})
    const a=importHero(d)
    const rule=originRule(a,"ink")
    assert.equal(a.pools[rule.resource],2)
    const low=importHero(await tattooist(3,"magic-missile","healing-word",{[key]:"3"},4))
    assert.ok(!originRule(low,"ink"))
    assert.ok(!low.actions.some(x=>x.srd?.tattoo))
})

run("Переписанные формулы требуют явного выбора. Предел круга равен четверти уровня с округлением вверх",async()=>{
    const k="improvement-4-"+featByHeading.get(1643).id
    const test=level=>tattooist(1,"magic-missile","healing-word",{[k+"-tattoo-1"]:"copy",[k+"-copy-1"]:"fireball"},level)
    const low=await test(8)
    assert.ok(!spellTattoos(low).some(i=>i.system.identifier==="fireball"))
    const high=await test(9),spell=spellTattoos(high)[0]
    assert.equal(spell.system.identifier,"fireball")
    const hero=importHero(high)
    const a=hero.actions.find(x=>x.srd?.tattoo)
    assert.equal(a.srd.castMod,4)
    assert.equal(a.saveDC,15)
    assert.equal(a.attackBonus,7)
    assert.ok(!a.consumesSpellSlot)
    assert.ok(readPreset(JSON.stringify({combatants:[hero]}),true))
    Object.assign(spell.system.uses,{spent:1,value:0})
    const exhausted=importHero(high)
    assert.equal(exhausted.pools["uses:"+spell._id],0)
})

run("Сражение в лёгком доспехе увеличивает ходьбу на пять футов только в лёгкой броне",async()=>{
    const s={"style-2":featByHeading.get(2757).id}
    for(const [cls,bonus] of [["ranger",5],["paladin",0]]){
        const before=importHero(await raw(race.id,{},cls,5))
        const after=importHero(await raw(race.id,s,cls,5))
        assert.ok(originRule(after,"armor-speed-bonus"))
        assert.equal(after.speed,before.speed+bonus)
    }
})

run("Смена происхождения убирает потерянную врождённую копию, сохраняя классовое заклинание с тем же ключом",async()=>{
    const item=catalog.spells.get("fire-bolt")
    for(const step of ["parent","source","disabled","id","subrace","cantrip","removed"]){
        const doc=await raw("dndsu-79",{"cantrip-0":item._stats.compendiumSource},"wizard")
        const all=doc.items.filter(i=>i.system.identifier==="fire-bolt")
        const innate=all.find(i=>i.system.method==="innate"),known=all.find(i=>i!==innate)
        const flag=innate.flags["rebreya-gen"].origin
        const has=(f,item)=>f.actions.some(a=>a.sourceId===item._id)
        const prior=importHero(doc)
        assert.ok(has(prior,innate) && has(prior,known))
        if(step==="parent")flag.parent="wrong"
        if(step==="source")flag.source="rebreya"
        if(step==="disabled")innate.disabled=true
        if(step==="id")flag.id="dndsu-165"
        if(step==="subrace")doc.flags["rebreya-gen"].hero.choices["dndsu-79-variant"]="wood"
        if(step==="cantrip")doc.flags["rebreya-gen"].hero.choices["dndsu-79-variant-high-cantrip"]="light"
        if(step==="removed")doc.items=doc.items.filter(i=>i.type!=="race")
        const after=importHero(doc)
        assert.ok(has(after,known),"Класс · "+step)
        assert.ok(!has(after,innate),"Устаревший дар · "+step)
        assert.ok(!Object.keys(after.pools).some(k=>k.includes(innate._id)))
    }
})
run("Заклинание черты требует самой черты и действительного уровня",async()=>{
    const name=featByHeading.get(769).id
    const a=await raw(race.id,{"improvement-4":name})
    const feat=a.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===name)
    const spell=a.items.find(i=>i.type==="spell" && i.flags?.["rebreya-gen"]?.origin?.parent===feat._id)
    const works=()=>importHero(a).actions.some(x=>x.sourceId===spell._id)
    assert.ok(works())
    feat.disabled=true
    assert.ok(!works())
    feat.disabled=false
    a.system.details.level=3
    assert.ok(!works())
    a.system.details.level=5
    assert.ok(works())
    a.items=a.items.filter(i=>i!==feat)
    assert.ok(!works())
})
