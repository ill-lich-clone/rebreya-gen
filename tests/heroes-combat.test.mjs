import {captureScene} from "../scripts/scene/scene.mjs"
import {changeDoor,startEncounter,takeTurnSight} from "../scripts/combat/scene-combat.mjs"
import {fighter} from "./srd/duel.mjs"
import { TestActor } from "./heroes/test-actor.mjs";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { packDirectory, readPacks, heroPackMap } from "./heroes/srd-fixture.mjs";
import { loadHeroCatalog, buildHero, heroChoices, saveHero } from "../scripts/heroes/hero-factory.mjs";
import { FoundryActorAdapter as Adapter } from "../scripts/foundry-actor-adapter.mjs";
import { DiceRoller, EncounterSimulator, SimulationState } from "../scripts/combat-simulator.mjs";
import { srdEvent } from "../scripts/srd/effects.mjs";

const check = existsSync(packDirectory) ? test : test.skip;
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const rows = [];
check("a temporary druid gets one simulated kit, importing a world copy honors its actual supply", async()=>{
  const actor=await buildHero(catalog,{classId:"druid",level:20});
  const spell=actor.items.find(i=>i.system.identifier==="stoneskin" && i.type==="spell");
  spell.system.prepared=1;
  assert.equal(spell.system.materials.supply,0);
  const before=digest(actor.items);
  const available=(doc,ok,trial=false)=>{
    const hero=Adapter.fromActor(doc,{team:"party",trial});
    const action=hero.actions.find(a=>a.srd?.key==="stoneskin");
    assert.ok(action);
    assert.equal(new EncounterSimulator({combatants:[hero]}).isActionAvailable(action,{},hero),ok);
    return {hero,action};
  };
  available(actor,false);
  const {hero,action}=available(actor,true,true);
  assert.equal(action.costs[0].remaining,1);
  assert.ok(hero.warnings.some(w=>w.includes(spell.name) && /комплект/i.test(w)));
  available({...actor},false);
  available({...actor},false,true);
  assert.equal(digest(actor.items),before);
  spell.system.materials.supply=3;
  assert.equal(available({...actor},true).action.costs[0].remaining,3);
});
check("2014 Warlock class text and Pact of the Blade never replace the weapon ability, explicit overrides still work",async()=>{
  for(const level of [1,3,20]){
    const doc=await buildHero(catalog,{classId:"warlock",level,choices:{weaponKit:"starting"}});
    const convert=(items=doc.items)=>Adapter.fromActor({...doc,items},{team:"party"});
    const hero=convert();
    assert.ok(hero.abilityMods.cha>hero.abilityMods.dex);
    const weapons=a=>a.actions.filter(x=>x.type==="attack" && x.tags.includes("weaponAttack"));
    assert.equal(new Set(weapons(hero).map(a=>a.sourceId)).size,2);
    assert.equal(weapons(hero).length,3);
    const blade=weapons(hero).find(a=>a.srd?.throwRange);
    assert.equal(blade.reach,5);
    assert.ok(weapons(hero).some(a=>a.sourceId===blade.sourceId && a.srd?.thrownPool && a.range===60));
    const verify=(a,ability)=>{
      const mod=hero.abilityMods[ability];
      assert.ok(a.tags.includes(ability),a.name);
      assert.equal(a.attacks[0].attackBonus,hero.proficiencyBonus+mod);
      assert.match(a.attacks[0].damageFormula,new RegExp("\\+ *"+mod+"$"));
    };
    for(const a of weapons(hero)) verify(a,"dex");
    const items=structuredClone(doc.items);
    const dagger=items.find(i=>i.system.identifier==="dagger");
    Object.values(dagger.system.activities)[0].attack.ability="cha";
    for(const a of weapons(convert(items))) verify(a,a.sourceId===dagger.id?"cha":"dex");
    const custom={type:"feat",id:"custom",name:"Hex Warrior",system:{identifier:"hex-warrior"}};
    for(const a of weapons(convert([...doc.items,custom]))) verify(a,"cha");
  }
});

check("SRD 2014 rage lasts across idle turns only from 15, Relentless Rage leaves 1 HP even on the opposing team",async()=>{
  for(const level of [11,14,15,20]){
    const actor=Adapter.fromActor(await buildHero(catalog,{classId:"barbarian",level}),{team:level===11?"enemy":"party"});
    const target=Adapter.fromManualRow({name:"foe",id:"foe",maxHP:120,ac:10,damageFormula:"1d4"},level===11?"party":"enemy");
    const sim=new EncounterSimulator({combatants:[actor,target]});
    const state=new SimulationState({combatants:[actor,target],options:sim.options});
    const ctx={sim,state,actor,roller:new DiceRoller(()=>.75),roundStats:sim.createRoundStats(state)};
    const rage=actor.actions.find(a=>a.srd?.key==="rage");
    assert.ok(rage);
    sim.resolveEffectAction(state,actor,rage,ctx.roller);
    const rageActive=()=>actor.activeEffects.some(e=>e.kind==="rage");
    assert.ok(rageActive());
    const amount=actor.currentHP;
    sim.applyDamage(state,target,actor,{type:"damage",name:"hit",tags:[]},amount,ctx.roundStats,{adjusted:true,roller:ctx.roller});
    assert.equal(actor.currentHP,1);
    assert.equal(actor.relentlessRageDC,15);
    assert.ok(!actor.dead && sim.canAct(actor));
    srdEvent(ctx,"end");
    assert.ok(rageActive());
    srdEvent(ctx,"start");
    srdEvent(ctx,"end");
    assert.equal(rageActive(),level>=15);
    assert.equal(actor.conditions.find(c=>c.id==="exhaustion")?.level ?? 0,level<15?1:0);
  }
});

