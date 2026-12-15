import test, { before } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CombatActionModel as Action, CombatantModel as Fighter, DiceRoller, EncounterSimulator, SimulationState } from "../../scripts/combat-simulator.mjs";
import { detach } from "../../scripts/srd/core.mjs";
import { FoundryActorAdapter as Adapter } from "../../scripts/foundry-actor-adapter.mjs";
import { packDirectory, readPacks } from "../heroes/srd-fixture.mjs";

let applyEquipment, equipmentEvent, castEquipment, equipmentDamageRoll;
before(async () => {
  const url = new URL("../../scripts/srd/equipment.mjs", import.meta.url);
  assert.ok(existsSync(url), "Нет обработчика правил экипировки");
  ({ applyEquipment, equipmentEvent, castEquipment, equipmentDamageRoll } = await import(url));
});

function weapon(id, { baseItem = id, ranged = false, two = false, light = false, quantity = 1, ...rest } = {}) {
  return { id, name: id, type: "weapon", system: { identifier: id, quantity, equipped: true,
    type: { baseItem, value: ranged ? "martialR" : "simpleM" },
    properties: [two && "two", light && "lgt"].filter(Boolean), ...rest } };
}
function setup(features, items = [], { duplicate = 1, bonus = {}, equippedArmor = false } = {}) {
  const known = new Map(features.map(id => [id, { id, system: { identifier: id } }]));
  const mods = { str: 2, dex: 3, wis: 5, cha: 4 };
  const actions = items.filter(i => i.type === "weapon").map(i => {
    const ranged = i.system.type.value.endsWith("R");
    const n = ranged ? mods.dex : mods.str;
    const extra = Number((ranged ? bonus.rwak?.attack : bonus.mwak?.attack) || 0);
    const damage = Number(bonus.mwak?.damage || 0);
    const tags = ["weaponAttack", ranged ? "ranged" : "melee", ranged ? "rwak" : "mwak"];
    const part = { sourceId: i.id, tags, attackBonus: 5 + n + extra,
      damageFormula: "1d6+" + (n + damage), damageType: "bludgeoning" };
    return new Action({ ...part, type: "attack", id: i.id, name: i.name,
      attacks: Array.from({ length: duplicate }, () => ({ ...part })) });
  });
  const attrs = { ac: { value: 15 }, prof: 5 };
  const doc = { items, system: { attributes: attrs, bonuses: bonus, traits: { dr: { bypasses: ["mgc"] } } } };
  if (equippedArmor) doc.items.push({ type: "equipment", system: { equipped: true, type: { value: "light" } } });
  const actor = new Fighter({ id: "hero", team: "party", maxHP: 60, AC: 15, abilityMods: mods,
    proficiencyBonus: 5, position: { x: 1, y: 1 }, actions, srd: { mod: 5, features: Object.fromEntries(features.map(id => [id, true])) } });
  const target = new Fighter({ id: "enemy", team: "enemy", maxHP: 60, position: { x: 2, y: 1 } });
  const sim = new EncounterSimulator({ combatants: [actor, target], options: { showDebugRun: true } });
  const state = new SimulationState({ combatants: [actor, target], options: sim.options, rng: () => 0.5 });
  state.round = 1;
  applyEquipment(actor, doc, known, Action);
  const ctx = { actor, state, sim, roller: new DiceRoller(() => 0.5), roundStats: sim.createRoundStats(state) };
  return { actor, doc, target, ctx };
}


test("2014 silver and adamantine bypass only the indicated physical traits, independently of magic",()=>{
  const npc=Adapter.fromActor({id:"n",name:"Спектр",type:"npc",items:[],system:{
    attributes:{hp:{max:30,value:30}},
    traits:{dr:{value:["bludgeoning","acid"],bypasses:["sil"]},di:{value:["piercing"],bypasses:new Set(["ada"])}}}
  },{team:"enemy"});
  const {actor,ctx}=setup([],[
    weapon("silver",{properties:["sil"]}),weapon("adamant",{properties:["ada"]}),weapon("ordinary"),weapon("magic",{properties:["mgc"]})
  ]);
  const {sim,state,roller}=ctx;
  const roll=a=>sim.finalizeRolledTypedDamage(state,npc,sim.rollDamageParts(roller,{
    damageParts:["bludgeoning","acid","piercing"].map(type=>({formula:"8",type}))
  },a)).total;
  assert.deepEqual(actor.actions.map(roll),[12,16,8,8]);
});

