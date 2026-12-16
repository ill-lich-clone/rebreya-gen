import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { readPacks, packDirectory, heroPackMap } from "./heroes/srd-fixture.mjs";

const path = new URL("../scripts/heroes/hero-factory.mjs", import.meta.url);
const run = existsSync(packDirectory) ? test : test.skip;
let factory, data, catalog, snapshot;
// Hash the same JSON bytes in pack order, without a second complete SRD
// in memory alongside the catalog, actor fixtures and Node test runner.
function digest() {
  const hash = createHash("sha256").update("{");
  for (const [index, [key, docs]] of Object.entries(data).entries()) {
    if (index) hash.update(",");
    hash.update(JSON.stringify(key)).update(":[");
    for (const [i, doc] of docs.entries()) {
      if (i) hash.update(",");
      hash.update(JSON.stringify(doc) ?? "null");
    }
    hash.update("]");
  }
  return hash.update("}").digest("hex");
}
const saved = [];
class TestActor {
  constructor(source) { Object.assign(this, source); }
  toObject() { return structuredClone({ ...this }); }
  static async create(source, options) {
    assert.equal(options.keepEmbeddedIds, true);
    assert.equal(source._id, undefined);
    saved.push(source);
    return new TestActor({ ...structuredClone(source), _id: "saved" });
  }
}
const advancements = item => Object.values(item.system.advancement);
const items = (actor, type) => actor.items.filter(i => i.type === type);
const spells = actor => items(actor, "spell");
const has = (actor, id) => actor.items.find(i => i.system.identifier === id);
const cl = actor => items(actor, "class")[0];
const byClass = (classId, level, choices) => ({ classId, level, choices });
const build = (...args) => factory.buildHero(catalog, byClass(...args));
const choices = (...args) => factory.heroChoices(catalog, byClass(...args));

before(async () => {
  if (!existsSync(packDirectory)) return;
  assert.ok(existsSync(path), "Нет фабрики героев SRD 2014");
  factory = await import(path);
  data = await readPacks();
  snapshot = digest();
  const packs = heroPackMap(data);
  globalThis.game = { system: { id: "dnd5e" }, packs, user: { isGM: false } };
  globalThis.CONFIG = { Actor: { documentClass: TestActor } };
  catalog = await factory.loadHeroCatalog();
});
after(() => {
  if (snapshot) assert.equal(digest(), snapshot, "Источник изменён");
  delete globalThis.CONFIG;
  delete globalThis.game;
});

run("SRD 2014 — 240 персонажей со всеми выдачами, правильными ХП, повышениями и экипировкой", async () => {
  assert.equal(catalog.classes.length, 12);
  const gearById = new Map(data.items.map(i => [i.system.identifier, i]));
  assert.deepEqual(new Set(catalog.classes.map(c => c.id)), new Set(data.classes.map(c => c.system.identifier)));
  for (const { id, label } of catalog.classes) {
    assert.ok(label);
    const base = data.heroes.find(h => cl(h).system.identifier === id);
    const die = Number(cl(base).system.hitDice.slice(1));
    const subAt = advancements(cl(base)).find(a => a.type === "Subclass").level;
    for (let n = 1; n <= 20; n++) {
      const actor = await build(id, n);
      const ids = new Set(actor.items.map(i => i._id));
      const mark = `${id} ${n}`;
      assert.ok(actor instanceof TestActor, mark);
      assert.equal(actor.type, "character");
      assert.equal(actor._id, undefined);
      assert.equal(ids.size, actor.items.length, mark);
      assert.equal(cl(actor).system.levels, n);
      assert.equal(actor.system.details.originalClass, cl(actor)._id);
      assert.equal(items(actor, "subclass").length, +(n >= subAt), mark);
      const weaponBonus = n < 3 ? 0 : n < 6 ? 1 : n < 11 ? 2 : 3;
      const expected = items(base, "weapon");
      const actual = items(actor, "weapon");
      assert.deepEqual(actual.map(i => i._id), expected.map(i => i._id), mark);
      for (const [index, weapon] of actual.entries()) {
        const original = expected[index], system = weapon.system;
        if (original.system.identifier === "unarmed-strike" || !weaponBonus) {
          assert.equal(weapon.name, original.name, mark);
          assert.ok(!system.magicalBonus && !system.properties.includes("mgc"), mark);
          continue;
        }
        const card = gearById.get(original.system.identifier + "-" + weaponBonus);
        assert.ok(card, original.name + " " + mark);
        assert.equal(weapon.name, card.name, mark);
        assert.equal(weapon._stats.compendiumSource, "Compendium.dnd5e.items.Item." + card._id, mark);
        assert.deepEqual([weapon.img, system.identifier, system.rarity, system.price, system.description],
          [card.img, card.system.identifier, card.system.rarity, card.system.price, card.system.description], mark);
        assert.equal(system.magicalBonus, weaponBonus, mark);
        assert.ok(system.properties.includes("mgc"), mark);
        assert.ok(original.system.properties.every(k => system.properties.includes(k)), mark);
        assert.deepEqual([system.quantity, system.container, system.activities, system.damage],
          [original.system.quantity, original.system.container, original.system.activities, original.system.damage], mark);
        assert.equal(system.equipped, id === "wizard" ? true : original.system.equipped, mark);
      }
      assert.deepEqual(items(actor, "consumable").map(i => [i.name, i.system.quantity, i.system.magicalBonus]),
        items(base, "consumable").map(i => [i.name, i.system.quantity, i.system.magicalBonus]), mark);
      assert.deepEqual(items(actor, "equipment").map(i => [i.name, i.system.equipped]),
        items(base, "equipment").map(i => [i.name, i.system.equipped]));
      const hp = advancements(cl(actor)).find(a => a.type === "HitPoints").value;
      assert.deepEqual(Object.values(hp), ["max", ...Array(n - 1).fill("avg")], mark);
      const con = Math.floor((actor.system.abilities.con.value - 10) / 2);
      const bonus = ["sorcerer", "rogue"].includes(id) ? 1 : 0;
      assert.equal(actor.system.attributes.hp.max, null);
      assert.equal(actor.system.attributes.hp.value, die + (die / 2 + 1) * (n - 1) + (con + bonus) * n, mark);
      if (bonus) {
        const transfers = actor.items.flatMap(i => i.effects ?? []).filter(e => e.transfer && !e.disabled)
          .flatMap(e => e.system?.changes ?? []).filter(c => c.key === "system.attributes.hp.bonuses.level" && c.type === "add");
        assert.equal(Number(actor.system.attributes.hp.bonuses.level) +
          transfers.reduce((n,c)=>n + Number(c.value),0), 1, mark);
        assert.equal(transfers.length, id === "rogue" ? 1 : 0, mark);
      }
      const points = a => Object.values(a.system.abilities).reduce((t, v) => t + v.value, 0);
      const improvements = advancements(cl(base)).filter(a => a.type === "AbilityScoreImprovement" && a.level <= n);
      assert.equal(points(actor) - points(base), 2 * improvements.length + (id === "barbarian" && n === 20 ? 8 : 0), mark);
      for (const item of actor.items) {
        assert.notEqual(item.system.source?.rules, "2024", item.name);
        if (["spell", "feat", "subclass", "class"].includes(item.type)) {
          assert.match(item._stats.compendiumSource, /^Compendium\.dnd5e\.[a-z]+\.Item\.[a-zA-Z0-9]{16}$/, item.name);
        }
      }
      for (const owner of [cl(actor), ...items(actor, "subclass"), ...items(actor, "race")]) {
        for (const a of advancements(owner)) {
          const check = (added, count) => {
            assert.equal(Object.keys(added ?? {}).length, count, `${mark} ${a.title} ${a.level}`);
            for (const [itemId, source] of Object.entries(added ?? {})) {
              const item = actor.items.find(i => i._id === itemId);
              assert.equal(item?._stats.compendiumSource, source, `${mark} ${source}`);
              assert.equal(item?.flags.dnd5e.advancementOrigin, owner._id + "." + a._id);
            }
          };
          if (a.type === "ItemGrant") check(a.value?.added, a.level <= n ? a.configuration.items.length : 0);
          if (a.type === "ItemChoice") {
            for (const [l, v] of Object.entries(a.configuration.choices)) check(a.value?.added?.[l], l <= n ? v.count : 0);
          }
          if (a.type === "Subclass" && a.level <= n) assert.equal(a.value.document, items(actor, "subclass")[0]._id);
        }
      }
    }
  }
  assert.equal(saved.length, 0);
});