check("SRD Divine Smite is paid at most once per melee hit, independently from Improved Divine Smite",async()=>{
  for(const level of [2,10,11,20]){
    const actor=Adapter.fromActor(await buildHero(catalog,{classId:"paladin",level}),{team:"party"});
    const target=Adapter.fromManualRow({name:"enemy",id:"foe",maxHP:120,ac:10,damageFormula:"1d4"},"enemy");
    const sim=new EncounterSimulator({combatants:[actor,target]});
    const state=new SimulationState({combatants:[actor,target],options:sim.options});
    const melee=actor.actions.find(a=>a.type==="attack" && a.tags.includes("melee"));
    const part=melee.attacks[0];
    const base={sim,state,actor,roller:new DiceRoller(()=>.2),roundStats:sim.createRoundStats(state)};
    assert.equal(actor.riders.filter(r=>r.kind==="divine-smite").length,1);
    assert.equal(actor.srd.features["radiant-strikes"]===true,level>=11);
    for(const [kind,die,slot] of [["humanoid",2,1],["undead",3,1],["fiend",6,5]]){
      target.creatureType=kind;
      actor.spellSlots={[slot]:{value:2,max:2}};
      const parts=sim.collectOnHitRiders(state,actor,target,melee,part,{critical:true});
      assert.equal(actor.spellSlots[slot].value,1);
      assert.deepEqual(parts.map(p=>p.formula),[die+"d8"]);
      actor.spellSlots={};
      const bonus=srdEvent(base,"attack",{target,action:melee,attackPart:part});
      assert.equal(bonus.filter(p=>p.type==="radiant" && p.formula==="1d8").length,Number(level>=11));
    }
    actor.spellSlots={1:{value:2,max:2}};
    const bow={...melee,tags:["weaponAttack","ranged","rwak"]};
    assert.deepEqual(sim.collectOnHitRiders(state,actor,target,bow,{...part,tags:bow.tags},{critical:true}),[]);
    assert.equal(actor.spellSlots[1].value,2);
  }
});
check("Spell Mastery preserves action economy and offers the two prepared engine spells without slots from level 18", async () => {
  for (const level of [17,18,20]) {
    const doc=await buildHero(catalog,{classId:"wizard",level});
    const before=digest(doc);
    const actor=Adapter.fromActor(doc,{team:"party",source:{position:{x:1,y:1}}});
    const enemy=Adapter.fromManualRow({name:"enemy",id:"foe",maxHP:20,ac:10,damageFormula:"1d4"},"enemy");
    const sim=new EncounterSimulator({combatants:[actor,enemy]});
    const state=new SimulationState({combatants:[actor,enemy],options:sim.options});
    state.round=1;
    for (const [key,slot] of [["shield","reaction"],["misty-step","bonus"]]) {
      const actions=actor.actions.filter(a=>a.srd?.key===key);
      assert.equal(actions.filter(a=>a.consumesSpellSlot).length,1);
      const free=actions.filter(a=>!a.consumesSpellSlot);
      assert.equal(free.length,Number(level>=18));
      if (level<18) continue;
      assert.equal(free[0].actionSlot,slot);
      assert.equal(actions[0],free[0]);
      assert.equal(free[0].spellLevel,key==="shield"?1:2);
      assert.equal(free[0].costs.length,0);
      assert.ok(sim.isActionAvailable(free[0],state.options,{...actor,spellSlots:{}}));
    }
    if (level<18) continue;
    const prior=digest(actor.spellSlots);
    actor.reactionAvailable=true;
    assert.ok(sim.tryShieldReaction(state,actor,actor.AC));
    assert.equal(actor.reactionAvailable,false);
    assert.equal(digest(actor.spellSlots),prior);
    actor.turnSpellCast={};
    const step=actor.actions.find(a=>a.srd?.key==="misty-step");
    assert.ok(sim.teleport(state,actor,{x:4,y:1},step));
    assert.ok(actor.bonusSpent);
    assert.equal(actor.position.x,4);
    assert.equal(digest(actor.spellSlots),prior);
    actor.reactionAvailable=true;
    assert.equal(sim.findReactionAction([actor],"shield"),null);
    assert.equal(digest(doc),before);
  }
});
check("engine and authored SRD spells honor supply and explicit linked materials exactly once",async()=>{
  const spells=(await game.packs.get("dnd5e.spells").getDocuments()).map(d=>d.toObject());
  const template=await buildHero(catalog,{classId:"cleric",level:15});
  for(const key of ["bless","shield","circle-of-death"]) {
    const doc=spells.find(i=>i.system.identifier===key);
    doc.id=doc._id;
    doc._stats={compendiumSource:"Compendium.dnd5e.spells.Item."+doc.id};
    doc.system.prepared=1;
    doc.system.materials={cost:100,consumed:true,supply:0};
    const cast=Object.values(doc.system.activities)[0];
    if(key==="circle-of-death") cast.damage.parts[0].custom={enabled:true,formula:"1d6+95"};
    const simulate=(allowed,extra=[])=>{
      const actor=Adapter.fromActor({...template,items:[doc,...extra]},{team:"party"});
      const gameSim=new EncounterSimulator({combatants:[actor]});
      const action=actor.actions.find(a=>a.sourceId===doc.id);
      assert.ok(action,key);
      if(key==="circle-of-death") assert.equal(action.damageFormula,"1d6+95");
      assert.equal(gameSim.isActionAvailable(action,gameSim.options,actor),allowed,key);
      if(!allowed) return;
      assert.equal(action.costs.length,1);
      gameSim.consumeAction(actor,action);
      assert.equal(gameSim.isActionAvailable(action,gameSim.options,actor),false);
      assert.equal(actor.pools[action.costs[0].key],0);
      return actor;
    };
    simulate(false);
    doc.system.materials.supply=1;
    simulate(true);
    cast.consumption={...cast.consumption,targets:[{type:"material",target:"kit",value:"2"}]};
    simulate(false);
    const actor=simulate(true,[{id:"kit",name:"Набор",type:"loot",system:{quantity:2}}]);
    assert.equal(actor.resourceUses["Набор"],2);
  }
});
let catalog;
before(async () => {
  if (!existsSync(packDirectory)) return;
  const data = await readPacks();
  const packs = heroPackMap(data);
  globalThis.CONFIG = { Actor: { documentClass: TestActor } };
  globalThis.game = { system: { id: "dnd5e" }, user: { isGM: false }, packs };
  catalog = await loadHeroCatalog();
  // The catalog owns the cloned source documents. Only these two packs are
  // queried again for the raw spell supply test and for weapon variants.
  for (const key of packs.keys()) {
    if (key !== "dnd5e.spells" && key !== "dnd5e.items") packs.delete(key);
  }
  for (const { id: classId } of catalog.classes) {
    for (const level of [5, 20]) {
      const actor = await buildHero(catalog, { classId, level });
      const start = digest(actor);
      const hero = Adapter.fromActor(actor, { team: "party", source: { position: { x: 2, y: 1 } } });
      rows.push({ actor, start, hero, classId, level, label: classId + " " + level });
    }
  }
});
after(() => {
  delete globalThis.game;
  delete globalThis.CONFIG;
});

check("Адаптер — 24 героя SRD с исходными ХП, оружием, спасбросками, доступными заклинаниями и ячейками", () => {
  assert.equal(rows.length, 24);
  for (const { actor, start, hero, classId, level, label } of rows) {
    assert.equal(digest(actor), start, label);
    assert.equal(hero.level, level, label);
    assert.equal(hero.maxHP, actor.system.attributes.hp.value, label);
    assert.equal(hero.AC, actor.system.attributes.ac.value, label);
    assert.equal(hero.speed, actor.system.attributes.movement.speeds.walk, label);
    assert.equal(hero.proficiencyBonus, level === 5 ? 3 : 6, label);
    assert.equal(hero.srd.classes[classId], level, label);
    for (const [id, ability] of Object.entries(actor.system.abilities)) {
      assert.equal(hero.saveBonuses[id], ability.save.value, label + " " + id);
    }
    const weapons = actor.items.filter(i => i.type === "weapon");
    assert.ok(hero.actions.some(a => weapons.some(i => i.id === a.sourceId) && a.damageFormula), label);
    const sp = actor.items.filter(item => item.type === "spell");
    for (const item of sp) {
      const row = hero.srd.coverage.find(r => r.uuid === item._stats.compendiumSource);
      assert.ok(row, label + " " + item.name);
      assert.equal(row.available, !item.system.level || item.system.prepared > 0, label + " " + item.name);
      if (!row.available) assert.ok(!hero.actions.some(a => a.sourceId === item.id), label + " " + item.name);
    }
    for (const slot of Object.values(actor.system.spells).filter(s => s.max)) {
      assert.equal(hero.spellSlots[slot.level]?.value, slot.value, label);
    }
  }
});

check("Адское возмездие тифлинга использует Харизму, 2-й уровень и свой заряд вместо ячейки чародея", () => {
  const { actor, hero } = rows.find(r => r.label === "sorcerer 5");
  const spell = actor.items.find(i => i.system.identifier === "hellish-rebuke");
  const action = hero.actions.find(a => a.sourceId === spell.id);
  const pool = "uses:" + spell.id;
  assert.equal(action.actionSlot, "reaction");
  assert.equal(action.spellLevel, 2);
  assert.equal(action.saveDC, 8 + hero.proficiencyBonus + hero.abilityMods.cha);
  assert.equal(action.consumesSpellSlot, false);
  assert.deepEqual(action.costs.map(c => [c.key, c.cost]), [[pool, 1]]);
  assert.equal(hero.pools[pool], 1);
});

