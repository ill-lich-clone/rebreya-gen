// 2014 progression, also used outside a running client by the pack checks.
const SLOT_ROWS = ["2", "3", "42", "43", "432", "433", "4331", "4332", "43331", "43332",
  "433321", "433321", "4333211", "4333211", "43332111", "43332111", "433321111",
  "433331111", "433332111", "433332211"];
const CIRCLES = ["arctic", "coast", "desert", "forest", "grassland", "mountain", "swamp"];
const PREFERRED = [
  "eldritch-blast", "fire-bolt", "sacred-flame", "produce-flame", "vicious-mockery", "ray-of-frost",
  "hunters-mark", "bless", "healing-word", "shield", "magic-missile", "guiding-bolt", "cure-wounds",
  "spiritual-weapon", "misty-step", "scorching-ray", "hold-person", "shatter", "spike-growth", "aid",
  "fireball", "spirit-guardians", "counterspell", "lightning-bolt", "call-lightning", "hypnotic-pattern",
  "banishment", "blight", "greater-invisibility", "polymorph", "flame-strike", "cone-of-cold",
  "mass-cure-wounds", "hold-monster", "chain-lightning", "heal", "disintegrate", "finger-of-death",
  "fire-storm", "power-word-stun", "sunburst", "meteor-swarm", "mass-heal", "power-word-kill"
];
const priority = new Map(PREFERRED.map((key, i) => [key, i]));
const rank = item => priority.get(item.system.identifier) ?? PREFERRED.length;
const byRank = (a, b) => rank(a) - rank(b) || b.system.level - a.system.level || a._id.localeCompare(b._id);
const byLevel = (a, b) => b.system.level - a.system.level || byRank(a, b);
const isCantrip = item => item.system.level === 0;
const scale = (a, at) => Object.entries(a?.configuration.scale ?? {})
  .filter(([level]) => level <= at).at(-1)?.[1]?.value ?? 0;
const casterLevel = (id, n) => ["paladin", "ranger"].includes(id) ? n === 1 ? 0 : Math.ceil(n / 2) : n;
const maxSpell = (id, n) => Math.min(id === "warlock" ? 5 : 9, Math.ceil(casterLevel(id, n) / 2));

function restoreSlots(ctx) {
  const { actor, classId, level } = ctx;
  const { spells } = actor.system;
  const caster = casterLevel(classId, level);
  const row = globalThis.CONFIG?.DND5E?.SPELL_SLOT_TABLE?.[caster - 1] ?? SLOT_ROWS[caster - 1] ?? [];
  const pact = classId === "warlock";
  for (let k = 1; k <= 9; k++) spells["spell" + k].value = pact ? 0 : Number(row[k - 1] ?? 0);
  spells.pact.value = !pact ? 0 : level === 1 ? 1 : level < 11 ? 2 : level < 17 ? 3 : 4;
}

