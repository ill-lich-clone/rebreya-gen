import { createRng } from "../combat/random.mjs";
import { studyInvocations } from "../origins/invocations.mjs";
import { grantPactSpells } from "./spells.mjs";
import { raceGrants, raceTraits } from "./ancestry.mjs";
import { advanceOrigin, applyOrigin, standardScores } from "../origins/documents.mjs";

const PRIMARY = {
  barbarian: "str con dex", bard: "cha dex con", cleric: "wis con str", druid: "wis con dex",
  fighter: "str con dex", monk: "dex wis con", paladin: "str cha con", ranger: "dex wis con",
  rogue: "dex con wis", sorcerer: "cha con dex", warlock: "cha con dex", wizard: "int con dex"
};
const ABILITIES = { str: "Сила", dex: "Ловкость", con: "Телосложение", int: "Интеллект", wis: "Мудрость", cha: "Харизма" };
const SKILLS = {
  acr: "Акробатика", ani: "Уход за животными", arc: "Магия", ath: "Атлетика", dec: "Обман",
  his: "История", ins: "Проницательность", itm: "Запугивание", inv: "Анализ", med: "Медицина",
  nat: "Природа", prc: "Восприятие", prf: "Выступление", per: "Убеждение", rel: "Религия",
  slt: "Ловкость рук", ste: "Скрытность", sur: "Выживание", thief: "Воровские инструменты"
};
const TOOLS = {
  music: "bagpipes drum dulcimer flute horn lute lyre panflute shawm viol",
  art: "alchemist brewer calligrapher carpenter cartographer cobbler cook glassblower jeweler leatherworker mason painter potter smith tinker weaver woodcarver"
};
const LANDS = { forest: "Лес", arctic: "Арктика", coast: "Побережье", desert: "Пустыня", grassland: "Луг", mountain: "Горы", swamp: "Болото" };
const ANCESTORS = { red: "Красный", blue: "Синий", black: "Чёрный", green: "Зелёный", white: "Белый",
  brass: "Латунный", bronze: "Бронзовый", copper: "Медный", gold: "Золотой", silver: "Серебряный" };
const ENEMIES = {
  dragon: "Драконы", giant: "Великаны", fiend: "Исчадия", aberration: "Аберрации",
  beast: "Звери", celestial: "Небожители", construct: "Конструкты", elemental: "Элементали",
  fey: "Феи", monstrosity: "Монстры", ooze: "Слизи", plant: "Растения", undead: "Нежить"
};
const ENEMY_LANGUAGES = {
  dragon: ["draconic"], giant: ["giant"], fiend: ["infernal", "abyssal"], aberration: ["deep", "undercommon"],
  celestial: ["celestial"], elemental: ["aquan", "auran", "ignan", "terran"], fey: ["sylvan"],
  monstrosity: ["draconic", "undercommon"], undead: ["abyssal", "infernal"]
};
const RESISTANCES = {
  fire: "Огонь", acid: "Кислота", cold: "Холод", lightning: "Электричество", necrotic: "Некротическая энергия",
  poison: "Яд", psychic: "Психический урон", radiant: "Излучение", thunder: "Звук", force: "Силовое поле",
  bludgeoning: "Дробящий", piercing: "Колющий", slashing: "Рубящий"
};
const options = values => Object.entries(values).map(([id, label]) => ({ id, label }));
const append = (list, key) => { if (!list.includes(key)) list.push(key); };