test("Боевые стили учитывают подготовленные эффекты один раз и только для нужных атак", () => {
  const styles = ["archery", "dueling", "defense"];
  const { actor } = setup(styles, [weapon("a"), weapon("b", { ranged: true })], { equippedArmor: true });
  assert.equal(actor.AC, 16);
  assert.equal(actor.actions[1].attacks[0].attackBonus, 10);
  assert.equal(actor.actions[0].averageDamage, 7.5);
  const prepared = setup(["archery", "dueling"], [weapon("a"), weapon("b", { ranged: true })],
    { bonus: { rwak: { attack: "+2" }, mwak: { damage: "+2" } } });
  assert.equal(prepared.actor.actions[1].attacks[0].attackBonus, 10);
  assert.equal(prepared.actor.actions[0].averageDamage, 7.5);
  const invalid = setup(["dueling", "defense"], [weapon("a", { two: true })]);
  assert.equal(invalid.actor.actions[0].averageDamage, 5.5);
  assert.equal(invalid.actor.AC, 15);
});

test("Переброс 1 или 2 применяется к исходным костям по одному разу, включая критические", () => {
  const { actor } = setup(["great-weapon-fighting"], [weapon("a", { two: true }), weapon("b")]);
  assert.ok(actor.actions[0].tags.includes("rerollWeaponDice"));
  assert.ok(!actor.actions[1].tags.includes("rerollWeaponDice"));
  const values = [1, 2, 2, 6, 3, 4];
  assert.equal(equipmentDamageRoll({ die: () => values.shift() }, "2d6+3", true), 18);
  assert.equal(values.length, 0);
});

test("Универсальное свойство требует режима двух рук, а уже активная Защита требует доспех", () => {
  const staff = weapon("quarterstaff", { properties: ["ver"] });
  const one = setup(["great-weapon-fighting"], [staff]);
  assert.ok(!one.actor.actions[0].tags.includes("rerollWeaponDice"));
  staff.flags = { dnd5e: { last: { main: { attackMode: "twoHanded" } } } };
  const both = setup(["great-weapon-fighting"], [staff]);
  assert.ok(both.actor.actions[0].tags.includes("rerollWeaponDice"));
  const shield = { type: "equipment", system: { equipped: true, type: { value: "shield" } } };
  const blocked = setup(["great-weapon-fighting"], [staff, shield]);
  assert.ok(!blocked.actor.actions[0].tags.includes("rerollWeaponDice"));
  const applied = new Map([["defense", { effects: [{ transfer: true, system: {
    changes: [{ key: "system.attributes.ac.bonus", value: "+1" }]
  } }] }]]);
  applyEquipment(one.actor, one.doc, applied, Action);
  assert.equal(one.actor.AC, 14);
});

test("Атака второй рукой требует пары лёгких предметов и бонусного действия, стиль добавляет модификатор", () => {
  const light = () => [weapon("a", { light: true }), weapon("b", { light: true })];
  for (const style of [false, true]) {
    const { actor, ctx } = setup(style ? ["two-weapon-fighting"] : [], light(), { duplicate: 2 });
    const bonus = actor.actions.find(a => a.tags.includes("offhand"));
    assert.equal(bonus.actionSlot, "bonus");
    assert.equal(bonus.attacks.length, 1);
    assert.equal(bonus.averageDamage, style ? 5.5 : 3.5);
    assert.ok(actor.actions.some(a => a.tags.includes("lightMain")));
    actor.srdOffhandReady = true;
    equipmentEvent(ctx, "start", {});
    assert.equal(actor.srdOffhandReady, false);
  }
  const lone = setup(["two-weapon-fighting"], [weapon("a", { light: true })]);
  assert.equal(lone.actor.actions.length, 1);
});

test("Оружие договора даёт только одну дополнительную атаку, некротический урон привязан к нему", () => {
  const list = ["pact-of-the-blade", "lifedrinker", "thirsting-blade"];
  for (const duplicate of [1, 2]) {
    const { actor, ctx, target } = setup(list, [weapon("a"), weapon("b", { ranged: true })], { duplicate });
    const [blade, other] = actor.actions;
    assert.ok(blade.tags.includes("magicWeapon"));
    assert.equal(blade.attacks.length, 2);
    assert.equal(other.attacks.length, duplicate);
    assert.deepEqual(equipmentEvent(ctx, "attack", { target, action: blade }), [{ type: "necrotic", formula: "4" }]);
    assert.deepEqual(equipmentEvent(ctx, "attack", { target, action: other }), []);
  }
});