check("Повторный импорт 12 изменённых героев после сохранения JSON восстанавливает характеристики, ресурсы и действия", async () => {
  let writes = 0;
  class StoredActor extends TestActor {
    #source;
    constructor(source) {
      super(structuredClone(source));
      this.#source = source;
    }
    toObject() { return structuredClone(this.#source); }
    static async create(source, options) {
      assert.equal(options.keepEmbeddedIds, true);
      assert.equal(source.system.attributes.hp.max, null);
      return new StoredActor({ ...JSON.parse(JSON.stringify(source)), _id: "saved-" + ++writes });
    }
  }
  const prepared = actor => {
    const hero = Adapter.fromActor(actor, { team: "party" });
    const { level, maxHP, AC, speed, abilityMods, saveBonuses, spellSlots, pools } = hero;
    const actions = hero.actions.map(({ sourceId, actionSlot, spellLevel, saveDC, attackBonus, damageFormula, costs }) =>
      ({ sourceId, actionSlot, spellLevel, saveDC, attackBonus, damageFormula, costs }));
    return { level, maxHP, AC, speed, abilityMods, saveBonuses, spellSlots, pools, actions };
  };
  CONFIG.Actor.documentClass = StoredActor;
  game.user.isGM = true;
  try {
    for (const { id: classId } of catalog.classes) {
      const opts = { classId, level: 20 };
      const choices = Object.fromEntries(heroChoices(catalog, opts).map(d => [d.id, d.options.at(-1).id]));
      const actor = await buildHero(catalog, { ...opts, choices });
      const before = prepared(actor);
      const saved = await saveHero(actor);
      assert.deepEqual(saved.flags["rebreya-gen"].hero, actor.flags["rebreya-gen"].hero, classId);
      assert.deepEqual(prepared(saved), before, classId);
    }
    assert.equal(writes, 12);
  } finally {
    CONFIG.Actor.documentClass = TestActor;
    game.user.isGM = false;
  }
});

check("Дополнительная атака воина привязана к достигнутому уровню класса", () => {
  for (const { actor, hero, level, label } of rows.filter(r => r.classId === "fighter")) {
    for (const weapon of actor.items.filter(i => i.type === "weapon")) {
      const action = hero.actions.find(a => a.sourceId === weapon.id && a.type === "attack");
      assert.equal(action?.attacks.length, level === 20 ? 4 : 2, label + " " + weapon.name);
    }
  }
});

check("Пассивные умения не превращаются в самостоятельные действия без броска оружия", () => {
  for (const { actor, hero, label } of rows) {
    for (const source of hero.srd.coverage.filter(r => r.status === "passive")) {
      const item = actor.items.find(i => i._stats?.compendiumSource === source.uuid);
      assert.ok(!hero.actions.some(a => a.sourceId === item.id), label + " " + item.name);
    }
  }
});

check("Смена боевого стиля заменяет активный эффект, дополнительные владения и скорость зависят от уровня", async () => {
  const opts = { classId: "fighter", level: 5 };
  const control = heroChoices(catalog, opts).find(d => d.options.some(option => option.label === "Archery"));
  const style = control.options.find(option => option.label === "Archery");
  const archer = await buildHero(catalog, { ...opts, choices: { [control.id]: style.id } });
  const attack = hero => hero.actions.find(a => a.sourceName === "Longbow +1").attackBonus;
  const { hero: defender } = rows.find(r => r.label === "fighter 5");
  const shooter = Adapter.fromActor(archer, { team: "party" });
  assert.equal(defender.AC, 19);
  assert.equal(shooter.AC, 18);
  assert.equal(attack(shooter) - attack(defender), 2);
  for (const { hero, level, classId } of rows) {
    if (classId === "monk") {
      assert.equal(hero.speed, level === 5 ? 35 : 55);
      assert.equal(hero.saveBonuses.int, hero.abilityMods.int + (level === 20 ? 6 : 0));
      const strike = hero.actions.find(a => a.sourceName === "Unarmed Strike");
      assert.match(strike.attacks[0].damageFormula, level === 5 ? /\b1d6\b/ : /\b1d10\b/);
      assert.ok(strike.tags.includes("unarmed"));
      assert.equal(strike.tags.includes("magicWeapon"), level >= 6);
      const bonus = level===5 ? 1 : 3;
      const sword = hero.actions.find(a => a.sourceName === "Shortsword +"+bonus);
      assert.equal(sword.attackBonus, hero.proficiencyBonus + hero.abilityMods.dex + bonus);
      assert.ok(sword.tags.includes("monkWeapon"));
      assert.match(sword.attacks[0].damageFormula, level === 5 ? /\b1d6\b/ : /\b1d10\b/);
      const dart = hero.actions.find(a => a.sourceName === "Dart +"+bonus);
      assert.equal(dart.attackBonus, hero.proficiencyBonus + hero.abilityMods.dex + bonus);
      assert.ok(!dart.tags.includes("monkWeapon"));
    }
    if (classId === "barbarian") assert.equal(hero.speed, 35);
    if (classId === "sorcerer") assert.equal(hero.AC, 13 + hero.abilityMods.dex);
    if (classId === "rogue") assert.equal(hero.saveBonuses.wis, hero.abilityMods.wis + (level === 20 ? 6 : 0));
  }
});

check("Заклинание друида и оружие договора изменяют именно связанные атаки после импорта", async () => {
  const caster = Adapter.fromActor(await buildHero(catalog, { classId: "druid", level: 5 }), { team: "party" });
  const foe = Adapter.fromManualRow({ name: "Страж", maxHP: 40, ac: 12 }, "enemy");
  const sim = new EncounterSimulator({ combatants: [caster, foe], options: { seed: "club" } });
  const state = new SimulationState({ combatants: sim.combatants, options: sim.options });
  const roller = new DiceRoller(() => 0.5);
  state.round = 1;
  const roundStats = sim.createRoundStats(state);
  const cast = caster.actions.find(a => a.srd?.key === "shillelagh");
  const staff = () => caster.actions.find(a => a.sourceId === caster.srd.shillelagh);
  const original = staff();
  assert.ok(original && cast);
  assert.ok(sim.resolveTurnAction(state, caster, cast, roller, roundStats));
  assert.equal(staff().attackBonus, caster.proficiencyBonus + caster.abilityMods.wis + 1);
  assert.ok(staff().tags.includes("magicWeapon"));
  assert.ok(caster.bonusSpent);
  for (let i = 0; i < 10; i++) {
    state.round++;
    srdEvent({ state, actor: caster, sim, roller, roundStats }, "start");
  }
  assert.equal(staff(), original);

  const opts = { classId: "warlock", level: 20, choices: {} };
  for (const label of ["Thirsting Blade", "Lifedrinker"]) {
    const d = heroChoices(catalog, opts).find(d => d.options.some(o => o.label === label));
    assert.ok(d, label);
    opts.choices[d.id] = d.options.find(o => o.label === label).id;
  }
  const warlock = Adapter.fromActor(await buildHero(catalog, opts), { team: "party" });
  const blade = warlock.actions.find(a => a.tags.includes("pact-weapon"));
  assert.equal(blade?.attacks.length, 2);
  const dmg = srdEvent({ actor: warlock, sim, state, roller, roundStats }, "attack",
    { target: foe, action: blade, attackPart: blade.attacks[0] });
  assert.deepEqual(dmg.filter(p => p.type === "necrotic"), [{ type: "necrotic", formula: String(warlock.abilityMods.cha) }]);
});

check("По три боя каждого героя против обычного противника и повтор первого боя без утечки состояния", () => {
  const problems = [];
  for (const { actor, start, hero, label } of rows) {
    const enemy = Adapter.fromManualRow({ id: "foe", name: "Страж", maxHP: 48, ac: 14, attackBonus: 5,
      damageFormula: "1d8+4", damageType: "slashing" }, "enemy");
    enemy.position = { x: 3, y: 1 };
    const sim = new EncounterSimulator({ combatants: [hero, enemy], options: {
      seed: "hero-integration", useDeathSaves: true, showDebugRun: true, maxRounds: 8
    } });
    const snapshot = digest(sim.combatants);
    try {
      const results = [0, 1, 2].map(i => sim.runOnce(i));
      const replay = sim.runOnce(0);
      assert.deepEqual(replay.party, results[0].party);
      assert.deepEqual(replay.enemies, results[0].enemies);
      assert.equal(digest(sim.combatants), snapshot);
      assert.equal(digest(actor), start);
      assert.ok(results.some(r => r.party[0].damageDealt > 0 || (r.party[0].actionUses["Power Word Kill"]
        && r.winner === "party" && r.enemies[0].dead)), "нет урона или мгновенной победы во всех трёх боях");
      for (const result of results) {
        assert.ok(result.rounds > 0 && result.rounds <= 8);
        assert.ok(["enemy", "party", "timeout"].includes(result.winner));
        assert.ok(result.party[0].turns > 0);
        assert.ok(result.enemies.length >= 1);
        for (const unit of [...result.party, ...result.enemies]) {
          assert.ok(unit.currentHP >= 0 && unit.currentHP <= unit.maxHP);
          assert.ok(Number.isFinite(unit.damageDealt) && unit.damageDealt >= 0);
        }
      }
    } catch (error) {
      problems.push(label + " " + String(error.message).slice(0, 120) + " " + error.stack?.split("\n")[1]?.trim());
    }
  }
  assert.deepEqual(problems, []);
});

check("Сборка экипирует единственное оружие волшебника только в копии и сохраняет запасное оружие друида снятым",async()=>{
  const base=catalog.heroes.get("wizard")
  const source=base.items.find(i=>i.type==="weapon")
  const initial=source.system.equipped
  for (const level of [1,20]) {
    const actor=await buildHero(catalog,{classId:"wizard",level})
    const staff=actor.items.find(i=>i.type==="weapon")
    assert.equal(staff.system.equipped,true)
    const changed={...actor,items:actor.items.map(i=>i.id===staff.id?{...i,system:{...i.system,equipped:false}}:i)}
    assert.ok(!Adapter.fromActor(changed,{team:"party"}).actions.some(a=>a.sourceId===staff.id))
    const druid=await buildHero(catalog,{classId:"druid",level})
    const stowed=druid.items.find(i=>i.type==="weapon" && i.system.equipped===false)
    assert.ok(stowed)
    assert.ok(!Adapter.fromActor(druid,{team:"party"}).actions.some(a=>a.sourceId===stowed.id))
  }
  assert.equal(source.system.equipped,initial)
})

check("autonomous spell turns use a legal first-tier class choice and keep the rest of its actions",async()=>{
  const {exerciseSpells}=await import("../tools/combat-spell-checks.mjs");
  const {srdSources,describeSrdItem}=await import("../scripts/srd/effects.mjs");
  const keys=["fire-bolt","bless","chain-lightning","power-word-kill","stoneskin","hunters-mark","divine-favor","shield"];
  const sources=srdSources.map(describeSrdItem).filter(s=>keys.includes(s.key) && s.type==="spell");
  const before=digest([...catalog.spells.values()]);
  const attempts=await exerciseSpells(catalog,[...catalog.spells.values()],sources);
  assert.equal(attempts.length,keys.length);
  for (const row of attempts) {
    assert.deepEqual(row.issues,[],row.key);
    if (row.slot==="reaction") {assert.equal(row.situational,undefined);continue;}
    const ai=row.situational;
    assert.ok(ai?.alternatives>0,row.key);
    assert.ok(catalog.lists.get(ai.classId).some(item=>item.system.identifier===row.key));
    assert.equal(ai.level,["paladin","ranger"].includes(ai.classId)?Math.max(2,row.level*4-3):Math.max(1,row.level*2-1));
    assert.equal(ai.itemSource,row.uuid);
    assert.deepEqual(ai.issues,[]);
    assert.equal(ai.costVerified,true);
  }
  assert.equal(digest([...catalog.spells.values()]),before);
});

check("level-20 wizard with the entire preset avoids costly overkill and spends the right slot",async()=>{
  const {testEncounter}=await import("../tools/combat-spell-checks.mjs");
  const hero=await buildHero(catalog,{classId:"wizard",level:20});
  const before=digest(hero.items);
  for(const [hp,key] of [[6,"magic-missile"],[20,"fire-bolt"],[95,"power-word-kill"]]){
    const a=Adapter.fromActor(hero,{team:"party",trial:true});
    const ctx=testEncounter(a,a.actions[0],"");
    const {sim,state,actor,target,ally}=ctx;
    actor.currentHP=actor.maxHP;
    ally.currentHP=ally.maxHP;
    target.maxHP=160;
    target.currentHP=hp;
    const action=sim.chooseAction(state,actor);
    assert.equal(action.srd?.key,key,String(hp));
    const ninth=actor.spellSlots[9].value,eighth=actor.spellSlots[8].value;
    assert.ok(sim.resolveTurnAction(state,actor,action,ctx.roller,ctx.roundStats));
    assert.equal(actor.spellSlots[8].value,eighth);
    assert.equal(actor.spellSlots[9].value,ninth-Number(hp===95));
  }
  assert.equal(digest(hero.items),before);
});

check("a tiefling may also learn Darkness as a sorcerer and cast each version with its own cost",async()=>{
    const uuid=catalog.spells.get("darkness")._stats.compendiumSource
    const opts={classId:"sorcerer",level:5,choices:{"known-3":uuid}}
    const choice=heroChoices(catalog,opts).find(d=>d.id==="known-3")
    assert.ok(choice.options.some(o=>o.id===uuid))
    assert.equal(choice.value,uuid)
    const actor=await buildHero(catalog,opts)
    const variants=actor.items.filter(i=>i._stats?.compendiumSource===uuid)
    assert.equal(variants.length,2)
    assert.equal(new Set(actor.items.map(i=>i.id)).size,actor.items.length)
    const race=variants.find(i=>i.system.method==="innate")
    const learned=variants.find(i=>i.system.method==="spell")
    assert.equal(race.system.sourceItem,"race:tiefling")
    assert.equal(learned.system.sourceItem,"class:sorcerer")
    assert.match(learned.id,/^[A-Za-z0-9]{16}$/)
    assert.notEqual(learned.id,race.id)
    assert.ok(race.flags.dnd5e.advancementOrigin)
    assert.ok(!learned.flags?.dnd5e?.advancementOrigin)
    const hero=Adapter.fromActor(actor,{team:"party"})
    const uses=hero.actions.filter(a=>a.srd?.key==="darkness" && !a.srd.metamagic)
    assert.equal(uses.length,2)
    const free=uses.find(a=>a.sourceId===race.id),paid=uses.find(a=>a.sourceId===learned.id)
    const sim=new EncounterSimulator({combatants:[hero]})
    const initial=hero.spellSlots[2].value
    sim.consumeAction(hero,free)
    assert.equal(hero.spellSlots[2].value,initial)
    assert.equal(sim.isActionAvailable(free,sim.options,hero),false)
    assert.equal(sim.isActionAvailable(paid,sim.options,hero),true)
    sim.consumeAction(hero,paid)
    assert.equal(hero.spellSlots[2].value,initial-1)
    assert.equal(hero.pools[free.costs[0].key],0)
})

check("common loadouts reserve free hands for the monk and respect the shield on clerics and fighters",()=>{
  const samples=rows.filter(r=>["cleric","fighter","monk"].includes(r.classId));
  assert.equal(samples.length,6);
  for (const {hero,classId,level,label} of samples) {
    const sim=new EncounterSimulator({combatants:[hero]});
    if (classId==="monk") {
      assert.ok(hero.srd.heldObjects.some(o=>o.name===(level===5?"Dart +1":"Dart +3")),label);
      assert.equal(hero.srd.handsFull,false,label);
      assert.ok(hero.srd.features["deflect-attacks"],label);
    } else {
      assert.equal(hero.srd.carriesShield,true,label);
      const two=hero.actions.find(a=>a.tags.includes("twoHanded"));
      assert.ok(two,label);
      assert.ok(!sim.isActionAvailable(two,sim.options,hero),label);
      assert.ok(hero.actions.some(a=>a.type==="attack" && a.tags.includes("melee") && sim.isActionAvailable(a,sim.options,hero)),label);
    }
  }
});

check("real ranger and prepared druid can choose and keep a summon ahead of an optional bonus spell",async()=>{
    const {captureScene}=await import("../scripts/scene/scene.mjs")
    const {opponent}=await import("../tools/combat-origin-context.mjs")
    const {validResult,expectedParticipants}=await import("../scripts/combat/run-result.mjs")
    for(const [classId,level] of [["ranger",17],["druid",9]]){
        // Preserve the original summon-vs-Mark decision without improving the ranger's bow.
        const options={classId,level,choices:{weaponKit:"starting"}}
        if (classId==="druid") {
            const choice=heroChoices(catalog,options).find(d=>d.id==="prepared-0")
            options.choices["prepared-0"]=choice.options.find(o=>catalog.get(o.id).system.identifier==="conjure-animals").id
        }
        const doc=await buildHero(catalog,options)
        const hero=Adapter.fromActor(doc,{team:"party",source:{position:{x:1,y:4}}})
        const target=opponent("opponent",9,4)
        target.start=true
        const action=hero.actions.find(a=>a.srd?.key==="conjure-animals")
        assert.ok(action && action.sourceUuid.includes(".Item."))
        const scene=captureScene({id:"real",width:1500,height:1100,grid:{type:1,size:100,distance:5,units:"ft"},
            environment:{globalLight:{enabled:true,bright:true}}})
        const before=digest({scene,hero,doc})
        const sim=new EncounterSimulator({combatants:[hero,target],scene,options:{seed:"actual",maxRounds:4,
            useInitiative:false,useTacticalVariance:false}})
        const expected=expectedParticipants(sim)
        for (let i=0;i<3;i++) {
            const run=sim.runOnce(i)
            assert.ok(run.summons?.length,classId+" "+JSON.stringify(run.party[0].actionUses))
            assert.equal(run.party[0].resourceUses["Ячейка 3 ур."],1)
            assert.ok(run.summons.some(t=>t.damageDealt>0 && t.turns>0))
            assert.ok(run.summons.some(t=>!t.dead))
            assert.ok(!run.party[0].actionUses["Hunter's Mark"])
            assert.ok(validResult(run,4,expected))
        }
        assert.equal(digest({scene,hero,doc}),before)
        target.currentHP=target.maxHP=2
        const weak=new EncounterSimulator({combatants:[hero,target],scene,options:{seed:"small",maxRounds:2,
            useInitiative:false,useTacticalVariance:false}}).runOnce()
        assert.equal(weak.summons,undefined)
    }
})

check("real SRD druids can keep an emergency form for a full round without casting on a merged club",async()=>{
    const {opponent}=await import("../tools/combat-origin-context.mjs")
    const {validResult,expectedParticipants}=await import("../scripts/combat/run-result.mjs")
    for(const level of [2,4,8,18,20]) {
        const doc=await buildHero(catalog,{classId:"druid",level})
        const hero=Adapter.fromActor(doc,{team:"party",source:{position:{x:2,y:1}}})
        hero.currentHP=Math.max(1,Math.round(hero.maxHP/5))
        const enemy=opponent("test",7,1)
        enemy.start=true
        const before=digest({hero,doc})
        const sim=new EncounterSimulator({combatants:[hero,enemy],options:{maxRounds:2,seed:"forms",
            useInitiative:false,useTacticalVariance:false,showDebugRun:true}})
        const expected=expectedParticipants(sim)
        const run=sim.runOnce(0),uses=run.party[0].actionUses
        assert.ok(run.events.some(e=>e.type==="transform"),level+" "+JSON.stringify(uses))
        assert.ok(!uses.Shillelagh,level+" "+JSON.stringify(uses))
        assert.equal(uses["Wild Shape"],1)
        if (level>=4 && level<18) assert.ok(uses.Multiattack>0)
        assert.ok(validResult(run,2,expected))
        assert.equal(digest({hero,doc}),before)
    }
})

check("real healthy druid and ranger reach the last known room before a preparatory buff without blocking an emergency heal",async()=>{
    const {testEncounter}=await import("../tools/combat-spell-checks.mjs")
    const {observeChoice}=await import("../tools/combat-observations.mjs")
    for (const [classId,level,weaponKit] of [["druid",9,"level"],["ranger",19,"starting"],["ranger",19,"level"]]) {
        const doc=await buildHero(catalog,{classId,level,choices:{weaponKit}})
        const before=digest(doc.items)
        for (const urgent of classId==="druid" ? [true,false] : [false]) {
            const actor=Adapter.fromActor(doc,{team:"party"})
            const action=actor.actions.find(a=>a.srd?.key==="tree-stride")
            assert.ok(action)
            const ctx=testEncounter(actor,action,"tree-stride")
            if (!urgent) {
                actor.currentHP=actor.maxHP
                ctx.ally.currentHP=ctx.ally.maxHP
            }
            ctx.target.maxHP=ctx.target.currentHP=250
            const slots=actor.spellSlots[5].value
            let scans=0
            const w=ctx.state.world,p=w.placement
            w.placement=(...args)=>{if(args[0]===actor)++scans;return p(...args)}
            const r=observeChoice(ctx,[action])
            assert.deepEqual(r.issues,[])
            assert.ok(r.costVerified)
            assert.equal(r.selected,!urgent,JSON.stringify([classId,r.decisions]))
            if (urgent) {
                assert.ok(r.decisions.some(x=>x.key==="healing-word"))
                assert.equal(actor.spellSlots[5].value,slots)
            } else {
                assert.ok(actor.position.x>=11 && actor.position.x<=13)
                assert.equal(actor.spellSlots[5].value,slots-1)
                assert.equal(actor.movementSpent,10)
                assert.ok(scans<=2,String(scans))
                assert.deepEqual(r.decisions.filter(d=>d.kind==="spell").map(d=>d.key),["tree-stride"])
            }
        }
        assert.equal(digest(doc.items),before)
    }
})

check("real wizard chooses the hand beyond cone range, without forcing its selection up close",async()=>{
    const {testEncounter}=await import("../tools/combat-spell-checks.mjs")
    const {observeChoice,prepareContest}=await import("../tools/combat-observations.mjs")
    const uuid="Compendium.dnd5e.spells.Item.a2KJHCIbY5Mi4Dmn"
    const opts={classId:"wizard",level:9,choices:{"prepared-0":uuid}}
    const book=heroChoices(catalog,opts).find(d=>d.id.startsWith("known-") && d.options.some(o=>o.id===uuid))
    assert.ok(book)
    opts.choices[book.id]=uuid
    const doc=await buildHero(catalog,opts)
    const before=digest(doc.items)
    for(const x of [3,15,22]){
        const actor=Adapter.fromActor(doc,{team:"party",trial:true})
        const action=actor.actions.find(a=>a.srd?.key==="arcane-hand")
        assert.equal(action?.srd.handSource,"Compendium.dnd5e.monsters.Actor.iHj5Tkm6HRgXuaWP")
        const c=testEncounter(actor,action,"arcane-hand")
        prepareContest(c)
        c.target.position.x=x
        const slots=actor.spellSlots[5].value
        const outcome=observeChoice(c,[action])
        assert.equal(outcome.selected,x!==3)
        assert.ok(outcome.alternatives>=10 && outcome.costVerified)
        assert.deepEqual(outcome.issues,[])
        assert.equal(actor.spellSlots[5].value,slots-1)
        if (x===3) assert.equal(outcome.decisions[0].key,"cone-of-cold")
        else {
            assert.equal(c.state.srdHands.size,1)
            assert.ok(c.state.events.some(e=>e.type==="spellPosition" && e.mode==="fist" && e.hp===actor.maxHP))
        }
    }
    assert.equal(digest(doc.items),before)
})

for(const resistance of [false,true]) check("a level-five bard chooses against mixed immunities with the full action menu, thunder resistance "+resistance,async()=>{
  const {testEncounter}=await import("../tools/combat-spell-checks.mjs")
  const {observeChoice,prepareContest}=await import("../tools/combat-observations.mjs")
  const {fighter}=await import("./srd/duel.mjs")
  const {attachWorld}=await import("../scripts/combat/scene-combat.mjs")
  const key="hypnotic-pattern"
  const opts={classId:"bard",level:5,choices:{}}
  const spell=catalog.lists.get("bard").find(s=>s.system.identifier===key)
  const uuid="Compendium.dnd5e.spells.Item."+spell._id
  const pick=heroChoices(catalog,opts).find(c=>c.id.startsWith("known-") && c.options.some(o=>o.id===uuid))
  opts.choices[pick.id]=uuid
  const doc=await buildHero(catalog,opts)
  const before=digest(doc)
  const actor=Adapter.fromActor(doc,{team:"party",trial:true})
  const action=actor.actions.find(a=>a.srd?.key===key)
  const {currentHP,AC}=actor
  const c=testEncounter(actor,action,key)
  Object.assign(actor,{currentHP,AC})
  prepareContest(c)
  c.state.options.useTacticalVariance=false
  c.state.combatants.splice(c.state.combatants.indexOf(c.target),1)
  const foes=Array.from({length:7},(_,i)=>{
    const t=fighter("foe"+i,"enemy",[],{position:{x:i<4?7:18,y:i<4?6+i:3+i},saveBonuses:{wis:0}})
    if(i<4) t.conditionImmunities.push("charmed")
    if(resistance) t.resistances.push("thunder")
    t.engaged=true
    c.state.combatants.push(t)
    attachWorld(c.state,t)
    return t
  })
  c.state.world.setTokens(c.state.combatants)
  const slots=[actor.spellSlots[2].value,actor.spellSlots[3].value]
  const observed=observeChoice(c,[action])
  assert.ok(observed.costVerified && observed.alternatives>2,JSON.stringify(observed.decisions))
  assert.equal(observed.selected,resistance)
  assert.equal(actor.spellSlots[2].value,slots[0]-Number(!resistance))
  assert.equal(actor.spellSlots[3].value,slots[1]-Number(resistance))
  const affected=foes.map(t=>!!t.srdEffects?.some(e=>e.key===key))
  if(resistance) {
    assert.deepEqual(affected,[false,false,false,false,true,true,true])
    assert.ok(foes.every(t=>t.currentHP===t.maxHP))
  } else {
    assert.ok(observed.decisions.some(d=>d.key==="shatter" && d.slot===2))
    assert.ok(!affected.some(Boolean))
    assert.equal(foes.filter(t=>t.currentHP<t.maxHP).length,3)
  }
  assert.equal(digest(doc),before)
})

check("Доступная помощь на полном ходу героев пятого уровня сохраняет исходные сборки",()=>{
  const scene=captureScene({id:"rescue",width:2300,height:1300,grid:{type:1,size:100,distance:5,units:"ft"},
    levels:[{id:"base",elevation:{bottom:0,top:90}}],environment:{globalLight:{enabled:true,bright:true}}})
  const position=(x,y=2)=>({x,y,levelId:"base",elevation:0})
  for(const classId of ["cleric","bard","druid","paladin","ranger"]){
    const {actor:doc,start}=rows.find(r=>r.classId===classId && r.level===5)
    const actor=Adapter.fromActor(doc,{team:"party",source:{position:position(1)}})
    const x=["paladin","ranger"].includes(classId)?6:14
    const victim=fighter("victim","party",[],{position:position(x)})
    const foe=fighter("foe","enemy",[],{position:position(2,8)})
    foe.start=true
    Object.assign(victim,{currentHP:0,lifeState:"unstable",deathFailures:2})
    victim.conditions.push({id:"unconscious"})
    const combatants=[actor,victim,foe]
    const sim=new EncounterSimulator({combatants,options:{showDebugRun:true,useDeathSaves:true}})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.4})
    state.round=state.srdTurn=1
    startEncounter(sim,state,scene)
    const roller=state.roller=new DiceRoller(()=>.4)
    assert.ok(sim.playTurn(state,actor,roller,sim.createRoundStats(state)))
    assert.ok(victim.currentHP>0,classId)
    assert.equal(victim.lifeState,"active",classId)
    assert.equal(victim.deathFailures,0,classId)
    const emitted=state.events.filter(e=>e.type==="action" && e.actorId===actor.id).map(e=>e.name??e.action)
    const paid=Object.entries(actor.actionUses).flatMap(([name,n])=>Array(n).fill(name))
    assert.deepEqual(emitted.sort(),paid.sort(),classId)
    // The bard can spend remaining movement on a melee attack after Healing Word.
    const help=state.events.find(e=>e.type==="heal" && e.targetId===victim.id)
    assert.equal(help?.position.x,classId==="paladin"?1:classId==="ranger"?5:2,classId)
    assert.ok(actor.movementSpent<=actor.speed,classId)
    assert.ok(!actor.actionUses.Dash)
    assert.equal(digest(doc),start)
  }
})

