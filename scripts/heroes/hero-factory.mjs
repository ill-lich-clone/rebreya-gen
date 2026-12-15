import { progressClass, prepareFeatures, originScores } from "./progression.mjs";
import { chooseOrigin } from "../origins/selection.mjs";
import { grantOriginItems, raceDocument } from "../origins/documents.mjs";
import { raceOptions, replaceRace } from "./ancestry.mjs";
import { prepareSpells } from "./spells.mjs";
import { includeExtended } from "../origins/spell-grants.mjs";
import { weaponBonus, weaponKitLoader } from "./weapon-kit.mjs";

const CLASS_NAMES = {
  barbarian: "Варвар", bard: "Бард", fighter: "Воин", wizard: "Волшебник",
  druid: "Друид", cleric: "Жрец", warlock: "Колдун", monk: "Монах",
  paladin: "Паладин", rogue: "Плут", ranger: "Следопыт", sorcerer: "Чародей"
};
const previews = new WeakSet();
export const isHeroPreview = actor => previews.has(actor);
const saves = new WeakMap();
const pending = new WeakMap();
const entries = item => Object.values(item.system.advancement ?? {});
const sourceId = item => item._stats?.compendiumSource ?? item.flags?.dnd5e?.sourceId ?? item.flags?.["rebreya-gen"]?.catalogId;
const normalize = uuid => uuid.replace(/^(Compendium\.dnd5e\.\w+)\.(\w+)$/, "$1.Item.$2");

async function documents(name) {
  const pack = globalThis.game.packs.get("dnd5e." + name);
  if (!pack) throw new Error("Недоступен компендиум dnd5e." + name);
  return (await pack.getDocuments()).map(doc => doc.toObject());
}

/** Read each 2014 compendium once per catalogue. No Actor or world collection is modified. */
export async function loadHeroCatalog() {
  if (globalThis.game?.system?.id !== "dnd5e") throw new Error("Для героев SRD 2014 нужна система dnd5e.");
  const sources = new Map();
  const spells = new Map();
  const heroes = new Map();
  const races = new Map();
  const subclasses = new Map();
  const lists = new Map();
  const classes = [], invocations = [];
  for (const name of ["classes", "subclasses", "classfeatures", "spells", "races"]) {
    for (const item of await documents(name)) {
      if (item.system.source?.rules === "2024") continue;
      const uuid = `Compendium.dnd5e.${name}.Item.${item._id}`;
      (item._stats ??= {}).compendiumSource = uuid;
      sources.set(uuid, item);
      if (item.type === "race") races.set(item.system.identifier, item);
      if (item.type === "spell") spells.set(item.system.identifier, item);
      if (name === "classfeatures" && item.system.type?.subtype === "eldritchInvocation") invocations.push(item);
      if (item.type === "subclass") subclasses.set(item.system.classIdentifier, item);
    }
  }
  function get(uuid) {
    const item = sources.get(normalize(uuid));
    if (!item) throw new Error("В SRD 2014 отсутствует источник " + uuid);
    return item;
  }
  for (const journal of await documents("rules")) {
    for (const page of journal.pages ?? []) {
      if (page.type !== "spells" || page.system.source?.rules === "2024") continue;
      lists.set(page.system.identifier, page.system.spells.map(get));
    }
  }
  for (const hero of await documents("heroes")) {
    const cls = hero.items.find(i => i.type === "class");
    if (!cls || cls.system.source?.rules === "2024") continue;
    const id = cls.system.identifier;
    if (!CLASS_NAMES[id]) continue;
    const current = get(sourceId(cls));
    if (!subclasses.has(id) || (current.system.spellcasting?.ability && !lists.has(id))) {
      throw new Error("Неполные данные класса SRD 2014 — " + CLASS_NAMES[id]);
    }
    heroes.set(id, hero);
  }
  for (const [id, label] of Object.entries(CLASS_NAMES)) {
    if (!heroes.has(id)) throw new Error("Нет стартового персонажа — " + label);
    classes.push({ id, label });
  }
  const allowFeats = globalThis.game.settings?.get?.("dnd5e", "allowFeats") === true;
  const equipWeapons = weaponKitLoader(globalThis.game.packs.get("dnd5e.items"));
  return { classes, heroes, subclasses, spells, lists, invocations, get, allowFeats, equipWeapons, races: raceOptions(races) };
}