run("Книга, подготовка, заговоры и ячейки стандартного заклинателя и колдуна", async () => {
  const count = (actor, fn) => spells(actor).filter(i => fn(i.system)).length;
  for (const level of [1, 2, 3, 5, 6, 9, 10, 11, 13, 15, 17, 18, 19, 20]) {
    const wizard = await build("wizard", level);
    const book = count(wizard, s => s.level > 0);
    assert.equal(book, 6 + (level - 1) * 2);
    assert.equal(count(wizard, s => s.level && s.prepared === 1),
      level + Math.floor((wizard.system.abilities.int.value - 10) / 2));
    assert.equal(count(wizard, s => s.level === 0), level >= 10 ? 5 : level >= 4 ? 4 : 3);
    assert.equal(wizard.system.spells.spell9.value, +(level >= 17));
    const warlock = await build("warlock", level);
    assert.equal(warlock.system.spells.pact.value, level === 1 ? 1 : level < 11 ? 2 : level < 17 ? 3 : 4);
    assert.equal(warlock.system.spells.spell1.value, 0);
    assert.equal(count(warlock, s => s.level >= 6 && s.method === "atwill" && s.uses.max === "1"),
      [11, 13, 15, 17].filter(l => l <= level).length);
    assert.equal(count(warlock, s => s.level && s.method === "pact"),
      level < 10 ? level + 1 : Math.floor((level - 1) / 2) + 6);
    const cleric = await build("cleric", level);
    assert.equal(count(cleric, s => s.prepared === 2 && s.level), 2 * Math.min(Math.ceil(level / 2), 5));
    assert.equal(count(cleric, s => s.level && s.prepared === 1),
      level + Math.floor((cleric.system.abilities.wis.value - 10) / 2));
    assert.equal(count(await build("druid", level), s => s.level === 0),
      level === 1 ? 2 : level < 4 ? 3 : level < 10 ? 4 : 5);
    const bard = await build("bard", level);
    const known = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22][level-1];
    assert.equal(spells(bard).length, known + (level >= 6 ? 2 : 0) + (level >= 10 ? 4 : level >= 4 ? 3 : 2));
  }
  const paladin = await build("paladin", 5);
  assert.equal(paladin.system.spells.spell2.value, 2);
  assert.equal(count(paladin, s => s.prepared === 2 && s.level), 4);
  assert.equal(spells(await build("paladin", 1)).length, 0);
  assert.equal(has(await build("sorcerer", 5), "darkness").system.method, "innate");
  assert.deepEqual(Object.values((await build("wizard", 20)).system.spells).slice(0, 9).map(s => s.value), [4,3,3,3,3,2,2,1,1]);
});

run("Готовая сборка использует открывшиеся круги, а волшебник сохраняет подготовку первого уровня", async () => {
  for (const classId of ["wizard", "druid", "cleric", "paladin"]) {
    for (const level of [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 20]) {
      const actor = await build(classId, level);
      const active = spells(actor).filter(i => i.system.prepared > 0);
      const slots = Array.from({ length: 9 }, (_, k) => actor.system.spells["spell" + (k + 1)].value ? k + 1 : 0);
      assert.equal(Math.max(0, ...active.map(i => i.system.level)), Math.max(...slots), classId + " " + level);
      if (classId === "wizard" && level === 1) {
        assert.deepEqual(active.filter(i => i.system.level > 0).map(i => i.system.identifier),
          ["magic-missile", "alarm", "mage-armor", "find-familiar"]);
      }
    }
  }
});

