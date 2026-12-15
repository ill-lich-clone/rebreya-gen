const races = {
  human: "Человек", "hill-dwarf": "Холмовой дварф", "high-elf": "Высший эльф",
  "lightfoot-halfling": "Легконогий полурослик", "rock-gnome": "Скальный гном",
  "half-elf": "Полуэльф", "half-orc": "Полуорк", dragonborn: "Драконорождённый", tiefling: "Тифлинг"
};
const languages = {
  common: "Общий", elvish: "Эльфийский", dwarvish: "Дварфский", halfling: "Полуросликов",
  gnomish: "Гномий", giant: "Великаний", orc: "Орочий", goblin: "Гоблинский",
  draconic: "Драконий", celestial: "Небесный", infernal: "Инфернальный", abyssal: "Бездны",
  deep: "Глубинная речь", primordial: "Первичный", sylvan: "Сильван", undercommon: "Подземный"
};
const tools = { brewer: "Инструменты пивовара", mason: "Инструменты каменщика", smith: "Инструменты кузнеца" };
const keyOf = id => id.split(":").at(-1);
const push = (list, key) => { if (!list.includes(key)) list.push(key); };
const listFor = (traits, kind) => traits[kind === "weapon" ? "weaponProf" : kind]?.value;
const fixedScores = a => Object.fromEntries(Object.entries(a.configuration.fixed).filter(([, n]) => n > 0));

export function raceOptions(items) {
  return Object.entries(races).filter(([key]) => items.has(key))
    .map(([key, label]) => ({ id: items.get(key)._stats.compendiumSource, label }));
}

// Starter Actors already include their race's proficiencies. Remove just those grants,
// preserving an independently granted proficiency from the background or class.
function removeTraits(actor, old, entries) {
  const { skills, tools, traits } = actor.system;
  const retained = new Set();
  for (const owner of actor.items) {
    if (!["class", "background"].includes(owner.type)) continue;
    for (const step of entries(owner)) if (step.type === "Trait" && step.configuration.mode !== "expertise")
      for (const grant of step.value?.chosen ?? []) retained.add(grant);
  }
  for (const a of entries(old)) {
    if (a.type !== "Trait") continue;
    for (const id of a.value?.chosen ?? []) {
      if (retained.has(id)) continue;
      const key = keyOf(id), kind = id.split(":")[0];
      if (kind === "skills") skills[key].value = 0;
      else if (kind === "tool") delete tools[key];
      else {
        const list = listFor(traits, kind);
        const i = list?.indexOf(key) ?? -1;
        if (i >= 0) list.splice(i, 1);
      }
    }
  }
}

export function replaceRace({ actor, original, selected, entries, sourceId, name, classLabel }) {
  removeTraits(actor, original, entries);
  const race = structuredClone(selected);
  race._id = original._id;
  delete race.folder;
  delete race.ownership;
  const source = sourceId(race);
  if (source) ((race.flags ??= {}).dnd5e ??= {}).sourceId = source;
  const { system, prototypeToken } = actor;
  const oldRoot = original._id + ".";
  actor.items = actor.items.filter(i => !i.flags?.dnd5e?.advancementOrigin?.startsWith(oldRoot) &&
    !(original.system.identifier === "human" && sourceId(i) === "Compendium.dnd5e.classfeatures.Item.Dop1RcU5UdhSVLYS"));
  actor.items[actor.items.indexOf(original)] = race;
  system.details.race = race._id;
  const { movement, senses } = system.attributes;
  if (movement.speeds) movement.speeds.walk = "";
  else movement.walk = null;
  (senses.ranges ?? senses).darkvision = null;
  if (original.system.identifier === "hill-dwarf") system.attributes.hp.bonuses.level = "";
  const size = entries(race).find(a => a.type === "Size");
  system.traits.size = size.value.size = size.configuration.sizes[0];
  actor.name = name?.trim() || (races[race.system.identifier] ?? race.name) + " · " + classLabel;
  if (prototypeToken) {
    prototypeToken.name = actor.name;
    const dark = Number((race.system.senses?.ranges ?? race.system.senses)?.darkvision || 0);
    if (prototypeToken.sight) Object.assign(prototypeToken.sight, { visionMode: dark ? "darkvision" : "basic", range: dark || 5 });
  }
  return race;
}