// A preview is always rebuilt from the level-one template. Use the installed class's
// current grants/scale definitions and the hero's original advancement answers.
function assemble(catalog, options, describe, enhanced=false) {
  const { classId, name, choices = {} } = options;
  const level = Number(options.level);
  if (!catalog.heroes.has(classId)) throw new Error("Неизвестный класс SRD 2014.");
  if (!Number.isInteger(level) || level < 1 || level > 20) throw new Error("Уровень должен быть от 1 до 20.");
  const actor = structuredClone(catalog.heroes.get(classId));
  delete actor._id;
  delete actor.folder;
  delete actor.ownership;
  delete actor._stats;
  if (name?.trim()) actor.name = name.trim();
  const original = actor.items;
  // The 2014 wizard template has a single, stowed staff. Equip only the
  // draft's sole available weapon and leave every existing Actor untouched.
  const weapons = original.filter(i => i.type === "weapon" && Number(i.system?.quantity ?? 1) > 0);
  if (weapons.length === 1 && weapons[0].system?.equipped === false) weapons[0].system.equipped = true;
  for (const item of original) {
    if (item._stats?.compendiumSource) item._stats.compendiumSource = normalize(item._stats.compendiumSource);
    // The variant human's Grappler feat still points at a monster trait of the same name.
    if (item._stats?.compendiumSource === "Compendium.dnd5e.monsterfeatures.Item.kP9t6MAeUvBBmoM3"
      && item.system.identifier === "grappler") {
      const feat = catalog.get("Compendium.dnd5e.classfeatures.Item.Dop1RcU5UdhSVLYS");
      item.system = structuredClone(feat.system);
      item._stats.compendiumSource = sourceId(feat);
    }
    if (classId === "monk" && item._stats?.compendiumSource === "Compendium.dnd5e.items.Item.GsuvwoekKZatfKwF") {
      const strike = catalog.get("Compendium.dnd5e.classfeatures.Item.eGxoNmSMWKNzChCO");
      item.system = { ...structuredClone(strike.system), equipped: item.system.equipped };
      item._stats.compendiumSource = sourceId(strike);
    }
  }
  const cls = original.find(i => i.type === "class");
  const subclass = original.find(i => i.type === "subclass");
  let race = original.find(i => i.type === "race");
  const answers = new Map(entries(cls).map(a => [a._id, a.value]));
  cls.system = structuredClone(catalog.get(sourceId(cls)).system);
  for (const a of entries(cls)) a.value = answers.get(a._id) ?? {};
  cls.system.levels = level;
  const base = new Map(original.map(i => [sourceId(i), i]));
  // Some starter races still use pre-v11 UUIDs or point to a former embedded
  // ID (Infernal Legacy). Resolve those grants before separating class spells.
  for (const a of entries(race)) {
    if (a.type !== "ItemGrant" && a.type !== "ItemChoice" || a.level > 1) continue;
    const existing = a.type === "ItemChoice" ? a.value?.added?.[0] : a.value?.added;
    const added = {};
    for (const uuid of Object.values(existing ?? {})) {
      const item = base.get(normalize(uuid));
      if (!item) throw new Error("Отсутствует расовое умение " + uuid);
      const origin = race._id + "." + a._id;
      (item.flags ??= {}).dnd5e ??= {};
      Object.assign(item.flags.dnd5e, { sourceId: sourceId(item), advancementOrigin: origin, advancementRoot: origin });
      added[item._id] = sourceId(item);
    }
    if (a.type === "ItemChoice") a.value.added[0] = added;
    else a.value = { added };
  }
  const inherited = item => item.flags?.dnd5e?.advancementOrigin?.startsWith(race._id + ".");
  const initialSpells = original.filter(i => i.type === "spell" && !inherited(i));
  const owned = new Set([cls._id, subclass?._id].filter(Boolean));
  actor.items = original.filter(item => item.type !== "subclass" && !initialSpells.includes(item)
    && !owned.has(item.flags?.dnd5e?.advancementOrigin?.split(".")[0]));
  // The rock gnome has both a stale manual Tinker and the linked race grant.
  actor.items = actor.items.filter(item => sourceId(item) !== "Compendium.dnd5e.races.Item.koRPOLtj8XAFMwnW"
    || inherited(item));
  const descriptors = [];
  const selected = {};
  function pick(id, label, pool, preferred) {
    if (!pool.length) throw new Error("Нет допустимых вариантов — " + label);
    // Changing an earlier answer may invalidate a later one. Fall back in pool order.
    const value = [choices[id], preferred].find(key => key && pool.some(o => o.id === key)) ?? pool[0].id;
    if (describe) descriptors.push({ id, label, value, options: pool });
    selected[id] = value;
    return value;
  }
  function pickItem(id, label, pool, preferred) {
    const uuid = pick(id, label, pool.map(i => ({ id: sourceId(i), label: i.name })), preferred);
    return context.origin.localSpells?.get(uuid) ?? catalog.get(uuid);
  }
  const origin = chooseOrigin({ pick, level, classId, defaultRace: sourceId(race), races: catalog.races, enhanced,
    scores: () => originScores(actor, classId) });
  const chosen = origin.id;
  const changedRace = chosen !== sourceId(race);
  if (changedRace) {
    race = replaceRace({ actor, original: race, selected: origin.source === "srd" ? catalog.get(chosen) : raceDocument(origin), entries, sourceId,
      name, classLabel: CLASS_NAMES[classId] });
  }
  // A racial grant and a class spell can reference the same compendium item.
  const keyOf = (source, racial) => source.type === "spell" && racial ? "race:" + sourceId(source) : sourceId(source);
  const active = new Map(actor.items.map(i => [keyOf(i, inherited(i)), i]));
  const ids = new Set(actor.items.map(i => i._id));
  function add(source, owner, advancement, at) {
    const uuid = sourceId(source);
    const key = keyOf(source, owner === race);
    let item = active.get(key);
    if (!item) {
      item = structuredClone(source);
      // Stable IDs preserve favorites across rebuilds. Only a second copy needs a new ID.
      const preferred = base.get(uuid)?._id ?? source._id;
      item._id = preferred;
      for (let n = 1; ids.has(item._id); n++) {
        const suffix = n.toString(36);
        item._id = preferred.slice(0, 16 - suffix.length) + suffix;
      }
      ids.add(item._id);
      delete item.folder;
      delete item.ownership;
      actor.items.push(item);
      active.set(key, item);
    }
    (item.flags ??= {}).dnd5e ??= {};
    if (!source.flags?.["rebreya-gen"]?.catalogId) item.flags.dnd5e.sourceId = uuid;
    if (advancement) {
      const origin = owner._id + "." + advancement._id;
      Object.assign(item.flags.dnd5e, { advancementOrigin: origin, advancementRoot: origin });
      const added = (advancement.value ??= {}).added ??= {};
      const targets = at === undefined ? added : (added[at] ??= {});
      targets[item._id] = uuid;
    }
    return item;
  }
  const sub = entries(cls).find(a => a.type === "Subclass");
  const owners = [cls];
  if (level >= sub.level) {
    const current = add(catalog.subclasses.get(classId));
    sub.value = { document: current._id, uuid: sourceId(current) };
    owners.push(current);
  }
  const context = { actor, catalog, classId, level, cls, race, changedRace, owners, initialSpells, selected, origin, ids,
    entries, add, pick, pickItem, sourceId };
  progressClass(context);
  // Only an eligible, actually selected feat can rebuild the soul aspects.
  if (!enhanced && origin.race?.mainId === "нефилимы" && context.state.feats.some(f=>f.ix===2702))
    return assemble(catalog,options,describe,true);
  if (origin.extended?.size) includeExtended(context);
  prepareSpells(context);
  prepareFeatures(context);
  const stale = context.spellChecks?.prune(selected);
  if (stale) {
    // Rebuild only when an actual selection lost its prerequisite. Replaying
    // without that answer also removes its grants and dependent choices.
    const next = { ...choices };
    delete next[stale];
    return assemble(catalog, { ...options, choices: next }, describe, enhanced);
  }
  const bonus = weaponBonus(level);
  if (bonus) pick("weaponKit", "Оружие", [
    { id: "level", label: "По уровню (+" + bonus + ")" },
    { id: "starting", label: "Стартовое" }
  ], "level");
  if (actor.system.favorites?.length) {
    const items = new Map(actor.items.map(item => [item._id, item]));
    actor.system.favorites = actor.system.favorites.filter(favorite => {
      if (!favorite.id.startsWith(".Item.")) return true;
      const [, , id, type, key] = favorite.id.split(".");
      const item = items.get(id);
      return item && (type !== "Activity" || item.system.activities?.[key]);
    });
  }
  (actor.flags ??= {})["rebreya-gen"] = { hero: { classId, level, choices: selected } };
  grantOriginItems(context);
  return { actor, descriptors, weapons, bonus };
}