test("Улучшенная кара, магические удары и иммунитеты не теряются при импорте", () => {
  const { actor, ctx, target } = setup(["radiant-strikes", "empowered-strikes"],
    [weapon("a"), weapon("unarmed-strike"), weapon("b", { ranged: true })]);
  assert.ok(actor.srd.magicBypass.dr);
  assert.ok(actor.actions[1].tags.includes("magicWeapon"));
  assert.ok(!actor.actions[0].tags.includes("magicWeapon"));
  assert.deepEqual(equipmentEvent(ctx, "attack", { target, action: actor.actions[0] }), [{ type: "radiant", formula: "1d8" }]);
  assert.deepEqual(equipmentEvent(ctx, "attack", { target, action: actor.actions[2] }), []);
  const hit = actor.actions[0].attacks[0];
  hit.damageParts.push({ type: "radiant", formula: "1d8" });
  assert.deepEqual(equipmentEvent(ctx, "attack", { target, action: actor.actions[0], attackPart: hit }), []);
});

test("Дубинка изменяет подходящую атаку на время эффекта и восстанавливает её без изменения предметов", () => {
  const { actor, ctx, doc } = setup(["shillelagh"], [weapon("quarterstaff"), weapon("b")]);
  const sources = structuredClone(doc);
  const before = actor.actions[0];
  ctx.action = new Action({ type: "srd", srd: { key: "shillelagh" }, tags: ["spell"] });
  castEquipment(ctx, [actor]);
  assert.equal(actor.actions[0].attacks[0].attackBonus, 10);
  assert.equal(actor.actions[0].averageDamage, 9.5);
  assert.ok(actor.actions[0].tags.includes("magicWeapon"));
  assert.equal(actor.actions[1].averageDamage, 5.5);
  detach(ctx, actor.srdEffects.find(e => e.key === "shillelagh"));
  assert.equal(actor.actions[0], before);
  assert.deepEqual(doc, sources);
});

test("Борец получает преимущество только при своём захвате и прижимает обе стороны до разрыва", () => {
  const { actor, target, ctx } = setup(["grappler"], [weapon("a")]);
  const mode = {};
  const args = { target, action: actor.actions[0], mode };
  target.conditions.push({ id: "grappled", sourceCombatantId: "other" });
  equipmentEvent(ctx, "attackMode", args);
  assert.ok(!mode.advantage);
  target.conditions[0].sourceCombatantId = actor.id;
  equipmentEvent(ctx, "attackMode", args);
  assert.equal(mode.advantage, true);
  ctx.action = new Action({ type: "srd", srd: { key: "grappler" } });
  castEquipment(ctx, [target]);
  for (const f of [actor, target]) assert.ok(f.conditions.some(c => c.id === "restrained"));
  target.conditions = target.conditions.filter(c => c.id !== "grappled");
  equipmentEvent(ctx, "end", {});
  for (const f of [actor, target]) assert.ok(!f.conditions.some(c => c.id === "restrained"));
});

test("Движок перебрасывает только первую часть атаки и не меняет независимые добавки", () => {
  const { actor, ctx } = setup(["great-weapon-fighting"], [weapon("a", { two: true })]);
  const results = [1, 4, 2];
  const roller = new DiceRoller(() => 0);
  roller.die = () => results.shift();
  const parts = ctx.sim.rollDamageParts(roller, { damageParts: [
    { formula: "1d6+2", type: "slashing" }, { formula: "1d8", type: "radiant" }
  ] }, actor.actions[0]);
  assert.deepEqual(parts.map(p => p.amount), [6, 2]);
});

test("Вторая рука срабатывает после атаки другим предметом, требует бонусное действие и сбрасывается", () => {
  const pair = () => [weapon("a", { light: true }), weapon("b", { light: true })];
  const { actor, ctx } = setup(["two-weapon-fighting"], pair());
  const { sim, state, roundStats, roller } = ctx;
  const a = actor.actions.find(a => a.id === "a");
  const offhand = actor.actions.find(a => a.tags.includes("offhand") && a.sourceId === "b");
  assert.ok(!sim.isActionAvailable(offhand, state.options, actor));
  sim.consumeAction(actor, a);
  assert.ok(sim.isActionAvailable(offhand, state.options, actor));
  assert.equal(sim.chooseAction(state, actor, { slot: "bonus", phase: "postAction", afterAction: a })?.id, offhand.id);
  actor.srdOffhandReady = "b";
  assert.ok(!sim.isActionAvailable(offhand, state.options, actor));
  sim.runTurn(state, actor, roller, roundStats);
  assert.ok(actor.bonusSpent);
  const used = actor.actions.filter(a => a.tags.includes("offhand") && actor.actionUses[a.name]);
  assert.equal(used.length, 1);
  assert.notEqual(used[0].sourceId, used[0].srd.mainHand);
  equipmentEvent(ctx, "start");
  assert.ok(!sim.isActionAvailable(offhand, state.options, actor));
});