run("Замены, ограничения развития, владения, сохранность эффектов и общих ресурсов", async () => {
  const fighter = await build("fighter", 10);
  assert.ok(has(fighter, "defense").effects.some(e => e.transfer));
  assert.equal(fighter.flags.dnd5e.weaponCriticalThreshold, 19);
  const options = choices("fighter", 10);
  const defense = options.find(o => o.value === has(fighter, "defense")._stats.compendiumSource);
  assert.ok(defense?.options.length > 1);
  const alt = defense.options.find(o => o.id !== defense.value);
  const swapped = await build("fighter", 1, { [defense.id]: alt.id });
  assert.equal(has(swapped, "defense"), undefined);
  assert.equal(items(swapped, "subclass").length, 0);
  assert.ok(swapped.items.some(i => i._stats.compendiumSource === alt.id));
  assert.equal((await build("rogue", 15)).system.abilities.wis.proficient, 1);
  assert.equal(Object.values((await build("bard", 10)).system.skills).filter(s => s.value === 2).length, 4);
  const monk = await build("monk", 14);
  assert.ok(monk.system.traits.di.value.includes("poison"));
  const ki = monk.items.find(i => i._stats.compendiumSource?.endsWith(".10b6z2W1txNkrGP7"));
  assert.equal(Object.values(has(monk, "flurry-of-blows").system.activities)[0].consumption.targets[0].target, ki._id);
  const warlock = choices("warlock", 2);
  const blast = has(await build("warlock", 2), "eldritch-blast")._stats.compendiumSource;
  const cantrip = warlock.find(o => o.value === blast);
  const change = { [cantrip.id]: cantrip.options.find(o => o.id !== blast).id };
  const noBlast = await build("warlock", 2, change);
  assert.ok(!has(noBlast, "eldritch-blast") && !has(noBlast, "agonizing-blast"));
  assert.equal(Object.keys((await build("barbarian", 19)).system.abilities).length, 6);
  await assert.rejects(build("warlock", 21), /уров/i);
  await assert.rejects(build("invented", 1), /класс/i);
  assert.equal(saved.length, 0);
});

run("Дары договора открывают свои заклинания и воззвания с момента получения", async () => {
  const level = 10;
  const options = choices("warlock", level);
  const option = (list, label) => {
    const control = list.find(o => o.options.some(i => i.label === label));
    assert.ok(control, label);
    return { [control.id]: control.options.find(i => i.label === label).id };
  };
  const pact = option(options, "Pact of the Tome");
  const tome = choices("warlock", level, pact);
  const secrets = option(tome, "Book of Ancient Secrets");
  const scholar = await build("warlock", level, { ...pact, ...secrets });
  const cantrips = spells(scholar).filter(i => !i.system.level);
  assert.equal(cantrips.length, 7);
  assert.equal(new Set(cantrips.map(i => i.system.identifier)).size, 7);
  const rituals = spells(scholar).filter(i => i.system.method === "ritual");
  assert.equal(rituals.length, 2);
  for (const ritual of rituals) {
    assert.equal(ritual.system.level, 1);
    assert.ok(ritual.system.properties.includes("ritual"));
  }
  const chain = await build("warlock", level, { ...secrets, ...option(options, "Pact of the Chain") });
  assert.ok(has(chain, "find-familiar"));
  assert.equal(has(chain, "book-of-ancient-secrets"), undefined);
  assert.equal(spells(chain).filter(i => !i.system.level).length, 4);
  assert.equal(choices("warlock", 2).some(o => o.options.some(i => i.label === "Witch Sight")), false);
});

run("Расовые заговоры, источники и разные уровни не создают повторов", async () => {
  const sorc = await build("sorcerer", 5);
  assert.equal(has(sorc, "thaumaturgy").system.method, "innate");
  assert.equal(has(sorc, "thaumaturgy").system.ability, "cha");
  assert.equal(has(sorc, "hellish-rebuke").system.uses.max, "1");
  assert.equal(items(await build("wizard", 3), "feat").filter(i => i.system.identifier === "tinker").length, 1);
  const ranger = await build("ranger", 14);
  assert.ok(ranger.system.traits.languages.value.includes("draconic"));
  assert.ok(ranger.system.traits.languages.value.includes("giant"));
  const fighter = await build("fighter", 20);
  assert.equal(fighter.flags.dnd5e.weaponCriticalThreshold, 18);
  assert.equal(has(await build("bard", 5), "bardic-inspiration").system.uses.recovery[0].period, "sr");
});

run("Расовые заклинания сохраняют характеристику в повышении, Адское возмездие тифлинга даётся 2-го уровня", async () => {
  assert.equal(has(await build("sorcerer", 2), "hellish-rebuke"), undefined);
  const sorcerer = await build("sorcerer", 3);
  const rebuke = has(sorcerer, "hellish-rebuke");
  const cast = Object.values(rebuke.system.activities).find(a => a.type === "save");
  assert.equal(rebuke.system.level, 2);
  assert.equal(cast.damage.parts[0].number, 3);
  assert.equal(cast.damage.parts[0].denomination, 10);
  assert.equal(cast.consumption.spellSlot, false);
  assert.deepEqual(cast.consumption.targets, [{ type: "itemUses", target: "", value: "1" }]);
  assert.deepEqual(rebuke.system.uses.recovery, [{ period: "lr", type: "recoverAll" }]);
  const ordinary = has(await build("warlock", 2), "hellish-rebuke");
  assert.equal(ordinary.system.level, 1);
  assert.equal(Object.values(ordinary.system.activities)[0].damage.parts[0].number, 2);
  for (const [hero, ability] of [[await build("sorcerer", 5), "cha"], [await build("ranger", 1), "int"]]) {
    for (const spell of spells(hero).filter(s => s.system.method === "innate")) {
      const [, origin] = spell.flags.dnd5e.advancementOrigin.split(".");
      const grant = advancements(items(hero, "race")[0]).find(a => a._id === origin);
      assert.equal(grant.value.ability, ability);
      assert.equal(spell.system.ability, ability);
    }
  }
});