/** One valid, currently selected value per single-choice control. */
export function heroChoices(catalog, options) {
  const { actor, descriptors, weapons, bonus } = assemble(catalog, options, true);
  pending.set(catalog, { actor, weapons, bonus, name: options.name, requested: { ...options.choices } });
  return descriptors;
}

function matches(a, b) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
}

function previewData(catalog, options) {
  const prior = pending.get(catalog);
  // A document may mutate its input. Hand off the completed draft exactly once.
  pending.delete(catalog);
  if (prior && prior.name === options.name) {
    const { classId, level, choices } = prior.actor.flags["rebreya-gen"].hero;
    const next = options.choices ?? {};
    if (options.classId === classId && Number(options.level) === level
      && (matches(next, prior.requested) || matches(next, choices))) return prior;
  }
  return assemble(catalog, options, false);
}

function requirePrepared(actor) {
  // Foundry catches preparation errors in the constructor. A real embedded
  // collection may also omit an invalid Item while retaining its source.
  const invalid = actor.items?.invalidDocumentIds;
  const expected = actor.flags?.["rebreya-gen"]?.hero?.level;
  if (actor.invalid || invalid?.size || actor.effects?.invalidDocumentIds?.size ||
      (invalid && (actor.system.details.level !== expected || !Number.isFinite(actor.system.attributes.hp.max)))) {
    throw new Error("Не удалось подготовить героя в Foundry. Проверьте уровень, хиты и встроенные документы.");
  }
}

export async function buildHero(catalog, options) {
  const Actor = globalThis.CONFIG?.Actor?.documentClass;
  if (!Actor) throw new Error("Нет класса Actor системы dnd5e.");
  const { actor, weapons, bonus } = previewData(catalog, options);
  if (bonus && actor.flags["rebreya-gen"].hero.choices.weaponKit === "level") {
    await catalog.equipWeapons(weapons, bonus);
  }
  const document = new Actor(actor, { temporary: true });
  requirePrepared(document);
  previews.add(document);
  return document;
}

export async function saveHero(actor) {
  if (!globalThis.game?.user?.isGM) throw new Error("Сохранить героя может только мастер.");
  if (!previews.has(actor)) throw new Error("Для сохранения нужен предпросмотр героя.");
  if (!saves.has(actor)) {
    requirePrepared(actor);
    const save = async () => {
      const data = actor.toObject();
      delete data._id;
      const saved = await actor.constructor.create(data, { keepEmbeddedIds: true, renderSheet: false });
      if (!saved) throw new Error("Не удалось сохранить героя.");
      return saved;
    };
    saves.set(actor, save().catch(error => { saves.delete(actor); throw error; }));
  }
  return saves.get(actor);
}