check("Скрытая атака зависит от категории предмета и фехтовального свойства, а не самого броска",async()=>{
  const {actor:doc,start}=rows.find(r=>r.classId==="rogue" && r.level===5)
  const {items}=await readPacks(["items"])
  const make=key=>{
    const item=structuredClone(items.find(i=>i.system.identifier===key))
    item.id=item._id
    Object.assign(item.system,{equipped:true,quantity:8,proficient:1})
    return item
  }
  for(const key of ["handaxe","javelin","spear","light-hammer","dagger","dart","shortbow","sling","explicit"]) {
    const source=make(key==="explicit"?"javelin":key)
    const eligible=["dagger","dart","shortbow","sling"].includes(key)
    if (key==="explicit") Object.values(source.system.activities)[0].attack.type.value="ranged"
    source.name="Предмет"
    const dagger=eligible?null:make("dagger")
    const supplied=[source,make("sling-bullet"),...(dagger?[dagger]:[])]
    const original=digest(supplied)
    const actor=Adapter.fromActor({...doc,items:[...doc.items.filter(i=>i.type!=="weapon"),...supplied]},
      {team:"party",source:{position:{x:1,y:1}}})
    const ally=fighter("helper","party",[],{position:{x:4,y:2}})
    const target=fighter("target","enemy",[],{position:{x:4,y:1}})
    const combatants=[actor,ally,target]
    const sim=new EncounterSimulator({combatants})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.65})
    state.round=state.srdTurn=1
    const roller=state.roller=new DiceRoller(()=>.65)
    const stats=sim.createRoundStats(state)
    const ranged=item=>actor.actions.find(a=>a.sourceId===item.id && a.tags.includes("ranged"))
    const action=ranged(source)
    assert.ok(action && sim.isActionAvailable(action,state.options,actor),key)
    const pool=action.srd?.ammunition?.[0]?.key
    const quantity=actor.pools[pool]
    const strike=(a,face=18)=>{
      const before=target.currentHP
      roller.d20Result=()=>({value:face,rolls:[face],mode:"normal"})
      sim.resolveAttackDamage(state,actor,target,a,roller,stats,a.attacks[0])
      return before-target.currentHP
    }
    assert.equal(strike(action,1),0)
    assert.ok(!actor.turnRiderUses["sneak-attack"])
    const base=roller.roll(action.attacks[0].damageFormula)
    assert.equal(strike(action),base+(eligible?12:0),key)
    assert.equal(!!actor.turnRiderUses["sneak-attack"],eligible,key)
    if(pool) assert.equal(actor.pools[pool],quantity-2,key)
    if(dagger) assert.equal(strike(ranged(dagger)),18,key)
    assert.equal(strike(action),base,key)
    state.srdTurn++
    const usable=dagger?ranged(dagger):action
    assert.equal(strike(usable,20),roller.roll(usable.attacks[0].damageFormula,{critical:true})+24,key)
    if(key==="dagger"){
      state.srdTurn++
      target.position={x:2,y:1}
      ally.position={x:2,y:2}
      const hp=target.currentHP
      roller.d20Result=()=>({value:18,rolls:[18],mode:"normal"})
      sim.resolveOpportunityAttacks(state,target,target.position,{x:3,y:1},roller,stats)
      assert.ok(!actor.reactionAvailable)
      assert.equal(hp-target.currentHP,18)
    }
    assert.equal(digest(supplied),original)
  }
  assert.equal(digest(doc),start)
})

