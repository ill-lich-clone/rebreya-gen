const find = (items, type) => items.find(i => i.type === type);

// Model only the derived fields consumed by the import boundary. All actual
// weapons, features, spell data, costs and advancement answers come from the
// installed compendiums via the real factory. No Foundry client/session here.
export class TestActor {
  constructor(source) {
    Object.assign(this, source);
    const cls = find(this.items, "class");
    const race = find(this.items, "race").system;
    const level = cls.system.levels;
    const id = cls.system.identifier;
    const { attributes, abilities, spells, details } = this.system;
    const prof = attributes.prof = 2 + Math.floor((level - 1) / 4);
    this.id = id + level;
    this.uuid = "Actor." + this.id;
    details.level = level;
    details.type = race.type;
    this.classes = { [id]: cls };
    const changes = this.items.flatMap(i => i.effects?.filter(e => e.transfer && !e.disabled)
      .flatMap(e => e.system?.changes ?? []) ?? []);
    const effect = path => changes.find(change => change.key === path)?.value;
    this.system.scale = {};
    for (const item of this.items.filter(i => ["class", "subclass", "race"].includes(i.type))) {
      const values = this.system.scale[item.system.identifier] = {};
      for (const a of Object.values(item.system.advancement)) {
        if (a.type !== "ScaleValue") continue;
        const row = Object.entries(a.configuration.scale).filter(([n]) => n <= level).at(-1)?.[1];
        if (row) values[a.configuration.identifier] = row.value ?? ((row.number ?? "") + "d" + row.faces);
      }
    }
    const scale = this.system.scale[id];
    for (const a of Object.values(abilities)) {
      a.mod = Math.floor((a.value - 10) / 2);
      a.save = { value: a.mod + prof * (effect("flags.dnd5e.diamondSoul") ? 1 : a.proficient) };
    }
    attributes.spelldc = 8 + prof + abilities[attributes.spellcasting].mod;
    attributes.hp.max = attributes.hp.value;
    attributes.init.total = abilities.dex.mod;
    const speedBonus = effect("system.attributes.movement.walk") ?? 0;
    const { movement, senses } = attributes;
    const override = (movement.speeds ?? movement).walk;
    const base = (race.movement.speeds ?? race.movement).walk;
    const walk = Number(override || base) + (speedBonus === "@scale.monk.unarmored-movement"
      ? scale["unarmored-movement"] : Number(speedBonus));
    attributes.movement = { walk, fly: 0, speeds: { walk, fly: 0 } };
    attributes.senses = { ranges: { darkvision: (senses.ranges ?? senses).darkvision ?? (race.senses.ranges ?? race.senses).darkvision ?? 0 } };
    let ac = 10 + abilities.dex.mod;
    const calc = effect("system.attributes.ac.calc") ?? attributes.ac.calc;
    if (calc === "unarmoredMonk") ac += abilities.wis.mod;
    if (calc === "unarmoredBarb") ac += abilities.con.mod;
    if (calc === "draconic") ac += 3;
    let shield = 0;
    for (const { type, system: s } of this.items) {
      if (type !== "equipment" || !s.equipped) continue;
      const kind = s.type.value;
      if (kind === "shield") shield = s.armor.value;
      if (kind === "heavy") ac = s.armor.value;
      if (kind === "medium") ac = s.armor.value + Math.min(2, abilities.dex.mod);
      if (kind === "light") ac = s.armor.value + abilities.dex.mod;
    }
    attributes.ac.value = ac + shield + Number(effect("system.attributes.ac.bonus") ?? 0);
    this.system.bonuses.rwak.attack = effect("system.bonuses.rwak.attack") ?? "";
    this.system.bonuses.mwak.damage = effect("system.bonuses.mwak.damage") ?? "";
    for (const [key, slot] of Object.entries(spells)) {
      slot.max = slot.value;
      slot.level = key === "pact" ? Math.min(5, Math.ceil(level / 2)) : Number(key.slice(-1));
    }
    for (const item of this.items) {
      item.id = item._id;
      item.uuid = this.uuid + ".Item." + item.id;
      const s = item.system;
      for (const a of Object.values(s.activities ?? {})) {
        a.id = a._id;
        a.uuid = item.uuid + ".Activity." + a.id;
        if (!a.activation?.type && s.activation) a.activation = s.activation;
        for (const key of ["range", "target"]) if (!a[key]?.override && s[key]) a[key] = s[key];
      }
      if (!s.uses?.max) continue;
      const formula = s.uses.max;
      const maximum = {
        ["@classes." + id + ".levels"]: level,
        "5 * @classes.paladin.levels": 5 * level,
        "1 + @abilities.cha.mod": 1 + abilities.cha.mod,
        "max(1, @abilities.cha.mod)": Math.max(1, abilities.cha.mod)
      }[formula] ?? (String(formula).startsWith("@scale.") ? scale[formula.split(".").at(-1)] : Number(formula));
      if (Number.isFinite(maximum)) {
        s.uses.max = maximum;
        s.uses.value = maximum - (s.uses.spent ?? 0);
      }
    }
  }
  getRollData() { return { ...this.system, classes: this.classes, prof: this.system.attributes.prof }; }
}