// This path is used only for a different race. Starter scores and advancement
// answers stay byte-for-byte intact when the class's preset race is selected.
export function raceGrants(ctx, priority, labels) {
  const { race, actor, entries, catalog, add, pick } = ctx;
  const all = entries(race);
  for (const step of all) {
    if (step.type !== "ItemGrant" || step.level > 1) continue;
    step.value = { added: {} };
    for (const item of step.configuration.items) if (!item.optional) add(catalog.get(item.uuid), race, step);
  }
  const step = all.find(a => a.type === "AbilityScoreImprovement");
  const assignments = fixedScores(step);
  const scores = actor.system.abilities;
  const order = [...new Set([...priority.split(" "), ...Object.keys(labels).sort((a, b) => scores[b].value - scores[a].value)])];
  if (race.system.identifier === "half-elf") {
    for (let n = 0; n < 2; n++) {
      const pool = order.filter(id => !assignments[id]).map(id => ({ id, label: labels[id] }));
      assignments[pick("race-asi-" + n, "Повышение характеристики полуэльфа · " + (n + 1), pool)] = 1;
    }
  }
  step.value = { type: "asi", assignments };
  const standard = [15, 14, 13, 12, 10, 8];
  for (const [i, id] of order.entries()) scores[id].value = standard[i] + (assignments[id] || 0);
}

// Apply after clearing old class choices and before choosing proficiency or expertise.
export function raceTraits(ctx, skills) {
  const { race, actor, entries, pick } = ctx;
  const system = actor.system, traits = system.traits;
  let skill = 0;
  const chooseSkill = () => {
    const pool = Object.entries(skills).filter(([k]) => system.skills[k]?.value === 0)
      .map(([k, label]) => ({ id: "skills:" + k, label }));
    return pick("race-skill-" + skill++, "Навык расы · " + skill, pool);
  };
  for (const a of entries(race)) {
    if (a.type !== "Trait") continue;
    const chosen = [];
    const apply = id => {
      let key = keyOf(id);
      const type = id.split(":")[0];
      if (type === "skills") {
        if (system.skills[key].value) {
          id = chooseSkill();
          key = keyOf(id);
        }
        system.skills[key].value = 1;
      } else if (type === "tool") {
        system.tools[key] ??= { ability: globalThis.CONFIG?.DND5E?.tools?.[key]?.ability ?? "int", value: 1 };
      } else push(listFor(traits, type), key);
      chosen.push(id);
    };
    for (const id of a.configuration.grants) apply(id);
    for (const { pool, count } of a.configuration.choices) {
      for (let i = 0; i < count; i++) {
        if (pool.includes("skills:*")) apply(chooseSkill());
        else if (pool.includes("languages:*")) {
          const options = Object.entries(languages).filter(([id]) => !traits.languages.value.includes(id))
            .map(([id, label]) => ({ id, label }));
          const id = pick("race-language", "Дополнительный язык расы", options);
          const kind = ["draconic","celestial","infernal","abyssal","deep","primordial","sylvan","undercommon"].includes(id)
            ? "exotic" : "standard";
          apply("languages:" + kind + ":" + id);
        } else if (pool[0].startsWith("tool:")) {
          const legal = pool.filter(id => !system.tools[keyOf(id)]?.value);
          apply(pick("race-tool", "Инструменты дварфа", legal.map(id => ({ id, label: tools[keyOf(id)] }))));
        } else if (pool[0].startsWith("dr:")) {
          // Dragon ancestry already selected the matching defense.
          apply(a.value.chosen[0]);
        }
      }
    }
    a.value = { chosen };
  }
}