check("Промежуточный ход призыва друида не совмещается с бонусным заклинанием",async()=>{
  for (const level of [9,10]) {
    const doc=await buildHero(catalog,{classId:"druid",level})
    const before=digest(doc)
    const point=x=>({x,y:2,levelId:"base",elevation:0})
    const actor=Adapter.fromActor(doc,{team:"party",source:{position:point(1)}})
    const foe=fighter("foe","enemy",[],{position:point(16)})
    foe.start=true
    const scene=captureScene({id:"field",width:2300,height:1300,grid:{type:1,size:100,distance:5,units:"ft"},
      levels:[{id:"base",elevation:{bottom:0,top:90}}],environment:{globalLight:{enabled:true,bright:true}}})
    const combatants=[actor,foe]
    const sim=new EncounterSimulator({combatants,options:{showDebugRun:true,maxRounds:12,useDeathSaves:true,useTacticalVariance:false}})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.4})
    state.round=state.srdTurn=1
    startEncounter(sim,state,scene)
    const slot=actor.spellSlots[5].value
    const roller=state.roller=new DiceRoller(()=>.4)
    assert.ok(sim.playTurn(state,actor,roller,sim.createRoundStats(state)))
    assert.equal(actor.srdCasting?.progress,1)
    assert.equal(actor.spellSlots[5].value,slot)
    assert.equal(actor.resourcesUsed,0)
    const used=state.events.filter(e=>e.type==="action" && e.actorId===actor.id)
    assert.deepEqual(used.map(e=>actor.actions.find(a=>a.id===e.actionId)?.srd?.key),["conjure-elemental"])
    assert.equal(digest(doc),before)
  }
})