test("Импорт NPC без SRD предметов и обход только немагического сопротивления", () => {
  const npc = Adapter.fromActor({ id: "enemy", name: "Тень", type: "npc", items: [], system: {
    attributes: { hp: { value: 30, max: 30 } },
    traits: { dr: { value: ["bludgeoning", "cold"], bypasses: new Set(["mgc"]) } }
  } }, { team: "enemy" });
  assert.equal(npc.srd?.magicBypass?.dr, true);
  const { actor, ctx } = setup(["empowered-strikes"], [weapon("unarmed-strike"), weapon("a")]);
  const { sim, state, roller } = ctx;
  const roll = action => sim.rollDamageParts(roller, { damageParts: [{ type: "bludgeoning", formula: "8" },
    { type: "cold", formula: "8" }] }, action);
  const damage = index => sim.finalizeRolledTypedDamage(state, npc, roll(actor.actions[index])).total;
  assert.equal(damage(0), 12);
  assert.equal(damage(1), 8);
  npc.temporaryResistances = ["bludgeoning"];
  assert.equal(damage(0), 8);
});

test("Использование магических предметов открывает настроенный посох и не отменяет расход зарядов",
  { skip: !existsSync(packDirectory) }, async () => {
    const { items } = await readPacks(["items"]);
    const staff = items.find(i => i.system.identifier === "staff-of-fire");
    staff._stats.compendiumSource = "Compendium.dnd5e.items.Item." + staff._id;
    staff.id = "staff";
    staff.system.equipped = true;
    staff.system.attuned = true;
    staff.system.uses.spent = 7;
    const { actor, ctx } = setup(["use-magic-device"], [staff]);
    const burst = actor.actions.find(a => a.srd?.key === "fireball");
    const other = actor.actions.find(a => a.srd?.key === "burning-hands");
    assert.ok(burst && other);
    assert.equal(burst.consumesSpellSlot, false);
    assert.equal(burst.costs[0].remaining, 3);
    assert.equal(burst.costs[0].cost, 3);
    assert.equal(burst.costs[0].key, other.costs[0].key);
    assert.ok(ctx.sim.isActionAvailable(burst, ctx.state.options, actor));
    ctx.sim.consumeAction(actor, burst);
    assert.ok(!ctx.sim.isActionAvailable(other, ctx.state.options, actor));
    assert.equal(staff.system.uses.spent, 7);
    assert.ok(!setup([], [staff]).actor.actions.some(a => a.srd?.key === "fireball"));
    staff.system.attuned = false;
    assert.ok(!setup(["use-magic-device"], [staff]).actor.actions.some(a => a.srd?.key === "fireball"));
  });

function carriedActor(type,items) {
  return Adapter.fromActor({id:"source",type,name:"Test",items,
    system:{attributes:{hp:{value:24,max:24},ac:{value:12}},details:{level:5}}})
}
function strikeItem(id,fields={}) {
  return weapon(id,{actionType:"mwak",damage:{parts:[["1d6+2","slashing"]]},...fields})
}
test("unequipped and depleted equipment is removed before Extra Attack and off-hand choices, without modifying the inventory",()=>{
  const items=[strikeItem("bag",{equipped:false,light:true}),strikeItem("spent",{quantity:0,light:true}),
    strikeItem("held",{light:true}),{type:"feat",name:"Extra Attack",system:{identifier:"extra-attack"}},
    {type:"class",name:"Fighter",system:{identifier:"fighter",levels:5}}]
  const before=structuredClone(items)
  const result=carriedActor("character",items)
  assert.deepEqual(result.actions.filter(a=>a.type==="attack").map(a=>a.sourceId),["held"])
  assert.ok(result.actions.find(a=>a.sourceId==="held").attacks.length>=2)
  assert.deepEqual(result.srd.heldObjects.map(o=>o.sourceId),["held"])
  assert.deepEqual(items,before)
})
test("natural and unarmed attacks and legacy NPC weapons survive absent equipment metadata and cannot be dropped as objects",()=>{
  const natural=strikeItem("claw",{type:{value:"natural"},equipped:false})
  const unarmed=strikeItem("unarmed-strike",{equipped:false})
  const legacy=strikeItem("legacy")
  delete legacy.system.equipped
  const gone=strikeItem("gone",{equipped:false})
  const actor=carriedActor("npc",[natural,unarmed,legacy,gone])
  assert.deepEqual(actor.actions.filter(a=>a.type==="attack").map(a=>a.sourceId).sort(),["claw","legacy","unarmed-strike"])
  const character=carriedActor("character",[natural,unarmed,legacy,gone])
  assert.deepEqual(character.srd.heldObjects.map(o=>o.sourceId),["legacy"])
})
test("prepared equipment cannot reintroduce a raw attack for an item left in storage or spent",()=>{
  const {actor}=setup(["dueling"],[weapon("bag",{equipped:false}),weapon("spent",{quantity:0}),weapon("ready")])
  assert.deepEqual(actor.actions.map(a=>a.id),["ready"])
})
test("zero quantity armor and shields are ignored and held shields contribute their actual bonus to Mage Armor",async()=>{
  const shield={type:"equipment",id:"shield",system:{equipped:true,quantity:1,type:{value:"shield"},armor:{value:3}}}
  const missing={type:"equipment",id:"armor",system:{equipped:true,quantity:0,type:{value:"heavy"}}}
  const actor=carriedActor("character",[shield,missing])
  assert.equal(actor.srd.armored,false)
  assert.equal(actor.srd.shieldBonus,3)
  const {mageArmorClass}=await import("../../scripts/srd/armor.mjs")
  assert.equal(mageArmorClass(actor),16+(actor.abilityMods.dex??0))
  shield.system.quantity=0
  const empty=carriedActor("character",[shield,missing])
  assert.ok(!empty.srd.carriesShield)
  assert.equal(mageArmorClass(empty),13+(empty.abilityMods.dex??0))
})