run("Лист героя не получает свет, тьму и скорость лазания от ещё не сотворённых заклинаний", async () => {
  const druid = await build("druid", 20, { land: "forest" });
  const sorcerer = await build("sorcerer", 5);
  const leakage = [druid, sorcerer].flatMap(hero => spells(hero)
    .filter(spell => spell.effects.some(e => e.transfer && !e.disabled && e.type === "base"))
    .map(spell => spell.system.identifier));
  assert.deepEqual(leakage, []);
  for (const spell of [has(druid, "spider-climb"), has(druid, "sunbeam"), has(sorcerer, "darkness")]) {
    const source = catalog.get(spell._stats.compendiumSource);
    assert.deepEqual(spell.effects.map(e => e._id), source.effects.map(e => e._id));
    for (const e of spell.effects.filter(e => e.type === "base" && e.system.changes.length)) {
      assert.ok(Object.values(spell.system.activities).some(a => a.effects?.some(link => link._id === e._id)), spell.name);
    }
  }
  assert.ok(has(sorcerer, "draconic-resilience").effects.some(e => e.transfer));
});

run("Избранное на листе ссылается на существующие предметы и действия после замены стартовых решений", async () => {
  for (const { id } of catalog.classes) {
    const selection = Object.fromEntries(choices(id, 20).map(d => [d.id, d.options.at(-1).id]));
    const hero = await build(id, 20, selection);
    const live = new Set(hero.items.flatMap(i => [".Item." + i._id,
      ...Object.keys(i.system.activities ?? {}).map(key => ".Item." + i._id + ".Activity." + key)]));
    const expected = catalog.heroes.get(id).system.favorites.filter(f => live.has(f.id));
    assert.deepEqual(hero.system.favorites, expected, id);
  }
});

run("У драконорождённого жреца десять вариантов предка с согласованными дыханием и сопротивлением", async () => {
  const choice = choices("cleric", 1).find(d => d.id === "dragonbornAncestry");
  assert.equal(choice?.options.length, 10);
  const starter = has(catalog.heroes.get("cleric"), "breath-weapon-white");
  assert.equal(choice.value, starter._stats.compendiumSource);
  for (const option of choice.options) {
    const hero = await build("cleric", 11, { [choice.id]: option.id });
    const race = has(hero, "dragonborn");
    const [breath, ...duplicates] = hero.items.filter(i => i.system.identifier.startsWith("breath-weapon-"));
    assert.deepEqual(duplicates, []);
    const source = data.races.find(i => option.id.endsWith("." + i._id));
    const save = Object.values(source.system.activities).find(a => a.type === "save");
    const type = save.damage.parts[0].types[0];
    const actual = Object.values(breath.system.activities).find(a => a.type === "save");
    assert.deepEqual(actual.save.ability, save.save.ability);
    assert.deepEqual(actual.damage.parts[0].types, [type]);
    assert.equal(breath._id, starter._id);
    assert.equal(breath._stats.compendiumSource, option.id);
    assert.equal(breath.flags.dnd5e.sourceId, option.id);
    assert.deepEqual(hero.system.traits.dr.value, [type]);
    const grant = advancements(race).find(a => a.type === "ItemChoice");
    assert.deepEqual(grant.value.added[0], { [starter._id]: option.id });
    assert.equal(breath.flags.dnd5e.advancementOrigin, race._id + "." + grant._id);
    assert.ok(advancements(race).some(a => a.value?.chosen?.includes("dr:" + type)));
  }
});

run("Те же сборки из сериализованных полей dnd5e 6, как после миграции паков", async () => {
  const packs = game.packs;
  game.packs = new Map([...packs].map(([name, pack]) => [name, {
    getIndex: pack.getIndex,
    getDocuments: async query => (await pack.getDocuments(query)).map(doc => ({
      toObject() {
        const source = doc.toObject();
        for (const item of [source, ...(source.items ?? [])]) {
          const s = item.system;
          if (Array.isArray(s?.advancement)) s.advancement = Object.fromEntries(s.advancement.map(a => [a._id, a]));
          if (s?.hitDice) {
            s.hd = { denomination: s.hitDice, spent: 0 };
            delete s.hitDice;
          }
          if (s?.preparation) {
            s.method = s.preparation.mode === "prepared" ? "spell" : s.preparation.mode;
            s.prepared = Number(s.preparation.prepared);
            delete s.preparation;
          }
        }
        return source;
      }
    }))
  }]));
  try {
    const migrated = await factory.loadHeroCatalog();
    for (const { id } of catalog.classes) {
      const opts = byClass(id, 20);
      const original = await build(id, 20);
      const next = await factory.buildHero(migrated, opts);
      assert.equal(next.system.attributes.hp.value, original.system.attributes.hp.value);
      assert.deepEqual(next.items.map(i => i._id), original.items.map(i => i._id));
      assert.deepEqual(next.flags["rebreya-gen"].hero.choices, original.flags["rebreya-gen"].hero.choices);
    }
  } finally {
    game.packs = packs;
  }
});