check("Обычные дуэли с ветераном обходятся без холостых изгнаний и контрочарований",async()=>{
  const {monster}=await import("./srd/monster-fixture.mjs")
  for(const [classId,level,action] of [["wizard",11,"Banishment"],["sorcerer",9,"Banishment"],["bard",9,"Countercharm"]]) {
    const doc=await buildHero(catalog,{classId,level})
    const position=x=>({x,y:3,levelId:"base",elevation:0})
    const unit=(d,x,id)=>Object.assign(d,{position:position(x),id,baseId:id,tokenId:id,start:true,name:id})
    const hero=unit(Adapter.fromActor(doc,{team:"party",source:{position:position(2)}}),2,classId)
    const near=classId!=="sorcerer"
    const foe=unit(await monster("Veteran"),near?3:16,"Veteran1")
    const scene=captureScene({id:"guards",width:2400,height:1200,grid:{type:1,size:100,distance:5,units:"ft"},
      levels:[{id:"base",elevation:{bottom:0,top:80}}],environment:{globalLight:{enabled:true,bright:true}}})
    const seed="short:"+classId+"/"+level+"/"+(near?"close":"line")
    const combatants=[hero,foe]
    const original=digest(combatants)
    const options={seed,showDebugRun:true,useDeathSaves:true,maxRounds:30}
    const sim=new EncounterSimulator({combatants,scene,options})
    const result=sim.runOnce(2)
    assert.ok(hero.actions.some(a=>a.srd?.key===action.toLowerCase()),classId)
    assert.equal(result.party[0].actionUses[action]??0,0,classId)
    assert.ok(!result.timeout,classId)
    assert.deepEqual(sim.runOnce(2),result)
    assert.equal(digest(combatants),original)
  }
})