// The 2014 race has two independent advancements for one decision. Keep the
// starter's embedded ID so that the breath weapon stays on the favorites bar.
function chooseDragonbornAncestry({ actor, race, catalog, entries, pickItem, sourceId, add }) {
  const grant = entries(race).find(a => a.type === "ItemChoice" && a.configuration.type === "feat");
  const trait = entries(race).find(a => a.type === "Trait" &&
    (a.value.chosen.some(v => v.startsWith("dr:")) || a.configuration.choices.some(c => c.pool[0]?.startsWith("dr:"))));
  const [id, previous] = Object.entries(grant.value.added[0] ?? {})[0] ?? [];
  const pool = grant.configuration.pool.map(({ uuid }) => catalog.get(uuid));
  const selected = pickItem("dragonbornAncestry", "Драконий предок драконорождённого", pool, previous);
  if (sourceId(selected) === previous) return;
  if (!id) add(selected, race, grant, 0);
  else {
    const breath = actor.items.find(item => item._id === id);
    const { name, img, system, effects } = structuredClone(selected);
    Object.assign(breath, { name, img, system, effects });
    breath._stats.compendiumSource = breath.flags.dnd5e.sourceId = grant.value.added[0][id] = sourceId(selected);
  }
  const damage = Object.values(selected.system.activities).find(activity => activity.type === "save").damage.parts[0].types[0];
  const old = trait.value.chosen[0]?.slice(3);
  actor.system.traits.dr.value = actor.system.traits.dr.value.filter(type => type !== old);
  append(actor.system.traits.dr.value, damage);
  trait.value.chosen = ["dr:" + damage];
}

export function originScores(actor, classId) {
  return standardScores(actor, PRIMARY[classId].split(" "));
}

function improve({ actor, classId, cls, add, catalog, pick, sourceId, origin }, a) {
  const abilities = actor.system.abilities;
  // Grappler is the only optional feat in this SRD. Its 2014 prerequisite is Strength 13.
  if (origin.source !== "rebreya" && origin.decisions?.gift !== "grappler" && catalog.allowFeats &&
      abilities.str.value >= 13 && !actor.items.some(i => i.system.identifier === "grappler")) {
    const feat = catalog.get("Compendium.dnd5e.classfeatures.Item.Dop1RcU5UdhSVLYS");
    const selected = pick("improvement-" + a.level, "Развитие · ур. " + a.level, [
      { id: "asi", label: "Повышение характеристик" }, { id: sourceId(feat), label: "Борец" }
    ]);
    if (selected !== "asi") {
      const item = add(feat, cls, a);
      a.value = { type: "feat", feat: { [item._id]: sourceId(item) } };
      return;
    }
  }
  const order = new Set([...PRIMARY[classId].split(" "), ...Object.keys(ABILITIES)]);
  const assignments = {};
  for (let slot = 1; slot <= a.configuration.points; slot++) {
    const pool = [...order].filter(id => abilities[id].value < (origin?.source==="rebreya" ? Math.max(20,abilities[id].max||0) : 20) && (assignments[id] ?? 0) < a.configuration.cap);
    const id = pick(`asi-${a.level}-${slot}`, `Повышение характеристики · ур. ${a.level} · ${slot}`,
      pool.map(id => ({ id, label: `${ABILITIES[id]} ${abilities[id].value} → ${abilities[id].value + 1}` })));
    abilities[id].value++;
    assignments[id] = (assignments[id] ?? 0) + 1;
  }
  a.value = { type: "asi", assignments };
}