run("Все 12 классов принимают изменённые решения и сохраняют независимость предпросмотров", async () => {
  for (const { id } of catalog.classes) {
    const original = choices(id, 20);
    const selection = Object.fromEntries(original.map(d => [d.id, d.options.at(-1).id]));
    const resolved = choices(id, 20, selection);
    const accepted = Object.fromEntries(resolved.map(d => [d.id, d.value]));
    assert.equal(resolved.length, Object.keys(accepted).length);
    for (const d of resolved) {
      assert.equal(new Set(d.options.map(o => o.id)).size, d.options.length, id + " " + d.label);
      assert.ok(d.options.some(o => o.id === d.value));
    }
    const one = await build(id, 20, accepted);
    assert.deepEqual(one.flags["rebreya-gen"].hero.choices, accepted);
    const hp = one.system.attributes.hp.value;
    const count = one.items.length;
    one.system.attributes.hp.value = 1;
    one.items.length = 0;
    const two = await build(id, 20, accepted);
    assert.equal(two.system.attributes.hp.value, hp);
    assert.equal(two.items.length, count);
    assert.equal(new Set(two.items.map(i => i._id)).size, count);
    const lower = await build(id, 1, accepted);
    assert.equal(cl(lower).system.levels, 1);
    assert.ok(!Object.keys(lower.flags["rebreya-gen"].hero.choices).some(key => key.startsWith("asi-")));
  }
});

run("Повторный предпросмотр использует уже собранные данные только при совпадении выборов", async () => {
  let reads = 0;
  const tracked = { ...catalog, get(uuid) { reads++; return catalog.get(uuid); } };
  const opts = byClass("cleric", 20);
  const descriptors = factory.heroChoices(tracked, opts);
  const before = reads;
  const selected = Object.fromEntries(descriptors.map(d => [d.id, d.value]));
  const actor = await factory.buildHero(tracked, { ...opts, choices: selected });
  assert.equal(reads, before);
  factory.heroChoices(tracked, opts);
  selected["asi-4-1"] = "str";
  const changed = await factory.buildHero(tracked, { ...opts, choices: selected, name: "Второй" });
  assert.equal(changed.name, "Второй");
  assert.notDeepEqual(changed.flags["rebreya-gen"].hero.choices, actor.flags["rebreya-gen"].hero.choices);
  assert.equal(changed.flags["rebreya-gen"].hero.choices["asi-4-1"], "str");
});

run("Дополнительная черта SRD доступна при включённом правиле, достаточной Силе и без повтора", async () => {
  const withFeats = { ...catalog, allowFeats: true };
  const feat = "Compendium.dnd5e.classfeatures.Item.Dop1RcU5UdhSVLYS";
  const offers = opts => factory.heroChoices(withFeats, opts).filter(d => d.options.some(o => o.id === feat));
  assert.equal(offers(byClass("fighter", 4)).length, 0);
  assert.equal(offers(byClass("wizard", 4)).length, 0);
  assert.ok(!choices("barbarian", 4).some(d => d.options.some(o => o.id === feat)));
  const control = offers(byClass("barbarian", 4))[0];
  assert.ok(control);
  const opts = byClass("barbarian", 8, { [control.id]: feat });
  assert.equal(offers(opts).length, 1);
  const actor = await factory.buildHero(withFeats, opts);
  const advancement = advancements(cl(actor)).find(a => a.type === "AbilityScoreImprovement" && a.level === 4);
  assert.equal(advancement.value.type, "feat");
  assert.deepEqual(advancement.value.feat, { [has(actor, "grappler")._id]: feat });
  assert.equal(actor.system.abilities.str.value, 16);
});

run("Ошибка подготовки документа или исключённый Foundry предмет не допускают неполный предпросмотр и запись", async () => {
  let fault;
  CONFIG.Actor.documentClass = class extends TestActor {
    constructor(source) {
      super(source);
      this.items = new Map(source.items.map(i => [i._id, i]));
      this.items.invalidDocumentIds = new Set(fault === "item" ? [source.items[0]._id] : []);
      if (fault !== "hp") this.system.attributes.hp.max = this.system.attributes.hp.value;
      this.system.details.level = fault === "level" ? 0 : 10;
    }
  };
  try {
    for (fault of ["hp", "item", "level"]) await assert.rejects(build("wizard", 10), /подготов/i, fault);
    fault = undefined;
    const actor = await build("wizard", 10);
    actor.invalid = true;
    game.user.isGM = true;
    await assert.rejects(factory.saveHero(actor), /подготов/i);
    assert.equal(saved.length, 0);
  } finally {
    game.user.isGM = false;
    CONFIG.Actor.documentClass = TestActor;
  }
});

run("Запись только мастером и только один раз на предпросмотр, без потери идентификаторов", async () => {
  const actor = await factory.buildHero(catalog, { classId: "cleric", level: 15, name: "Свеча" });
  assert.equal(actor.name, "Свеча");
  await assert.rejects(factory.saveHero(actor), /мастер/i);
  game.user.isGM = true;
  const a = factory.saveHero(actor);
  const b = factory.saveHero(actor);
  const result = await a;
  assert.equal(await b, result);
  assert.equal(await factory.saveHero(actor), result);
  assert.equal(saved.length, 1);
  assert.deepEqual(result.items, actor.items);
  assert.deepEqual(result.system, actor.system);
  assert.notEqual(result.items, actor.items);
});

run("localized SRD spell tables preserve grant order and reject missing links", async () => {
  const original = catalog.subclasses.get("cleric");
  const local = structuredClone(original);
  const description = local.system.description;
  description.value = description.value.replace(/@UUID\[Compendium\.dnd5e\.spells\.(?:Item\.)?(\w+)\]/g, "@Compendium[dnd5e.spells.$1]");
  assert.equal(description.value.match(/@Compendium\[/g)?.length, 10);
  const translated = { ...catalog, subclasses: new Map(catalog.subclasses).set("cleric", local) };
  const ids = actor => spells(actor).map(s => s.system.identifier);
  const preview = () => factory.buildHero(translated, byClass("cleric", 10));
  assert.deepEqual(ids(await preview()), ids(await build("cleric", 10)));
  description.value = description.value.replace(/@Compendium\[[^\]]+\]/, "");
  await assert.rejects(preview(), /Неполный список.*life-domain/);
});