async function warlockGroup(weaponKit="level") {
  const {monster}=await import("./srd/monster-fixture.mjs")
  const pos=(x,i)=>({x,y:[1,4,7,10][i],levelId:"base",elevation:0})
  const unit=(data,id,position)=>Object.assign(data,{name:id,id,baseId:id,tokenId:id,start:true,position})
  const combatants=[]
  for(const [i,classId] of ["paladin","monk","ranger","warlock"].entries()) {
    const hero=await buildHero(catalog,{classId,level:10,choices:{weaponKit}})
    combatants.push(unit(Adapter.fromActor(hero,{team:"party",source:{position:pos(2,i)}}),classId,pos(2,i)))
  }
  for(const [i,name] of ["Knight","Troll","Priest","Gladiator"].entries())
    combatants.push(unit(await monster(name),name+i,pos(11,i)))
  const wall=(id,y,z)=>({id,c:[700,y,700,z],move:20,sight:20,sound:20,light:20})
  const walls=[wall("w1",0,300),{...wall("g",300,500),door:1,ds:0},wall("w2",500,1200)]
  const scene=captureScene({id:"guards",width:2400,height:1200,walls,grid:{type:1,size:100,distance:5,units:"ft"},
    levels:[{id:"base",elevation:{bottom:0,top:80}}],environment:{globalLight:{enabled:true,bright:true}}})
  const options={seed:"four:10/2/door",showDebugRun:true,useDeathSaves:true,maxRounds:30}
  const before=digest({scene,combatants})
  const sim=new EncounterSimulator({scene,combatants,options})
  return {sim,combatants,scene,before,pos}
}

check("Колдун 10-го уровня в группе сражается через дверь и не застревает в цикле регенерации",async()=>{
  const {sim,combatants,scene,before}=await warlockGroup("starting")
  for(const index of [2,3,16,19,21,22,44,118]) {
    const result=sim.runOnce(index)
    assert.equal(result.winner,"party")
    assert.ok(!result.timeout)
    const warlock=result.party.find(d=>d.name==="warlock")
    const troll=result.enemies.find(d=>d.name==="Troll1")
    const touches=result.events.filter(e=>e.type==="action" && e.actorId===warlock.id &&
      e.name==="Chill Touch" && e.targetId===troll.id)
    const hits=result.events.filter(e=>e.type==="damage" && e.actorId===warlock.id && e.targetId===troll.id && e.amount>0)
    assert.ok(result.events.some(e=>e.type==="door" && e.open))
    if (index===2) {
      // The finish happens before the warlock needs Chill Touch.
      assert.deepEqual(touches,[])
      assert.ok(hits.some(e=>e.round===2))
      assert.ok(result.debugLog.some(l=>l.includes("Раунд 2: Troll1 погибает без регенерации")))
    } else if (index===22) {
      // A ground-level finish before Ascendant Step.
      assert.deepEqual(touches.map(e=>[e.round,e.position.elevation]),[[3,0]])
      assert.ok(hits.some(e=>e.round===3))
      assert.ok(result.debugLog.some(l=>l.includes("Раунд 3: Troll1 погибает без регенерации")))
    } else if (index===44) {
      // The paladin acts after the warlock. Its Bless forecast can no longer
      // count that turn. Keep the door interruption and the delayed hit.
      const events=result.events
      const cast=events.findIndex(e=>e.round===3 && e.type==="action" && e.actorId===warlock.id && e.name==="Eldritch Blast")
      const attack=events.findIndex(e=>e.round===3 && e.type==="action" && e.actorId==="paladin-0" && e.name.startsWith("Javelin"))
      assert.ok(cast>=0 && attack>cast)
      const closed=events.findIndex(e=>e.round===4 && e.type==="door" && e.actorId===troll.id && !e.open)
      const reopened=events.findIndex(e=>e.round===4 && e.type==="door" && e.actorId===warlock.id && e.open)
      assert.ok(closed>attack && reopened>closed)
      assert.deepEqual(touches.map(e=>[e.round,e.position.elevation]),[[5,40]])
      assert.ok(hits.some(e=>e.round===5))
      assert.ok(result.debugLog.some(l=>l.includes("Раунд 6: Troll1 погибает без регенерации")))
    } else if (index===118 || index===21) {
      const round=index===118 ? 4 : 3
      assert.deepEqual(touches.map(e=>[e.round,e.position.elevation]),[[round,index===118 ? 0 : 40]])
      assert.ok(hits.some(e=>e.round===round))
      if(index===118) assert.ok(result.debugLog.some(l=>l.includes("Раунд 5: Troll1 погибает без регенерации")))
    } else {
      // Keep two miss-then-hit turns (16, 19) and a first-try hit (3) from above.
      const strikes=touches.filter(e=>e.position.elevation>0)
      assert.ok(strikes.length>=2)
      assert.equal(hits.some(e=>e.round===strikes[0].round),index===3)
      assert.ok(hits.some(e=>e.round===strikes.at(-1).round))
    }
    assert.ok(result.debugLog.some(l=>l.includes("Troll1 погибает без регенерации")))
    assert.deepEqual(sim.runOnce(index),result)
    assert.equal(digest({scene,combatants}),before)
  }
})