test("no level-based fallback for a real empty-handed actor, even if an unequipped weapon or Extra Attack is present",()=>{
    for(const str of [-1,0,3]) {
        const doc={type:"character",id:"actual",name:"Wizard",items:[],system:{details:{level:20},
            attributes:{prof:6,hp:{value:80,max:80}},abilities:{str:{mod:str}}}}
        const hero=Adapter.fromActor(doc,{team:"party"})
        const strike=hero.actions.find(a=>a.tags.includes("unarmed"))
        assert.ok(strike)
        assert.equal(strike.attackBonus,6+str)
        assert.equal(strike.damageFormula,String(Math.max(0,1+str)))
        assert.equal(strike.range,5)
        assert.equal(strike.attacks.length,1)
        assert.ok(!hero.actions.some(a=>a.id==="fallback-basic-attack"))
        doc.items=[strikeItem("packed",{equipped:false}),{type:"feat",name:"Extra Attack",system:{identifier:"extra-attack"}}]
        const fighter=Adapter.fromActor(doc,{team:"party"})
        assert.equal(fighter.actions.find(a=>a.tags.includes("unarmed")).attacks.length,2)
        const npc=Adapter.fromActor({...doc,type:"npc"},{team:"enemy"})
        assert.ok(npc.actions.some(a=>a.tags.includes("unarmed")))
    }
    assert.ok(carriedActor("npc",[]).actions.some(a=>a.id==="fallback-basic-attack"))
    assert.equal(Adapter.fromManualRow({level:20},"party").actions[0].damageFormula,"4d8 + 3")
})
test("empty-handed monks still use their actual die and Dexterity from Martial Arts",async()=>{
    const {item}=await import("./duel.mjs")
    const hero=Adapter.fromActor({type:"character",id:"monk",name:"Monk",
        items:[item("martial-arts"),{type:"class",name:"Monk",system:{levels:5,identifier:"monk"}}],
        system:{attributes:{prof:3,hp:{value:30,max:30}},abilities:{str:{mod:-1},dex:{mod:3}}}},{team:"party"})
    const strike=hero.actions.find(a=>a.type==="attack" && a.tags.includes("unarmed") && a.actionSlot==="action")
    assert.equal(strike.attackBonus,6)
    assert.equal(strike.damageFormula.replaceAll(" ",""),"1d6+3")
})

test("a fighter dip does not remove another class's Extra Attack, and two sources never stack",()=>{
  const feature=()=>({type:"feat",name:"Extra Attack",system:{identifier:"extra-attack"}})
  for(const [paladin,fighter,count] of [[5,1,2],[5,5,2],[5,11,3],[5,0,2],[0,4,1]]) {
    const items=[strikeItem("blade"),feature()]
    for(const [identifier,levels] of Object.entries({paladin,fighter})) if (levels)
      items.push({type:"class",name:identifier,system:{identifier,levels}})
    if (fighter>=5 && paladin>=5) items.push(feature())
    const pc=carriedActor("character",items)
    assert.equal(pc.actions.find(a=>a.sourceId==="blade").attackCount,count,paladin+"/"+fighter)
  }
})