// SRD 2014 publishes these lists as spell UUID tables on the granting Item.
function linkedSpells(ctx, id, expected) {
  const item = ctx.actor.items.find(i => i.system.identifier === id);
  // Localized packs can retain the legacy @Compendium link syntax.
  const links = item?.system.description.value.matchAll(/(?:@UUID\[Compendium\.|@Compendium\[)dnd5e\.spells\.(?:Item\.)?(\w+)\]/g);
  const result = Array.from(links ?? [], m => ctx.catalog.get("Compendium.dnd5e.spells.Item." + m[1]));
  if (result.length !== expected) throw new Error("Неполный список заклинаний SRD 2014 — " + id);
  return result;
}

function permanentSpells(ctx) {
  const { classId, level, selected } = ctx;
  if (classId === "cleric") return linkedSpells(ctx, "life-domain", 10).slice(0, 2 * Math.ceil(level / 2));
  if (classId === "paladin" && level >= 3) {
    return linkedSpells(ctx, "oath-of-devotion", 10).slice(0, 2 * maxSpell(classId, level));
  }
  if (classId === "druid" && level >= 3) {
    const start = CIRCLES.indexOf(selected.land) * 8;
    return linkedSpells(ctx, "circle-spells", 56).slice(start, start + 2 * Math.min(4, Math.floor((level - 1) / 2)));
  }
  return [];
}

export function configure(item, source, method, prepared = 1, ability) {
  const s = item.system;
  delete s.preparation;
  Object.assign(s, { method, prepared, sourceItem: source.type + ":" + source.system.identifier });
  if (ability) s.ability = ability;
  // A few legacy spell effects still transfer to the owner just for knowing
  // the spell. Keep them on the cast, leaving enchantments and riders intact.
  const passive = item.effects?.filter(e => e.type === "base" && e.transfer && !e.disabled) ?? [];
  for (const effect of passive) effect.transfer = false;
  if (passive.length === 1) {
    const activities = Object.values(s.activities);
    const cast = activities.find(a => a.type === "utility");
    const id = passive[0]._id;
    if (cast && !activities.some(a => a.effects?.some(link => link._id === id))) {
      (cast.effects ??= []).push({ _id: id });
    }
  }
  return item;
}

export function limitedCast(item, period, allowSlot = false) {
  const s = item.system;
  s.uses = { max: "1", spent: 0, recovery: [{ period, type: "recoverAll" }] };
  for (const a of Object.values(s.activities)) {
    if (!a.consumption?.spellSlot) continue;
    const targets = [{ type: "itemUses", target: "", value: "1" }];
    if (allowSlot) addFreeCast(item, a, targets);
    else {
      a.consumption.spellSlot = false;
      a.consumption.targets.push(...targets);
    }
  }
}

// Keep ordinary prepared casting alongside Spell Mastery / Signature Spells.
function addFreeCast(item, activity, targets) {
  const id = "free" + activity._id.slice(4);
  item.system.activities[id] = {
    _id: id, type: "forward", name: item.name + " (без ячейки)", activity: { id: activity._id },
    consumption: { spellSlot: false, targets }, sort: (activity.sort ?? 0) + 1
  };
}

function racialSpells(ctx) {
  const { actor, catalog, race, entries, add, level, pickItem } = ctx;
  for (const a of entries(race)) {
    if (a.type === "ItemGrant" && a.level <= 1) {
      for (const [id, uuid] of Object.entries(a.value.added)) {
        if (!uuid.includes(".spells.")) continue;
        a.value.ability = a.configuration.spell.ability[0];
        configure(actor.items.find(i => i._id === id), race, "innate", 2, a.value.ability);
      }
    }
    if (a.type === "ItemGrant" && a.level > 1 && a.level <= level) {
      for (const { uuid } of a.configuration.items) {
        const item = add(catalog.get(uuid), race, a);
        a.value.ability = a.configuration.spell.ability[0];
        configure(item, race, "innate", 2, a.value.ability);
        // Infernal Legacy casts the spell at second level without a slot.
        // Bake the single upcast into this embedded copy's base damage.
        if (race.system.identifier === "tiefling" && item.system.identifier === "hellish-rebuke"
          && item.system.level === 1) {
          const save = Object.values(item.system.activities).find(activity => activity.type === "save");
          const part = save.damage.parts[0];
          part.number += part.scaling.number;
          item.system.level = 2;
        }
        limitedCast(item, a.configuration.spell.uses.per);
      }
    }
    if (a.type !== "ItemChoice" || a.configuration.type !== "spell") continue;
    const [previous, source] = Object.entries(a.value.added[0] ?? {})[0] ?? [];
    const spell = pickItem("race-cantrip", "Заговор высшего эльфа", catalog.lists.get("wizard").filter(isCantrip), source);
    if (ctx.sourceId(spell) !== source) actor.items = actor.items.filter(item => item._id !== previous);
    a.value.added[0] = {};
    a.value.ability = a.configuration.spell.ability[0];
    configure(add(spell, race, a, 0), race, "innate", 2, a.value.ability);
  }
}

// These invocations confer casting without adding a separate spell Item.
const invocationSpells = new Map([
  ["fiendish-vigor", "false-life"], ["minions-of-chaos", "conjure-elemental"],
  ["whispers-of-the-grave", "speak-with-dead"], ["sign-of-ill-omen", "bestow-curse"]
]);

/** Bonus pact spells don't consume class spells-known or cantrip slots. */
export function grantPactSpells(ctx, feature, at) {
  const { actor, catalog, pickItem, add, sourceId } = ctx;
  const id = feature.system.identifier;
  if (ctx.spellChecks && invocationSpells.has(id)) {
    const spell = catalog.spells.get(invocationSpells.get(id));
    if (spell) ctx.spellChecks.learn(spell, at);
  }
  if (id === "pact-of-the-chain") {
    const [spell] = linkedSpells(ctx, id, 1);
    ctx.spellChecks?.learn(spell, at);
    configure(add(spell), feature, "pact", 2, "cha");
    return;
  }
  if (!["pact-of-the-tome", "book-of-ancient-secrets"].includes(id)) return;
  const tome = id === "pact-of-the-tome";
  const known = new Set(actor.items.map(sourceId));
  const pool = catalog.lists.get("").filter(i => tome ? isCantrip(i)
    : i.system.level === 1 && i.system.properties.includes("ritual")).sort(byRank);
  for (let i = 1; i <= (tome ? 3 : 2); i++) {
    const label = tome ? "Заговор из книги теней" : "Ритуал из книги теней";
    const spell = pickItem(id + "-" + i, label + " · " + i, pool.filter(s => !known.has(sourceId(s))));
    known.add(sourceId(spell));
    ctx.spellChecks?.learn(spell, at);
    configure(add(spell), feature, tome ? "pact" : "ritual", 2, "cha");
  }
}

function chooseCantrips(ctx, pool, known) {
  const { classId, cls, add, initialSpells, level, entries, sourceId, pickItem } = ctx;
  const count = entries(cls).find(a => a.configuration.identifier === "cantrips-known");
  const initial = initialSpells.filter(isCantrip);
  for (let at = 1; at <= level; at++) {
    const n = scale(count, at) + Number(classId === "druid" && at >= 2);
    while (known.size < n) {
      const index = known.size;
      const legal = pool.filter(item => isCantrip(item) && !known.has(item));
      const spell = pickItem("cantrip-" + index, `Заговор · ур. ${at} · ${index + 1}`,
        legal, initial[index] && sourceId(initial[index]));
      known.add(spell);
      ctx.spellChecks?.learn(spell, at);
      if (classId === "warlock" && spell.system.identifier === "eldritch-blast") ctx.blastAt = at;
      configure(add(spell), cls, classId === "warlock" ? "pact" : "spell");
    }
  }
}

function extraClassSpell(ctx) {
  return ctx.state?.feats.some(f => f.ix === 1316) ? 1 : 0;
}

function chooseKnown(ctx, pool, known) {
  const { classId, cls, level, entries, owners, catalog, pickItem, add, initialSpells, sourceId } = ctx;
  const wizard = classId === "wizard";
  const scaleKnown = entries(cls).find(a => a.configuration.identifier === "spells-known");
  const initial = initialSpells.filter(i => !isCantrip(i));
  const book = [];
  const special = owners.flatMap(owner => entries(owner).filter(a => a.type === "ItemChoice" && a.configuration.type === "spell")
    .map(a => ({ owner, a })));
  const fullList = classId === "bard" ? [...catalog.lists.get("")].sort(byLevel) : [];
  for (let at = 1; at <= level; at++) {
    const max = maxSpell(classId, at);
    const bardSecrets = classId === "bard" ? [10, 14, 18].filter(n => n <= at).length * 2 : 0;
    const count = (wizard ? 6 + 2 * (at - 1) : scale(scaleKnown, at) - bardSecrets)
      + (at === level ? extraClassSpell(ctx) : 0);
    while (book.length < count) {
      const index = book.length;
      let legal = pool.filter(i => !known.has(i) && i.system.level > 0 && i.system.level <= max);
      // Even a manually curated book must leave room for the two mastery
      // levels and two distinct level-three signature spells.
      if (wizard && level >= 18) {
        const required = [];
        if (!book.some(i => i.system.level === 2)) required.push(2);
        if (level === 20) for (let i = book.filter(i => i.system.level === 3).length; i < 2; i++) required.push(3);
        if (required.length >= 6 + 2 * (level - 1) + extraClassSpell(ctx) - index) legal = legal.filter(i => required.includes(i.system.level));
      }
      const label = wizard ? "Книга" : "Известное заклинание";
      const spell = pickItem(`known-${index}`, `${label} · ур. ${at} · ${index + 1}`,
        legal, initial[index] && sourceId(initial[index]));
      known.add(spell);
      book.push(spell);
      ctx.spellChecks?.learn(spell, at);
      configure(add(spell), cls, classId === "warlock" ? "pact" : "spell", wizard ? 0 : 1);
    }
    if (wizard) continue;
    for (const { owner, a } of special) {
      const n = a.configuration.choices[at]?.count ?? 0;
      const arcanum = classId === "warlock";
      for (let slot = 0; slot < n; slot++) {
        const legal = (arcanum ? pool : fullList).filter(item => !known.has(item) &&
          (arcanum ? item.system.level === Number(a.configuration.restriction.level) : item.system.level <= max));
        const spell = pickItem(`special-${a._id}-${at}-${slot}`, `${a.title} · ур. ${at} · ${slot + 1}`, legal);
        known.add(spell);
        const item = configure(add(spell, owner, a, at), cls, arcanum ? "atwill" : "spell", arcanum ? 2 : 1);
        ctx.spellChecks?.learn(spell, at);
        if (arcanum) limitedCast(item, "lr");
      }
    }
  }
  return book;
}

function availableLevel(classId, tier) {
  return ["ranger", "paladin"].includes(classId) ? Math.max(2, tier * 4 - 3) : Math.max(1, tier * 2 - 1);
}

function prepareList(ctx, pool) {
  const { level, classId, actor, cls, add, pickItem, initialSpells, sourceId, entries } = ctx;
  const automatic = permanentSpells(ctx);
  const wizard = classId === "wizard";
  if (wizard && level === 20) {
    const a = entries(cls).find(a => a.type === "ItemChoice" && a.configuration.type === "spell");
    for (let i = 1; i <= 2; i++) {
      const spell = pickItem("signature-" + i, "Фирменное заклинание · " + i,
        pool.filter(s => s.system.level === 3 && !automatic.includes(s)));
      automatic.push(spell);
      limitedCast(add(spell, cls, a, 20), "sr", true);
    }
  }
  for (const spell of automatic) configure(add(spell), cls, "spell", 2);

  const legal = pool.filter(item => !isCantrip(item) && !automatic.includes(item)
    && item.system.level <= maxSpell(classId, level)).sort(byRank);
  const initial = initialSpells.filter(i => !isCantrip(i) && (i.system.prepared || i.system.preparation?.prepared))
    .map(sourceId).filter(id => legal.some(item => sourceId(item) === id));
  // Reserve one default preparation per new spell level before filling remaining
  // slots. The wizard's starter book contains enough low-level spells to
  // otherwise crowd out each newly unlocked tier.
  for (let tier = maxSpell(classId, level); tier > 1; tier--) {
    const spell = legal.find(item => item.system.level === tier);
    if (spell && !automatic.some(item => item.system.level === tier)) initial.push(sourceId(spell));
  }
  const ability = cls.system.spellcasting.ability;
  const mod = Math.floor((actor.system.abilities[ability].value - 10) / 2);
  const count = Math.min(legal.length, Math.max(1, mod + (classId === "paladin" ? Math.floor(level / 2) : level)) + extraClassSpell(ctx));
  const prepared = new Set();
  if (wizard && level >= 18) {
    for (const n of [1, 2]) {
      const spell = pickItem("mastery-" + n, "Мастерство заклинателя · " + n, legal.filter(s => s.system.level === n));
      const item = add(spell);
      for (const a of Object.values(item.system.activities)) if (a.consumption?.spellSlot) addFreeCast(item, a, []);
      prepared.add(spell);
    }
  }
  while (prepared.size < count) {
    const i = prepared.size;
    const spell = pickItem("prepared-" + i, "Подготовлено · " + (i + 1),
      legal.filter(s => !prepared.has(s)), initial[i]);
    prepared.add(spell);
  }
  // Other prepared casters can change their daily list. Only the spells
  // actually chosen (plus domain, oath and land grants) qualify here, and
  // never before their tier unlocks. Wizards already tracked the book.
  if (!wizard && ctx.spellChecks) {
    for (const spell of prepared) ctx.spellChecks.learn(spell, availableLevel(classId, spell.system.level));
    for (const spell of automatic) ctx.spellChecks.learn(spell,
      Math.max(classId === "cleric" ? 1 : 3, availableLevel(classId, spell.system.level)));
  }
  for (const spell of legal) configure(add(spell), cls, "spell", Number(prepared.has(spell)));
}

export function prepareSpells(ctx) {
  const { classId, catalog, level } = ctx;
  racialSpells(ctx);
  const list = catalog.lists.get(classId);
  if (!list || !casterLevel(classId, level)) return;
  restoreSlots(ctx);
  // Keep innate, independently recharging racial grants separate from class casting.
  const pool = [...list];
  if (ctx.origin?.extended?.size) {
    for (const id of ctx.origin.extended) {
      const spell = catalog.spells.get(id);
      if (spell && !pool.includes(spell)) pool.push(spell);
    }
  }
  if (classId === "warlock") pool.push(...linkedSpells(ctx, "expanded-spell-list", 10));
  pool.sort(byLevel);
  const known = new Set();
  chooseCantrips(ctx, pool, known);
  if (["cleric", "druid", "paladin"].includes(classId)) prepareList(ctx, pool);
  else {
    const book = chooseKnown(ctx, pool, known);
    if (classId === "wizard") prepareList(ctx, book);
  }
  const master = ctx.state?.feats.find(f => f.ix === 2000);
  const secrets = master?.parts[0].secrets;
  if (secrets) {
    const {actor, cls, pickItem, add, sourceId} = ctx;
    const taken = new Set(actor.items.filter(i => i.type === "spell").map(sourceId));
    const choices = [...catalog.spells.values()].filter(i => i.system.level <= maxSpell(classId, level)).sort(byRank);
    for (let n = 0; n < secrets; n++) {
      const spell = pickItem("secret-feat-" + n, "Тайны магии · " + (n + 1), choices.filter(i => !taken.has(sourceId(i))));
      taken.add(sourceId(spell));
      ctx.spellChecks?.learn(spell, Math.max(master.level, availableLevel(classId, spell.system.level)));
      configure(add(spell), cls, "spell", 2);
    }
  }
}