check("Колдун 10-го уровня в группе после потери контакта возвращается на землю и идёт к проходу",async()=>{
  const {sim,combatants,scene,before,pos}=await warlockGroup()
  const team=sim.combatants.map(c=>c.cloneForRun())
  const caster=team.find(t=>t.name==="warlock")
  const guard=team.find(t=>t.name==="Troll1")
  team.find(t=>t.name==="monk").position=pos(2,3)
  caster.position=pos(2,1)
  guard.position=pos(7,1)
  const corridor=structuredClone(scene)
  corridor.walls.find(w=>w.id==="g").ds=1
  const state=new SimulationState({combatants:team,options:sim.options,rng:()=>.6})
  state.srdTurn=state.round=1
  const dice=state.roller=new DiceRoller(()=>.6)
  startEncounter(sim,state,corridor)
  const stats=sim.createRoundStats(state)
  const step=caster.actions.find(a=>a.srd?.origin==="ascendant-step")
  state.turn={actor:caster,roller:dice,roundStats:stats}
  takeTurnSight(sim,state,caster)
  assert.ok(caster.memory.has(guard.id))
  assert.ok(step)
  assert.ok(sim.resolveTurnAction(state,caster,step,dice,stats))
  assert.ok(caster.position.elevation>0 && !state.world.hasHandhold(caster))
  assert.ok(changeDoor(sim,state,guard,"g",false))
  assert.ok(!state.world.canSee(caster,guard))
  state.turn=null
  state.round++
  const health=caster.currentHP
  sim.runTurn(state,caster,dice,stats)
  const steps=state.events.filter(e=>e.type==="move" && e.actorId===caster.id)
  const rise=steps.findIndex(e=>e.position.elevation>0)
  assert.ok(rise>=0)
  assert.ok(steps.slice(rise+1).some(e=>e.position.elevation===0 && e.position.x>=6))
  assert.ok(state.log.some(l=>l.includes("спуск для поиска противника")))
  assert.equal(caster.currentHP,health)
  assert.equal(state.world.doors.get("g"),true)
  assert.ok(state.world.canSee(caster,guard))
  assert.equal(digest({scene,combatants}),before)
})

check("Паладин не расходует ячейку на собственное Убежище прямо перед Дополнительной атакой",async()=>{
  const {monster}=await import("./srd/monster-fixture.mjs")
  for (const level of [5,6,10]) {
    const pos=x=>({x,y:3,levelId:"base",elevation:0})
    const unit=(d,x,id)=>Object.assign(d,{position:pos(x),id,baseId:id,tokenId:id,start:true,name:id})
    const doc=await buildHero(catalog,{classId:"paladin",level})
    const hero=unit(Adapter.fromActor(doc,{team:"party",source:{position:pos(2)}}),2,"paladin")
    const enemy=level===5?"Orc":"Veteran"
    const foe=unit(await monster(enemy),3,enemy+"1")
    const scene=captureScene({id:"guards",width:2400,height:1200,grid:{type:1,size:100,distance:5,units:"ft"},
      levels:[{id:"base",elevation:{bottom:0,top:80}}],environment:{globalLight:{enabled:true,bright:true}}})
    const options={seed:"ward:"+level+"/brawl",showDebugRun:true,useDeathSaves:true,maxRounds:12}
    const sim=new EncounterSimulator({scene,combatants:[hero,foe],options})
    const r=sim.runOnce(2)
    const ward=hero.actions.find(a=>a.srd?.key==="sanctuary")
    const multi=hero.actions.filter(a=>a.type==="attack" && a.attacks.length>=2)
    const acts=r.events.filter(e=>e.type==="action" && e.actorId===r.party[0].id)
    assert.ok(ward && multi.length)
    assert.ok(acts.some(e=>multi.some(a=>a.id===e.actionId)))
    for(const [i,event] of acts.entries()) if(event.actionId===ward.id)
      assert.ok(!acts.slice(i+1).some(e=>e.round===event.round && multi.some(a=>a.id===e.actionId)),level+" / "+event.round)
    assert.deepEqual(sim.runOnce(2),r)
  }
})

check("tiered pregen weapons add their SRD bonus once to hits, normal damage and critical damage for all twelve classes", async () => {
  const roll = (part,critical=false) => new DiceRoller(()=>0.65).roll(part.damageFormula,{critical});
  const compare = (c,level,weaponKit) => buildHero(catalog,{classId:c,level,choices:{weaponKit}})
    .then(actor=>Adapter.fromActor(actor,{team:"party",trial:true}));
  for (const {id} of catalog.classes) {
    for (const [level,bonus] of [[2,0],[3,1],[6,2],[11,3],[20,3]]) {
      const a=await compare(id,level,"starting"),b=await compare(id,level,"level");
      const weapons=c=>c.actions.filter(x=>x.type==="attack" && x.tags.includes("weaponAttack"));
      const first=weapons(a),second=weapons(b),mark=id+" "+level;
      assert.deepEqual([b.AC,b.maxHP,b.proficiencyBonus],[a.AC,a.maxHP,a.proficiencyBonus],mark);
      assert.equal(first.length,second.length,mark);
      assert.ok(first.length>0,mark);
      const key=a=>[a.sourceId,a.actionSlot,a.tags.includes("ranged")].join("/");
      const upgraded=new Map(second.map(a=>[key(a),a]));
      assert.equal(upgraded.size,first.length,mark);
      for (const before of first) {
        const after=upgraded.get(key(before)),delta=before.tags.includes("unarmed")?0:bonus;
        const label=mark+" "+before.name;
        assert.ok(after,label);
        assert.equal(after.sourceId,before.sourceId,label);
        assert.equal(after.attackCount,before.attackCount,label);
        assert.equal(after.attackBonus,before.attackBonus+delta,label);
        assert.equal(after.tags.includes("magicWeapon"),!!delta || before.tags.includes("magicWeapon"),label);
        const expectedAmmo=before.srd?.ammunition?.map(row=>row.key===before.srd?.thrownPool ?
          {...row,label:after.sourceName} : row);
        assert.deepEqual([after.srd?.ammunition,after.srd?.thrownPool],[expectedAmmo,before.srd?.thrownPool],label);
        for (const [j,base] of before.attacks.entries()) {
          const part=after.attacks[j];
          assert.equal(part.attackBonus,base.attackBonus+delta,label);
          for (const crit of [true,false]) assert.equal(roll(part,crit),roll(base,crit)+delta,label);
        }
      }
      const spells=c=>c.actions.filter(a=>a.tags.includes("spell")).map(a=>[a.sourceId,a.attackBonus,a.saveDC,a.damageFormula]);
      assert.deepEqual(spells(b),spells(a),mark);
    }
  }
});

check("feature audit separates Archery from the bow and probes the unarmed strike with either kit",async()=>{
    const {exerciseFeatures}=await import("../tools/combat-feature-checks.mjs")
    const {testAttack}=await import("../tools/combat-feature-attacks.mjs")
    const failed=[]
    for(const weaponKit of ["starting","level"]) {
        const templates=new Map(),sources=[]
        for(const [classId,key] of [["fighter","archery"],["monk","empowered-strikes"],["warlock","pact-of-the-blade"]]) {
            const doc=await buildHero(catalog,{classId,level:20,choices:{weaponKit}})
            const item=doc.items.find(i=>i.type==="feat" && i.system.identifier===key)
            assert.ok(item,key)
            templates.set(classId,doc)
            sources.push({type:"feat",key,uuid:item._stats.compendiumSource,status:"passive"})
        }
        const audits=await exerciseFeatures(catalog,{},sources,templates)
        assert.equal(audits.length,3)
        for(const a of audits) if(!a.triggered || !a.observed.includes("attack") || a.issues.length)
            failed.push([weaponKit,a.key,a.issues])
        const template=templates.get("fighter")
        const actor=Adapter.fromActor(template)
        const thrown=actor.actions.find(a=>a.tags.includes("thrown") && a.tags.includes("ranged"))
        assert.ok(thrown)
        actor.actions=[thrown,...actor.actions.filter(a=>a!==thrown)]
        const longbow=template.items.find(i=>i.type==="weapon" && i.system.type.baseItem==="longbow")
        const bow=actor.actions.find(a=>a.sourceId===longbow.id)
        testAttack({actor,template,key:"archery"})
        assert.equal(bow.attacks[0].attackBonus,weaponKit==="level"?15:12)
        assert.ok(bow.attacks.length>1)
        bow.attacks.at(-1).attackBonus-=2
        assert.throws(()=>testAttack({actor,template,key:"archery"}),assert.AssertionError)
    }
    assert.deepEqual(failed,[])
})
