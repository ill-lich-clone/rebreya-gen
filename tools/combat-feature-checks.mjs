import assert from "node:assert/strict"
import { buildHero, heroChoices } from "../scripts/heroes/hero-factory.mjs"
import { FoundryActorAdapter as Adapter } from "../scripts/foundry-actor-adapter.mjs"
import { observeChoice, prepareContest } from "./combat-observations.mjs"
import { CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState } from "../scripts/combat-simulator.mjs"
import { applySrdFeatures, srdEvent } from "../scripts/srd/effects.mjs"
import { captureScene, createSceneRuntime } from "../scripts/scene/scene.mjs"
import { attachWorld } from "../scripts/combat/scene-combat.mjs"
import { combatFeature } from "./combat-readiness.mjs"
import { tryActive,prepareFeatureTurn } from "./combat-feature-actions.mjs"
import { tryPassive } from "./combat-feature-passives.mjs"
import { testScene } from "./combat-feature-scene.mjs"

// Use the public choice controls for alternatives absent from the default
// builds. A Pact of the Chain build unlocks a different list of invocations.
function selections(catalog,templates,sources) {
    const index=new Map()
    for (const [classId,doc] of templates) {
        for (const item of doc.items) if (item.type==="feat") {
            const uuid=item._stats?.compendiumSource
            if (!index.has(uuid)) index.set(uuid,{classId,doc})
        }
    }
    const chain=sources.find(s=>s.key==="pact-of-the-chain")?.uuid
    const register=(classId,choices={})=>{
        const controls=heroChoices(catalog,{classId,level:20,choices})
        for (const c of controls) if (c.id.startsWith("feat-")) {
            for (const {id} of c.options) if (!index.has(id)) index.set(id,{classId,choices:{...choices,[c.id]:id}})
        }
    }
    for (const id of ["fighter","sorcerer","ranger","warlock"]) register(id)
    if (index.get(chain)?.choices) register("warlock",index.get(chain).choices)
    return index
}

function creature(id,team,x,y) {
    const c=new CombatantModel({id,name:id,team,level:8,position:{x,y},maxHP:96,AC:10,
        abilityMods:{str:0,dex:0,con:0,int:0,wis:0,cha:0},proficiencyBonus:3,
        actions:[{id:"test-hit",type:"attack",range:5,tags:["melee","weaponAttack"],attackBonus:10,damageFormula:"8"}]})
    return applySrdFeatures(c,{type:"character",items:[],system:{details:{type:{value:"humanoid"}}}},{CombatActionModel})
}