function applyTrait({ actor, pick, origin }, a) {
  const { skills, tools, traits, abilities } = actor.system;
  const expertise = a.configuration.mode === "expertise";
  const prior = a.value?.chosen ?? [];
  const chosen = [...a.configuration.grants];
  for (const grant of chosen) {
    const [type, key] = grant.split(":");
    if (type === "saves") abilities[key].proficient = 1;
    else if (["di", "ci"].includes(type)) append(traits[type].value, key);
  }
  const keyOf = id => id.split(":").at(-1);
  const isTool = id => id.startsWith("tool:");
  const bag = id => isTool(id) ? tools : skills;
  for (const { count, pool } of a.configuration.choices) {
    const expanded = pool.flatMap(id => {
      if (id === "skills:*") return Object.keys(skills).map(k => "skills:" + k);
      if (id.endsWith(":*")) return TOOLS[id.split(":")[1]].split(" ").map(k => id.slice(0, -1) + k);
      return [id];
    });
    for (let i = 0; i < count; i++) {
      let legal = expanded.filter(id => (bag(id)[keyOf(id)]?.value ?? 0) === (expertise ? 1 : 0));
      // The starter may already own the whole class list after the species grants.
      // Only then replace a duplicate proficiency with another of the same kind.
      if (!legal.length && origin.source !== "srd" && expanded.every(id => id.startsWith("skills:"))) {
        legal = Object.keys(skills).filter(k => (skills[k].value ?? 0) === (expertise ? 1 : 0))
          .map(k => "skills:" + k);
        if (!legal.length) {
          origin.notes.add("Все доступные навыки уже выбраны · уровень " + a.level);
          break;
        }
      }
      const title = expertise ? "Компетентность" : isTool(pool[0]) ? "Инструмент" : "Навык";
      const id = pick(`trait-${a._id}-${i}`, `${title} · ур. ${a.level} · ${i + 1}`,
        legal.map(id => ({ id, label: SKILLS[keyOf(id)] ?? keyOf(id) })), prior[i]);
      const key = keyOf(id);
      const target = bag(id)[key] ??= { ability: globalThis.CONFIG?.DND5E?.tools?.[key]?.ability ?? "int" };
      target.value = expertise ? 2 : 1;
      chosen.push(id);
    }
  }
  a.value = { chosen };
}

function prepareTraits(ctx, traits) {
  const { actor } = ctx;
  // Drop exactly the starter's class answers. Background, race and other
  // proficiencies are still present and cannot be picked a second time.
  for (const a of [...traits].reverse()) {
    if (a.level !== 1) continue;
    for (const id of a.value?.chosen ?? []) {
      const key = id.split(":").at(-1);
      const expertise = a.configuration.mode === "expertise";
      if (id.startsWith("skills:")) actor.system.skills[key].value = expertise ? 1 : 0;
      if (id.startsWith("tool:") && a.configuration.choices.length) {
        if (expertise) actor.system.tools[key].value = 1;
        else delete actor.system.tools[key];
      }
    }
  }
  if (ctx.origin.source !== "srd") return applyOrigin(ctx, ctx.origin.scores, SKILLS);
  if (ctx.changedRace) raceTraits(ctx, SKILLS);
  for (const a of traits) applyTrait(ctx, a);
}

function customChoices({ actor, classId, level, pick, selected }) {
  if (classId === "sorcerer") pick("dragonAncestor", "Драконий предок", options(ANCESTORS));
  if (classId === "druid" && level >= 3) pick("land", "Заклинания круга", options(LANDS));
  if (classId === "warlock" && level >= 10) {
    const resistance = pick("fiendishResilience", "Устойчивость исчадия", options(RESISTANCES));
    append(actor.system.traits.dr.value, resistance);
  }
  if (classId !== "ranger") return;
  function chooseDistinct(prefix, label, levels, values) {
    const seen = new Set();
    for (const at of levels) {
      if (at > level) break;
      const pool = options(values).filter(o => !seen.has(o.id));
      seen.add(pick(prefix + "-" + at, `${label} · ур. ${at}`, pool));
    }
  }
  chooseDistinct("terrain", "Избранная местность", [1, 6, 10], { ...LANDS, underdark: "Подземье" });
  chooseDistinct("favoredEnemy", "Избранный враг", [1, 6, 14], ENEMIES);
  const languages = actor.system.traits.languages.value;
  for (const at of [1, 6, 14]) {
    if (at > level) break;
    const enemy = selected["favoredEnemy-" + at];
    const pool = (ENEMY_LANGUAGES[enemy] ?? []).filter(id => !languages.includes(id));
    if (pool.length) languages.push(pick("language-" + at, "Язык врага · ур. " + at, pool.map(id => ({ id, label: id }))));
  }
}