run("hill-dwarf — холмовой дварф получает всю расовую выдачу, включая один действующий бонус за каждый уровень",async()=>{
  const uuid="Compendium.dnd5e.races.Item.G7hkETvAYFLSLIVW";
  const before=digest();
  for (const level of [1,5,11,20]) {
    const actor=await build("rogue",level);
    const grants=actor.items.filter(item=>item._stats?.compendiumSource===uuid);
    assert.equal(grants.length,1);
    const [feat]=grants;
    const [race]=items(actor,"race");
    const step=advancements(race).find(a=>a.type==="ItemGrant");
    assert.equal(step.configuration.items.filter(i=>i.uuid===uuid).length,1);
    assert.equal(step.value.added[feat._id],uuid);
    assert.equal(feat.flags.dnd5e.advancementOrigin,race._id+"."+step._id);
    const active=feat.effects.filter(e=>e.transfer && !e.disabled).flatMap(e=>e.system.changes)
      .filter(c=>c.key==="system.attributes.hp.bonuses.level" && c.type==="add");
    assert.equal(active.length,1);
    assert.equal(Number(active[0].value),1);
    assert.equal(Number(actor.system.attributes.hp.bonuses.level),0);
    const mod=Math.floor((actor.system.abilities.con.value-10)/2);
    assert.equal(actor.system.attributes.hp.value,8+5*(level-1)+(mod+1)*level);
  }
  assert.equal(digest(),before);
});

const ancestry=(key)=>"Compendium.dnd5e.races.Item."+data.races.find(i=>i.type==="race" && i.system.identifier===key)._id;
const selectedRace=(key,extra={})=>({race:ancestry(key),...extra});

run("race-change offers all 9 races with unchanged defaults and falls back from invalid data",async()=>{
  for(const {id} of catalog.classes) {
    const d=choices(id,1).find(x=>x.id==="race");
    assert.equal(d.options.length,9);
    assert.equal(d.value,ancestry(items(catalog.heroes.get(id),"race")[0].system.identifier));
    const initial=await build(id,1);
    const explicit=await build(id,1,{race:d.value});
    const unknown=await build(id,1,{race:"Compendium.unknown"});
    assert.deepEqual(explicit,initial);
    assert.deepEqual(unknown,initial);
  }
});

run("race-change rebuilds racial grants, standard scores, derived stats, token senses and embedded references",async()=>{
  const {TestActor:PreparedActor}=await import("./heroes/test-actor.mjs");
  const {FoundryActorAdapter:Adapter}=await import("../scripts/foundry-actor-adapter.mjs");
  const dwarf=await build("fighter",1,selectedRace("hill-dwarf"));
  assert.ok(!has(dwarf,"grappler"));
  assert.equal(dwarf.system.details.race,has(dwarf,"hill-dwarf")._id);
  assert.ok(has(dwarf,"dwarven-resilience"));
  assert.ok(has(dwarf,"dwarven-toughness"));
  assert.ok(dwarf.system.traits.dr.value.includes("poison"));
  assert.equal(dwarf.prototypeToken.sight.visionMode,"darkvision");
  assert.equal(dwarf.prototypeToken.sight.range,60);
  assert.equal(dwarf.system.abilities.str.value,15);
  assert.equal(dwarf.system.abilities.con.value,16);
  assert.equal(dwarf.system.attributes.hp.value,14);
  assert.equal(dwarf.system.attributes.hp.bonuses.level,"");
  const combatant=Adapter.fromActor(new PreparedActor(dwarf.toObject()),{team:"party",trial:true});
  assert.equal(combatant.speed,25);
  assert.equal(combatant.senses.darkvision,60);
  const human=await build("rogue",1,{...selectedRace("human"),"race-language":"giant"});
  assert.ok(human.system.traits.languages.value.includes("giant"));
  assert.ok(!has(human,"stonecunning") && !has(human,"dwarven-toughness"));
  assert.ok(!human.system.traits.dr.value.includes("poison"));
  assert.ok(!human.system.traits.weaponProf.value.includes("handaxe"));
  assert.ok(human.system.traits.weaponProf.value.includes("rapier"));
  assert.ok(human.system.traits.languages.value.includes("cant"));
  assert.ok(!human.system.traits.languages.value.includes("dwarvish"));
  assert.equal(human.prototypeToken.sight.visionMode,"basic");
  assert.equal(human.prototypeToken.sight.range,5);
  const pc=Adapter.fromActor(new PreparedActor(human.toObject()),{team:"party",trial:true});
  assert.equal(pc.speed,30);
  assert.equal(pc.senses.darkvision,0);
  assert.equal(human.system.details.race,has(human,"human")._id);
  assert.deepEqual(Object.values(human.system.abilities).map(a=>a.value).sort((a,b)=>b-a),[16,15,14,13,11,9]);
});

run("race-change keeps innate spell copies distinct, controls level gates and strips former racial spells",async()=>{
  const race=selectedRace("tiefling");
  for(const level of [1,3,5]) {
    const h=await build("cleric",level,race);
    const granted=spells(h).filter(i=>i.system.sourceItem==="race:tiefling");
    assert.equal(granted.length,level===1?1:level===3?2:3);
    assert.equal(granted.find(i=>i.system.identifier==="hellish-rebuke")?.system.level,level>=3?2:undefined);
    assert.equal(has(h,"breath-weapon-white"),undefined);
    assert.deepEqual(h.system.traits.dr.value,["fire"]);
  }
  const old=await build("sorcerer",5,selectedRace("rock-gnome"));
  assert.equal(old.items.filter(i=>i.system.identifier==="tinker").length,1);
  assert.ok(!spells(old).some(i=>i.system.sourceItem==="race:tiefling"));
  assert.deepEqual(old.system.traits.dr.value,[]);
  assert.equal(old.system.attributes.hp.bonuses.level,"1");
  const high=selectedRace("high-elf");
  const controls=choices("wizard",1,high);
  const cantrip=controls.find(d=>d.id==="cantrip-0").value;
  const elf=await build("wizard",1,{...high,"race-cantrip":cantrip});
  const learned=spells(elf).filter(i=>i._stats.compendiumSource===cantrip);
  assert.equal(learned.length,2);
  assert.equal(learned.filter(i=>i.system.method==="innate" && i.system.ability==="int").length,1);
  assert.equal(new Set(learned.map(i=>i._id)).size,2);
  assert.equal(elf.system.traits.size,"med");
});