function fixture(template,source,data,row) {
    const doc=template.items.find(item=>item._stats?.compendiumSource===source.uuid)
    assert.ok(doc,"Нет предмета с заданным UUID в собранном персонаже")
    let inputs=template
    if (source.key==="fast-hands") {
        const kit=structuredClone(data.items.find(i=>i.system.identifier==="healers-kit"))
        kit.id=kit._id
        kit._stats={...kit._stats,compendiumSource:"Compendium.dnd5e.items.Item."+kit.id}
        kit.system.uses.spent=9
        inputs={...template,items:[...template.items,kit]}
    }
    if (source.key==="use-magic-device") {
        const staff=structuredClone(data.items.find(i=>i.system.identifier==="staff-of-fire"))
        staff.id=staff._id
        staff._stats={...staff._stats,compendiumSource:"Compendium.dnd5e.items.Item."+staff.id}
        staff.system.equipped=staff.system.attuned=true
        staff.system.uses.spent=7
        inputs={...template,items:[...template.items,staff]}
    }
    if (source.key==="potent-cantrip") {
        const spell=structuredClone(data.spells.find(i=>i.system.identifier==="poison-spray"))
        spell.id=spell._id
        spell._stats={...spell._stats,compendiumSource:"Compendium.dnd5e.spells.Item."+spell.id}
        inputs={...template,items:[...template.items,spell]}
    }
    if (["grappler","dueling","great-weapon-fighting","two-weapon-fighting","whirlwind-attack"].includes(source.key)) {
        const two=source.key==="great-weapon-fighting", dual=source.key==="two-weapon-fighting"
        // Free the hand for grappling or switch the preset to actual SRD
        // weapons satisfying the chosen style, without changing the preset.
        const items=template.items.filter(i=>i.type!=="weapon" && i.system?.type?.value!=="shield")
        for (let i=0;i<(dual?2:1);i++) {
            const weapon=structuredClone(data.items.find(w=>w.type==="weapon" && w.system.identifier===(two?"greatsword":dual?"shortsword":"longsword")))
            weapon.id=weapon._id="weapon"+i
            weapon.system.equipped=true
            weapon.system.proficient=1
            items.push(weapon)
        }
        inputs={...template,items}
    }
    const actor=Adapter.fromActor(inputs,{team:"party",source:{position:{x:3,y:3}}})
    assert.ok(actor.srd.coverage.some(r=>r.uuid===source.uuid && r.key===source.key && r.available),"Источник не распознан")
    const target=creature("opponent","enemy",4,3)
    const ally=creature("support","party",3,4)
    const other=creature("other","enemy",4,4)
    const combatants=[actor,target,ally,other]
    const sim=new EncounterSimulator({combatants,options:{showDebugRun:true,useInitiative:true,maxRounds:30}})
    const rng=()=>.31
    const state=new SimulationState({combatants,options:sim.options,rng})
    state.round=1
    state.srdTurn=1
    const ctx={actor,ally,target,other,sim,state,key:source.key,doc,source,template,data,row,
        event:srdEvent,roller:new DiceRoller(rng),roundStats:sim.createRoundStats(state)}
    for (const c of combatants) {
        c.engaged=true
        c.actionSlotsRemaining=1
        c.bonusSpent=false
        c.turnSpellCast={}
        c.reactionAvailable=true
    }
    ctx.scene=(bright=true,extra={})=>{
        state.scene=captureScene({id:"ability",width:4000,height:2000,grid:{type:1,size:100,distance:5,units:"ft"},
            environment:{globalLight:{enabled:bright,bright}},...extra})
        state.world=createSceneRuntime(state.scene)
        for(const c of combatants) attachWorld(state,c)
        state.world.setTokens(combatants)
        return state.world
    }
    return ctx
}

export async function exerciseFeatures(catalog,data,sources,templates) {
    const builds=selections(catalog,templates,sources)
    const results=[]
    for (const source of sources.filter(combatFeature)) {
        const {key,uuid}=source
        const row={key,uuid,triggered:false,observed:[],issues:[]}
        results.push(row)
        try {
            const selected=builds.get(uuid)
            assert.ok(selected,"Сборка не найдена среди доступных выборов")
            row.classId=selected.classId
            // At fighter 15 the improved critical range is superseded.
            row.level=key==="improved-critical"?14:20
            row.choice=!!selected.choices
            const template=row.level===20 && selected.doc ? selected.doc :
                await buildHero(catalog,{classId:row.classId,choices:selected.choices,level:row.level})
            const before=JSON.stringify(template)
            const ctx=fixture(template,source,data,row)
            const match=a=>a.sourceId===ctx.doc.id && (a.srd?.origin===key || a.srd?.key===key)
            if (ctx.actor.actions.some(match)) {
                const trial=fixture(template,source,data,row)
                row.ai=observeChoice(trial,trial.actor.actions.filter(match))
                if (row.ai) {
                    const situation=fixture(template,source,data,row)
                    prepareContest(situation)
                    prepareFeatureTurn(situation)
                    row.situational=observeChoice(situation,situation.actor.actions.filter(match))
                }
            }
            const observed=tryActive(ctx) ?? tryPassive(ctx) ?? testScene(ctx)
            assert.ok(observed,"Нет контрольного сценария")
            assert.ok(before===JSON.stringify(template),"Изменился исходный Actor")
            assert.ok(ctx.state.combatants.every(c=>c.currentHP>=0 && c.currentHP<=c.maxHP),"Нарушен диапазон хитов")
            row.observed=[observed]
            row.triggered=true
        } catch(error) {
            row.issues.push(String(error.message).replaceAll(/\s+/g," ").slice(0,180))
        }
    }
    return results
}