// The old starter predates the Hill Dwarf's third mandatory grant.
// Use its actual advancement and effect when available, without adding a second HP bonus.
function grantDwarvenToughness({race,catalog,sourceId,entries,add}) {
  const current = entries(catalog.get(sourceId(race)));
  for (const step of entries(race)) {
    if (step.type !== "ItemGrant" || step.level > 1) continue;
    const original = current.find(a => a._id === step._id && a.type === step.type);
    const grant = original?.configuration.items.find(i =>
      !i.optional && catalog.get(i.uuid).system.identifier === "dwarven-toughness");
    if (!grant) continue;
    const source = catalog.get(grant.uuid);
    if (!step.configuration.items.some(i => catalog.get(i.uuid) === source))
      step.configuration.items.push(structuredClone(grant));
    const feat = add(source, race, step);
    return feat.effects?.some(e => e.transfer && !e.disabled && e.system?.changes?.some(c =>
      c.key === "system.attributes.hp.bonuses.level" && c.type === "add" && Number(c.value) === 1));
  }
  return false;
}

export function progressClass(ctx) {
  const { actor, classId, level, cls, owners, entries, catalog, add, race } = ctx;
  const custom = ctx.origin.source !== "srd";
  if (ctx.changedRace && !custom) raceGrants(ctx, PRIMARY[classId], ABILITIES);
  if (race.system.identifier === "dragonborn") chooseDragonbornAncestry(ctx);
  const all = owners.flatMap(owner => entries(owner).map(a => ({ owner, a })))
    .filter(({ a }) => a.classRestriction !== "secondary" && a.level <= level)
    .sort((x, y) => x.a.level - y.a.level || Number(x.a.configuration.mode === "expertise") - Number(y.a.configuration.mode === "expertise"));
  prepareTraits(ctx, all.filter(({ a }) => a.type === "Trait").map(({ a }) => a));
  let cursor = 0;
  for (let at = 1; at <= level; at++) {
    let improvement;
    while (cursor < all.length && all[cursor].a.level <= at) {
      const { owner, a } = all[cursor++];
      if (a.type === "AbilityScoreImprovement") improvement = a;
      if (custom && a.type === "Trait") applyTrait(ctx, a);
      if (a.type === "ItemGrant") {
        a.value = { added: {} };
        for (const item of a.configuration.items) add(catalog.get(item.uuid), owner, a);
      }
    }
    if (custom && advanceOrigin(ctx, at, improvement)) continue;
    if (improvement) improve(ctx, improvement);
  }
  if (classId === "barbarian" && level === 20) {
    for (const id of ["str", "con"]) {
      actor.system.abilities[id].max = 24;
      actor.system.abilities[id].value += 4;
    }
  }
  if (classId === "fighter" && level >= 3) actor.flags.dnd5e.weaponCriticalThreshold = level >= 15 ? 18 : 19;
  if (classId === "bard" && level >= 5) {
    const inspiration = actor.items.find(i => i.system.identifier === "bardic-inspiration");
    inspiration.system.uses.recovery = [{ period: "sr", type: "recoverAll" }];
  }
  const hp = entries(cls).find(a => a.type === "HitPoints");
  hp.value = { 1: "max" };
  const die = Number((cls.system.hd?.denomination ?? cls.system.hitDice).slice(1));
  const mod = Math.floor((actor.system.abilities.con.value - 10) / 2);
  const dwarf = race.system.identifier === "hill-dwarf";
  const transferred = dwarf && grantDwarvenToughness(ctx);
  const bonus = Number(classId === "sorcerer") + Number(dwarf) + (ctx.origin.hpPerLevel ?? 0);
  const health = actor.system.attributes.hp;
  const dice = ctx.origin.hitDice;
  let base = die + mod;
  for (let n = 2; n <= level; n++) {
    let value = "avg";
    if (dice && n >= dice.from) {
      // Comparing two builds or changing the final level must not reroll past levels.
      const rng = createRng("tough:" + classId, n);
      value = 0;
      for (let k = 0; k < dice.count; k++) value = Math.max(value, 1 + Math.floor(rng() * die));
    }
    hp.value[n] = value;
    base += Math.max(1, (value === "avg" ? die / 2 + 1 : value) + mod);
  }
  // dnd5e multiplies the per-level bonus by character level when preparing HP.
  if (bonus) health.bonuses.level = String(bonus - Number(!!transferred) || "");
  health.max = null;
  if (ctx.origin.hpBonus) health.bonuses.overall = String(ctx.origin.hpBonus);
  health.value = base + bonus * level + (ctx.origin.hpBonus ?? 0);
  const xp = globalThis.CONFIG?.DND5E?.CHARACTER_EXP_LEVELS?.[level - 1];
  if (xp !== undefined) actor.system.details.xp.value = xp;
  customChoices(ctx);
}