run("race-change coordinates half-elf skills, class choices, expertise and two distinct non-Charisma bonuses",async()=>{
  const opts=selectedRace("half-elf",{"race-skill-0":"skills:ste","race-skill-1":"skills:acr",
    "race-asi-0":"dex","race-asi-1":"con"});
  const h=await build("rogue",6,opts);
  const grants=advancements(has(h,"half-elf"));
  const asi=grants.find(a=>a.type==="AbilityScoreImprovement");
  assert.deepEqual(asi.value.assignments,{cha:2,dex:1,con:1});
  assert.equal(h.system.abilities.cha.value>=10,true);
  assert.ok(h.system.skills.ste.value>0 && h.system.skills.acr.value>0);
  const fromClass=advancements(cl(h)).filter(a=>a.type==="Trait" && a.configuration.mode!=="expertise");
  assert.ok(!fromClass.some(a=>a.value?.chosen?.includes("skills:ste") || a.value?.chosen?.includes("skills:acr")));
  const choices2=choices("rogue",6,opts);
  const second=choices2.find(d=>d.id==="race-asi-1");
  assert.ok(!second.options.some(o=>["dex","cha"].includes(o.id)));
  assert.ok(choices2.find(d=>d.id==="race-language"));
});

run("race-change choices remain available at another level, update a real grant and save one independent Actor",async()=>{
  const {EncounterTools}=await import("../scripts/combat/controls.mjs");
  const tools=new EncounterTools({progress:{running:false}});
  tools.catalog=catalog;
  tools.choose("classId","wizard");
  tools.choose("race",ancestry("dragonborn"));
  const grant=tools.descriptors.find(d=>d.id==="dragonbornAncestry");
  tools.choose("dragonbornAncestry",grant.options.at(-1).id);
  tools.choose("level",5);
  assert.equal(tools.options.choices.race,ancestry("dragonborn"));
  assert.equal(tools.options.choices.dragonbornAncestry,grant.options.at(-1).id);
  assert.equal(tools.renderBuilder().match(/data-hero-choice="race"/g)?.length,1);
  const h=await factory.buildHero(catalog,{...tools.options,name:"Искра"});
  const breath=h.items.find(i=>i.system.identifier?.startsWith("breath-weapon-"));
  assert.equal(breath._stats.compendiumSource,grant.options.at(-1).id);
  const origin=has(h,"dragonborn");
  assert.ok(breath.flags.dnd5e.advancementOrigin.startsWith(origin._id+"."));
  assert.equal(h.name,"Искра");
  const n=saved.length,gm=game.user.isGM;
  game.user.isGM=true;
  try {
    const result=await factory.saveHero(h);
    assert.equal(await factory.saveHero(h),result);
    assert.deepEqual(h.items,result.items);
    assert.equal(saved.length,n+1);
  } finally { game.user.isGM=gm; }
});

run("race-change respects dnd5e 6 nested movement and senses in the pack and in the starter",async()=>{
  const race=ancestry("hill-dwarf");
  const dwarf=structuredClone(catalog.get(race));
  const starter=structuredClone(catalog.heroes.get("fighter"));
  const attr=starter.system.attributes;
  dwarf.system.senses={ranges:{darkvision:60}};
  dwarf.system.movement={speeds:{walk:"25"}};
  attr.senses={ranges:{darkvision:120}};
  attr.movement={speeds:{walk:"35"}};
  const adapted={...catalog,get:id=>id===race?dwarf:catalog.get(id),
    heroes:new Map(catalog.heroes).set("fighter",starter)};
  const hero=await factory.buildHero(adapted,byClass("fighter",1,{race}));
  assert.equal(hero.prototypeToken.sight.range,60);
  assert.equal(hero.system.attributes.senses.ranges.darkvision,null);
  assert.equal(hero.system.attributes.movement.speeds.walk,"");
  assert.ok(!("walk" in hero.system.attributes.movement));
  assert.ok(!("darkvision" in hero.system.attributes.senses));
  assert.equal(starter.system.attributes.senses.ranges.darkvision,120);
});

run("race-change acceptance rejects missing choices, a lost grant, stale race links and another ancestry on import",async()=>{
  const {verifyRaceBuild}=await import("../tools/combat-race-checks.mjs");
  const {TestActor:PreparedActor}=await import("./heroes/test-actor.mjs");
  const {imported}=await import("../tools/combat-origin-context.mjs");
  const r=catalog.get(ancestry("high-elf"));
  const t=new PreparedActor((await build("wizard",1,selectedRace("high-elf"))).toObject());
  const hero=imported(t);
  assert.equal(verifyRaceBuild(r,hero,t,1),"progression");
  const grant=has(t,"fey-ancestry");
  const pick=advancements(has(t,"high-elf")).find(a=>a.type==="ItemChoice");
  const check=()=>verifyRaceBuild(r,hero,t,1);
  const link=t.system.details.race;
  t.system.details.race="missing";
  assert.throws(check);
  t.system.details.race=link;
  assert.throws(()=>verifyRaceBuild(catalog.get(ancestry("human")),hero,t,1));
  assert.throws(()=>verifyRaceBuild(r,hero,t,20));
  const added=pick.value.added;
  pick.value.added={};
  assert.throws(check);
  pick.value.added=added;
  assert.doesNotThrow(check);
  t.items=t.items.filter(i=>i!==grant);
  assert.throws(check);
});

