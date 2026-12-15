// House rule for generated SRD 2014 characters. The level is never applied to an imported Actor.
export function weaponBonus(level) {
  return level >= 11 ? 3 : level >= 6 ? 2 : level >= 3 ? 1 : 0;
}

const weaponKinds = new Set(["simpleM", "simpleR", "martialM", "martialR"]);
const unavailable = key => new Error("В SRD 2014 нет карточки оружия " + key +
  ". Проверьте dnd5e.items или выберите «Стартовое» в настройках сборки.");

async function readIndex(pack) {
  const rows = await pack.getIndex({fields: ["system.identifier", "system.source.rules"]});
  const ids = new Map();
  for (const row of rows.values()) {
    const key = row.system?.identifier;
    if (row.type === "weapon" && row.system.source?.rules !== "2024" && /-[123]$/.test(key)) ids.set(key, row._id);
  }
  return ids;
}

// Cache the index and the requested cards for this builder only. Changing an ability
// or browsing levels does not load any items. Reuse each hero's embedded IDs and
// activities so that favorite links, quantities, containers and authored rolls survive.
export function weaponKitLoader(pack) {
  let index;
  const cards = new Map();
  return async function equip(weapons, bonus) {
    const slots = [];
    const missing = new Set();
    for (const item of weapons) {
      const s = item.system;
      if (!s.type?.baseItem || !weaponKinds.has(s.type.value) || s.identifier === "unarmed-strike" ||
          s.magicalBonus || s.properties?.includes("mgc")) continue;
      const key = s.identifier + "-" + bonus;
      slots.push({item, key});
      if (!cards.has(key)) missing.add(key);
    }
    if (missing.size) {
      if (!pack) throw unavailable(missing.values().next().value);
      index ??= readIndex(pack).catch(error => { index = null; throw error; });
      const ids = await index;
      const requested = [];
      for (const key of missing) {
        if (!ids.has(key)) throw unavailable(key);
        requested.push(ids.get(key));
      }
      const docs = await pack.getDocuments({_id__in: requested});
      for (const doc of docs) {
        const source = doc.toObject();
        const system = source.system, key = system.identifier;
        if (source.type !== "weapon" || system.source?.rules === "2024" || !missing.has(key) ||
            source._id !== ids.get(key) || Number(system.magicalBonus) !== bonus || !system.properties?.includes("mgc")) continue;
        cards.set(key, source);
      }
    }
    for (const {item, key} of slots) {
      const card = cards.get(key);
      if (!card || card.system.type?.baseItem !== item.system.type.baseItem) throw unavailable(key);
      const uuid = "Compendium.dnd5e.items.Item." + card._id;
      item.name = card.name;
      item.img = card.img;
      (item._stats ??= {}).compendiumSource = uuid;
      if (item.flags?.dnd5e?.sourceId) item.flags.dnd5e.sourceId = uuid;
      const {identifier, source, description, price, rarity, magicalBonus, properties} = card.system;
      Object.assign(item.system, structuredClone({identifier, source, description, price, rarity, magicalBonus}));
      item.system.properties = [...new Set([...properties, ...(item.system.properties ?? [])])];
    }
  };
}