const PACT_REQUIREMENTS = {
  "chains-of-carceri": "chain", "voice-of-the-chain-master": "chain",
  "book-of-ancient-secrets": "tome", lifedrinker: "blade", "thirsting-blade": "blade"
};

function eligible(item, at, has, blastAt) {
  const id = item.system.identifier;
  if (item.system.type?.subtype !== "eldritchInvocation") return true;
  const minimum = Number(item.system.requirements?.match(/\d+/)?.[0] ?? 2);
  if (at < minimum) return false;
  if (PACT_REQUIREMENTS[id]) return has("pact-of-the-" + PACT_REQUIREMENTS[id]);
  return !["agonizing-blast", "eldritch-spear", "repelling-blast"].includes(id)
    || blastAt <= at || (at >= 3 && has("pact-of-the-tome") && has("eldritch-blast"));
}

export function prepareFeatures(ctx) {
  const { actor, owners, catalog, level, entries, sourceId, pickItem, add } = ctx;
  const selected = new Set();
  const has = id => actor.items.some(i => i.system.identifier === id);
  for (let at = 1; at <= level; at++) {
    for (const owner of owners) {
      for (const a of entries(owner)) {
        if (a.type !== "ItemChoice" || a.configuration.type !== "feat") continue;
        const count = a.configuration.choices[at]?.count;
        if (!count) continue;
        const prior = Object.values(a.value?.added?.[at] ?? {});
        a.value ??= {};
        (a.value.added ??= {})[at] = {};
        const pool = a.configuration.pool.map(({ uuid }) => catalog.get(uuid));
        if (ctx.styles?.has(at) && (a.title === "Fighting Style" ||
          pool.some(item => item.system.type?.subtype === "fightingStyle"))) continue;
        for (let i = 0; i < count; i++) {
          const legal = pool.filter(item => !selected.has(sourceId(item)) && eligible(item, at, has, ctx.blastAt));
          const item = pickItem(`feat-${a._id}-${at}-${i}`, `${a.title || owner.name} · ур. ${at} · ${i+1}`, legal, prior[i]);
          const feature = add(item, owner, a, at);
          if (ctx.classId === "warlock") grantPactSpells(ctx, feature, at);
          selected.add(sourceId(item));
        }
      }
    }
  }
  studyInvocations(ctx, has, eligible);
  if (has("beguiling-influence")) {
    for (const skill of ["dec", "per"]) actor.system.skills[skill].value ||= 1;
  }
  // Compendium UUIDs and identifier references must resolve to one embedded resource.
  const targets = new Map();
  for (const item of actor.items) {
    targets.set(sourceId(item), item._id);
    targets.set(item.type + ":" + item.system.identifier, item._id);
  }
  for (const item of actor.items) {
    for (const activity of Object.values(item.system.activities ?? {})) {
      for (const cost of activity.consumption?.targets ?? []) {
        if (cost.type === "itemUses" && cost.target && targets.has(cost.target)) cost.target = targets.get(cost.target);
      }
    }
  }
}