run("race-change acceptance fails for a lost ASI, missing racial skills and an override of inherited movement or vision",async()=>{
  const {verifyRaceBuild}=await import("../tools/combat-race-checks.mjs");
  const {TestActor:PreparedActor}=await import("./heroes/test-actor.mjs");
  const {imported}=await import("../tools/combat-origin-context.mjs");
  const ref=catalog.get(ancestry("half-elf"));
  const draft=await build("fighter",20,selectedRace("half-elf"));
  function verify(change=()=>{}){
    const copy=draft.toObject();
    const steps=advancements(has(copy,"half-elf"));
    const traits=steps.find(a=>a.type==="Trait"&&a.value.chosen.some(k=>k.startsWith("skills:")));
    change(copy,traits,steps.find(a=>a.type==="AbilityScoreImprovement"));
    const t=new PreparedActor(copy);
    return verifyRaceBuild(ref,imported(t),t,20,catalog.heroes.get("fighter"));
  }
  assert.equal(verify(),"progression");
  for(const change of [
    (c,t)=>{for(const k of t.value.chosen)c.system.skills[k.slice(7)].value=0},
    (c,t)=>{t.value.chosen=[]},
    (c,t,a)=>{a.value.assignments={cha:2}},
    c=>{c.system.abilities.cha.value-=2},
    c=>{c.system.attributes.senses.darkvision=0},
    c=>{c.system.attributes.movement.walk=35},
    c=>{c.system.attributes.movement.walk=20},
    c=>{c.prototypeToken.sight.visionMode="basic"}
  ])assert.throws(()=>verify(change),String(change));
});

run("green dragonborn breath from a real Actor counts as inhaled poison for a necklace of adaptation",async()=>{
  const {TestActor:PreparedActor}=await import("./heroes/test-actor.mjs");
  const {imported,trial}=await import("../tools/combat-origin-context.mjs");
  const uuid="Compendium.dnd5e.races.Item.lXIxndsBaQglHBtO";
  for(const green of [true,false]){
    const t=await build("cleric",1,green?{dragonbornAncestry:uuid}:{});
    const a=imported(new PreparedActor(t.toObject()));
    const id=t.items.find(i=>i.system.identifier?.startsWith("breath-weapon-"))._id;
    const atk=a.actions.find(i=>i.sourceId===id);
    assert.ok(atk);
    const c=trial(imported({id:"tester",name:"test",type:"character",items:[
      {id:"necklace",type:"equipment",_stats:{compendiumSource:"Compendium.dnd5e.items.Item.wwNpAz2KMukovewN"},
       system:{equipped:true,attunement:"required",attuned:true,type:{value:"trinket"}}}],
       system:{details:{level:1},attributes:{hp:{value:10,max:10}}}}));
    const mode={};
    c.event(c,"saveMode",{mode,action:atk,ability:atk.saveAbility,caster:a});
    assert.equal(!!mode.advantage,green);
  }
});

run("weapon kits read only the requested SRD variants, keep quantities and allow a starting kit for controls", async () => {
  const pack = game.packs.get("dnd5e.items");
  const queries = [];
  let indices = 0;
  const ids = new Set(data.items.filter(i => ["longsword-1","longbow-1","handaxe-1"].includes(i.system.identifier)).map(i => i._id));
  assert.equal(ids.size, 3);
  game.packs.set("dnd5e.items", {
    async getIndex(options) {
      indices++;
      assert.ok(options.fields.includes("system.identifier"));
      return pack.getIndex(options);
    },
    async getDocuments(query) {
      assert.deepEqual(new Set(query._id__in), ids);
      queries.push(query);
      return pack.getDocuments(query);
    }
  });
  try {
    const instance = await factory.loadHeroCatalog();
    const fighter = level => byClass("fighter",level);
    await factory.buildHero(instance, fighter(2));
    const kit = factory.heroChoices(instance,fighter(3)).find(d => d.id === "weaponKit");
    assert.equal(kit.value,"level");
    assert.ok(kit.options.some(o=>o.id==="level" && o.label.includes("+1")));
    const control = await factory.buildHero(instance,byClass("fighter",20,{weaponKit:"starting"}));
    assert.ok(has(control,"longsword") && !has(control,"longsword-3"));
    assert.equal(indices,0);
    const one = await factory.buildHero(instance,fighter(3));
    assert.ok(has(one,"longsword-1"));
    has(one,"longsword-1").system.magicalBonus=9;
    has(one,"longsword-1").system.description.value="changed";
    const next = await factory.buildHero(instance,fighter(5));
    assert.equal(has(next,"longsword-1").system.magicalBonus,1);
    assert.notEqual(has(next,"longsword-1").system.description.value,"changed");
    assert.equal(indices,1);
    assert.equal(queries.length,1);
    assert.equal(next.flags["rebreya-gen"].hero.choices.weaponKit,"level");
    assert.equal(control.flags["rebreya-gen"].hero.choices.weaponKit,"starting");
  } finally { game.packs.set("dnd5e.items",pack); }
});

run("a missing weapon variant is explicit, an unchanged starting kit can still be built and saved",async()=>{
  const packs=game.packs, gm=game.user.isGM;
  game.packs=heroPackMap({...data,items:data.items.filter(i=>i.system.identifier!=="dagger-2")});
  try {
    const instance=await factory.loadHeroCatalog();
    await assert.rejects(factory.buildHero(instance,byClass("rogue",6)),/dagger-2.*Стартовое/i);
    const legacy=await factory.buildHero(instance,byClass("rogue",6,{weaponKit:"starting"}));
    assert.ok(has(legacy,"dagger"));
    const next=await factory.buildHero(instance,byClass("barbarian",11));
    game.user.isGM=true;
    const persisted=await factory.saveHero(next);
    const stack=has(persisted,"javelin-3");
    assert.equal(stack.system.quantity,5);
    assert.equal(stack.system.magicalBonus,3);
    assert.deepEqual(stack,has(next,"javelin-3"));
  } finally { game.packs=packs; game.user.isGM=gm; }
});
