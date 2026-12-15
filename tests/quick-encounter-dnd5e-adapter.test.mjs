import assert from "node:assert/strict";
import test from "node:test";

import {
  executeEnemyAction,
  extractUuidLinks,
  resolveDroppedActor,
  restoreQuickEncounterSession,
  snapshotEnemyActor,
  snapshotPartyGroup,
  submissionFromChatMessage,
  supportsQuickEncounterSystem
} from "../scripts/quick-encounter/quick-encounter-dnd5e-adapter.mjs";

function activityFixture({ id = "use", uuid = "Actor.hero.Item.item-1.Activity.use", uses } = {}) {
  return { id, uuid, name: "Use", uses, async use() { return { message: { uuid: "ChatMessage.result" } }; } };
}

function itemFixture({ id = "item-1", uuid = "Actor.hero.Item.item-1", type = "feat",
  level = 0, uses = { max: 1, spent: 0, recovery: [{ period: "lr", type: "recoverAll" }] },
  activities = [] } = {}) {
  return {
    id, uuid, name: "Ability", img: "ability.webp", type, isOwner: true,
    system: { level, uses, activities: new Map(activities.map(activity => [activity.id, activity])) }
  };
}

function actorFixture({ id = "hero", uuid = `Actor.${id}`, type = "character", ownerIds = ["player-1"] } = {}) {
  return {
    id, uuid, name: id === "hero" ? "Hero" : id, img: `${id}.webp`, type,
    system: { details: { level: 5 }, attributes: { hp: { max: 40 }, prof: 3 } },
    testUserPermission(user) { return ownerIds.includes(user?.id); }
  };
}

function messageFixture({ actorId = "hero", itemUuid = "Actor.hero.Item.item-1",
  activityUuid = "Actor.hero.Item.item-1.Activity.use", content = "", flags = {} } = {}) {
  return {
    id: "m1", uuid: "ChatMessage.m1", speaker: actorId ? { actor: actorId } : {},
    user: { id: "player-1" }, content,
    flags: { dnd5e: { messageType: "usage",
      item: { type: "feat", id: "item-1", uuid: itemUuid },
      activity: { type: "utility", id: "use", uuid: activityUuid }, ...flags } },
    getFlag(scope, path) {
      return String(path).split(".").reduce((value, key) => value?.[key], this.flags?.[scope]);
    }
  };
}

function resolverFixture(documents) {
  return async uuid => documents.get(uuid) ?? null;
}

test("system support is limited to dnd5e 5.2.x and 6.0.x", () => {
  for (const version of ["6.0.0", "6.0.6"]) {
    assert.equal(supportsQuickEncounterSystem({ id: "dnd5e", version }).status, "supported");
  }
  for (const version of ["6.1.0", "6.0", "6.0.invalid", "7.0.0"]) {
    assert.equal(supportsQuickEncounterSystem({ id: "dnd5e", version }).status, "unsupported-version");
  }
  assert.deepEqual(supportsQuickEncounterSystem({ id: "dnd5e", version: "5.2.5" }),
    { status: "supported", systemId: "dnd5e", systemVersion: "5.2.5" });
  assert.equal(supportsQuickEncounterSystem({ id: "dnd5e", version: "5.1.9" }).status, "unsupported-version");
  assert.equal(supportsQuickEncounterSystem({ id: "dnd5e", version: "5.3.0" }).status, "unsupported-version");
  assert.deepEqual(supportsQuickEncounterSystem({ id: "pf2e", version: "7.0" }),
    { status: "unsupported-system", systemId: "pf2e" });
});

test("drops resolve UUID compendium world Actor and Token boundaries", async () => {
  const actor = actorFixture();
  const token = { documentName: "Token", actor };
  assert.equal(await resolveDroppedActor({ uuid: "Token.t1" }, {
    fromUuid: resolverFixture(new Map([["Token.t1", token]]))
  }), actor);
  assert.equal(await resolveDroppedActor({ pack: "world.npcs", id: "a1" }, {
    packs: { get: () => ({ getDocument: async () => actor }) }
  }), actor);
  assert.equal(await resolveDroppedActor({ type: "Actor", id: "hero" }, {
    actors: { get: () => actor }
  }), actor);
  assert.equal(await resolveDroppedActor({ type: "Token", id: "t1" }, {
    tokens: { get: () => ({ actor }) }
  }), actor);
});

test("groups expand direct members resolve missing UUIDs and fall back to Rebreya context", async () => {
  const hero = actorFixture();
  const mage = actorFixture({ id: "mage" });
  const direct = await snapshotPartyGroup({ id: "group", system: { members: [
    { actor: hero }, { uuid: mage.uuid }
  ] } }, { fromUuid: resolverFixture(new Map([[mage.uuid, mage]])) });
  assert.deepEqual(direct.map(member => member.actorUuid), ["Actor.hero", "Actor.mage"]);

  let requestedId = "";
  const fallback = await snapshotPartyGroup({ id: "fallback", system: { members: [] } }, {
    rebreyaMain: { getGroupContext: async ({ groupActorId }) => {
      requestedId = groupActorId;
      return { members: [hero] };
    } }
  });
  assert.equal(requestedId, "fallback");
  assert.equal(fallback[0].name, "Hero");
});

test("chat flags take precedence over UUID content links", async () => {
  const hero = actorFixture();
  const flagged = itemFixture();
  flagged.parent = hero;
  const linked = itemFixture({ id: "linked", uuid: "Actor.hero.Item.linked" });
  linked.parent = hero;
  const documents = new Map([[flagged.uuid, flagged], [linked.uuid, linked]]);
  const submission = await submissionFromChatMessage(messageFixture({
    content: "@UUID[Actor.hero.Item.linked]{Wrong}"
  }), { party: [{ actorUuid: hero.uuid }], submissions: {} }, {
    fromUuid: resolverFixture(documents), actors: { get: () => hero }
  });
  assert.equal(submission.itemUuid, flagged.uuid);
  assert.deepEqual(extractUuidLinks("@UUID[Actor.hero.Item.linked]{Ability}"), [linked.uuid]);
});

test("plain UUID item links resolve without dnd5e usage flags", async () => {
  const hero = actorFixture();
  const item = itemFixture();
  item.parent = hero;
  const message = messageFixture({ itemUuid: undefined, activityUuid: undefined,
    content: `@UUID[${item.uuid}]{Ability}` });
  delete message.flags.dnd5e.item;
  delete message.flags.dnd5e.activity;
  const submission = await submissionFromChatMessage(message,
    { party: [{ actorUuid: hero.uuid }], submissions: {} }, {
      fromUuid: resolverFixture(new Map([[item.uuid, item]])), actors: { get: () => hero }
    });
  assert.equal(submission.id, `ChatMessage.m1:${item.uuid}`);
});

test("speaker must belong to the party and author fallback requires exactly one owned member", async () => {
  const hero = actorFixture();
  const mage = actorFixture({ id: "mage", ownerIds: ["other"] });
  const outsider = actorFixture({ id: "outsider" });
  const item = itemFixture();
  item.parent = hero;
  const documents = new Map([[item.uuid, item], [hero.uuid, hero], [mage.uuid, mage]]);
  const session = { party: [{ actorUuid: hero.uuid }, { actorUuid: mage.uuid }], submissions: {} };
  const dependencies = { fromUuid: resolverFixture(documents), actors: { get: id => id === "outsider" ? outsider : null } };
  assert.equal(await submissionFromChatMessage(messageFixture({ actorId: "outsider" }), session, dependencies), null);
  const fallback = await submissionFromChatMessage(messageFixture({ actorId: "" }), session, dependencies);
  assert.equal(fallback.actorUuid, hero.uuid);

  mage.testUserPermission = () => true;
  assert.equal((await submissionFromChatMessage(messageFixture({ actorId: "" }), session, dependencies)).actorUuid, "");
});

test("resource descriptors cover spells features PB uses charges and dawn recovery", async () => {
  const hero = actorFixture();
  const cases = [
    [itemFixture({ type: "spell", level: 4 }), { kind: "spell", spellLevel: 4 }, 5],
    [itemFixture({ type: "feat", uses: { max: 1, recovery: [{ period: "lr" }] } }), { kind: "feature", usesMax: 1 }, 18],
    [itemFixture({ type: "feat", uses: { max: 3, recovery: [{ period: "lr" }] } }), { kind: "feature", usesMax: 3, proficiencyBonus: 3 }, 3],
    [itemFixture({ type: "equipment", uses: { max: 5, recovery: [{ period: "lr" }] } }), { kind: "magic-item", spentCharges: 1 }, 0.5],
    [itemFixture({ type: "equipment", uses: { max: 1, recovery: [{ period: "dawn" }] } }), { kind: "magic-item", dawnOnce: true }, 9]
  ];
  for (const [item, expectedResource, reduction] of cases) {
    item.parent = hero;
    const submission = await submissionFromChatMessage(messageFixture({ itemUuid: item.uuid, activityUuid: "" }),
      { party: [{ actorUuid: hero.uuid }], submissions: {} }, {
        fromUuid: resolverFixture(new Map([[item.uuid, item]])), actors: { get: () => hero }
      });
    assert.equal(submission.resource.kind, expectedResource.kind);
    for (const [key, value] of Object.entries(expectedResource)) assert.equal(submission.resource[key], value);
    assert.equal(submission.difficultyReduction, reduction);
  }
});

test("activity uses and consumed deltas produce reviewed charge counts", async () => {
  const hero = actorFixture();
  const activity = activityFixture({ uses: { max: 6, recovery: [{ period: "lr" }] } });
  const item = itemFixture({ type: "equipment", activities: [activity] });
  item.parent = hero;
  const message = messageFixture({ flags: { use: { consumed: { item: {
    [item.id]: [
      { keyPath: `system.activities.${activity.id}.uses.spent`, delta: 2 },
      { keyPath: "system.uses.spent", delta: 1 },
      { keyPath: "system.quantity", delta: 99 }
    ]
  } } } } });
  const submission = await submissionFromChatMessage(message,
    { party: [{ actorUuid: hero.uuid }], submissions: {} }, {
      fromUuid: resolverFixture(new Map([[item.uuid, item], [activity.uuid, activity]])), actors: { get: () => hero }
    });
  assert.equal(submission.resource.spentCharges, 3);
  assert.equal(submission.chargeCountNeedsReview, false);
  assert.equal(submission.difficultyReduction, 1.5);
});

test("enemy snapshots classify adapter actions and contain only neutral data", async () => {
  class ActionRecord {
    constructor() {
      this.id = "Actor.dragon.Item.breath.Activity.use";
      this.sourceUuid = "Actor.dragon.Item.breath";
      this.name = "Breath";
      this.img = "breath.webp";
      this.damageFormula = "2d10";
      this.attacks = [{ damageFormula: "2d10", targetCount: 2 }];
      this.targetCount = 2;
      this.templateType = "cone";
      this.recharge = { required: true };
      this.executable = true;
    }
  }
  const enemy = actorFixture({ id: "dragon", type: "npc" });
  const snapshot = await snapshotEnemyActor(enemy, [{ maxHP: 100 }], {
    actorAdapter: { fromActor: () => ({ actions: [new ActionRecord()] }) }
  });
  assert.equal(snapshot.actions[0].id, "Actor.dragon.Item.breath.Activity.use");
  assert.equal(snapshot.actions[0].itemUuid, "Actor.dragon.Item.breath");
  assert.equal(snapshot.actions[0].cost, 20);
  assert.equal(Object.getPrototypeOf(snapshot.actions[0]), Object.prototype);
  assert.doesNotThrow(() => structuredClone(snapshot));
});

test("enemy snapshots recover the sole dnd5e Activity for item-based adapter actions", async () => {
  const activity = activityFixture({
    id: "attack",
    uuid: "Actor.dragon.Item.claw.Activity.attack"
  });
  const item = itemFixture({ id: "claw", uuid: "Actor.dragon.Item.claw", activities: [activity] });
  const enemy = { ...actorFixture({ id: "dragon", type: "npc" }), items: [item] };
  const snapshot = await snapshotEnemyActor(enemy, [], {
    actorAdapter: { fromActor: () => ({ actions: [{
      id: item.uuid, sourceId: item.id, sourceUuid: item.uuid, name: "Ability",
      damageFormula: "1d6", executable: true
    }] }) }
  });
  assert.equal(snapshot.actions[0].activityId, activity.id);
  assert.equal(snapshot.actions[0].activityUuid, activity.uuid);
});

test("recovery keeps missing UUID snapshots visible and marks them unavailable", async () => {
  const session = {
    party: [{ actorUuid: "Actor.deleted", name: "Deleted hero" }],
    enemies: [{ actorUuid: "Actor.missing", name: "Deleted enemy", actions: [{
      id: "Activity.missing", itemUuid: "Actor.missing.Item.attack", name: "Attack"
    }] }],
    submissions: { old: { id: "old", itemUuid: "Actor.deleted.Item.feature", name: "Feature" } }
  };
  const restored = await restoreQuickEncounterSession(session, { fromUuid: async uuid => {
    if (uuid === "Actor.missing") throw new Error("invalid UUID");
    return null;
  } });
  assert.equal(restored.party[0].available, false);
  assert.equal(restored.enemies[0].available, false);
  assert.equal(restored.enemies[0].actions[0].available, false);
  assert.equal(restored.submissions.old.available, false);
  assert.equal(restored.party[0].name, "Deleted hero");
});

test("enemy Activity execution commits non-void results cancels void and reports errors", async () => {
  let uses = 0;
  const action = { activityUuid: "Activity.use", itemUuid: "Item.source" };
  const committed = await executeEnemyAction(action, { fromUuid: async () => ({
    async use() { uses += 1; return { message: { uuid: "ChatMessage.attack" } }; }
  }) });
  assert.deepEqual(committed, { status: "committed", resultMessageUuid: "ChatMessage.attack" });
  assert.equal(uses, 1);

  assert.deepEqual(await executeEnemyAction(action, { fromUuid: async () => ({ use: async () => undefined }) }),
    { status: "cancelled" });
  const failed = await executeEnemyAction(action, { fromUuid: async () => ({ use: async () => { throw new Error("boom"); } }) });
  assert.equal(failed.status, "failed");
  assert.match(failed.error.message, /boom/);
});

test("legacy item-only snapshots execute the sole dnd5e Activity", async () => {
  let uses = 0;
  const activity = { id: "attack", uuid: "Actor.dragon.Item.claw.Activity.attack",
    async use() { uses += 1; return { message: { uuid: "ChatMessage.claw" } }; } };
  const item = itemFixture({ id: "claw", uuid: "Actor.dragon.Item.claw", activities: [activity] });
  const result = await executeEnemyAction({ itemUuid: item.uuid, name: "Claw" }, {
    fromUuid: async uuid => uuid === item.uuid ? item : null
  });
  assert.equal(uses, 1);
  assert.deepEqual(result, { status: "committed", resultMessageUuid: "ChatMessage.claw" });
});

test("compendium embedded Activities fall back to chat without invoking midi-qol use", async () => {
  let uses = 0;
  let content = "";
  const action = {
    name: "Bite",
    description: "The beast bites its target.",
    itemUuid: "Compendium.dnd5e.monsters.Actor.K4vsSlHqbBAHUDHY.Item.fYE4f0Oa2I0MetId",
    activityUuid: "Compendium.dnd5e.monsters.Actor.K4vsSlHqbBAHUDHY.Item.fYE4f0Oa2I0MetId.Activity.dnd5eactivity000"
  };
  const result = await executeEnemyAction(action, {
    fromUuid: async () => ({ async use() { uses += 1; throw new Error("fromUuidSync embedded document"); } }),
    chatMessage: { async create(data) { content = data.content; return { uuid: "ChatMessage.fallback" }; } }
  });
  assert.equal(uses, 0);
  assert.deepEqual(result, { status: "committed", resultMessageUuid: "ChatMessage.fallback" });
  assert.match(content, /Bite/);
  assert.match(content, /The beast bites its target/);
});

test("legacy compendium item snapshots also avoid embedded Activity use", async () => {
  let uses = 0;
  const activity = {
    id: "attack",
    uuid: "Compendium.dnd5e.monsters.Actor.monster.Item.claw.Activity.attack",
    async use() { uses += 1; return {}; }
  };
  const item = itemFixture({
    id: "claw",
    uuid: "Compendium.dnd5e.monsters.Actor.monster.Item.claw",
    activities: [activity]
  });
  const result = await executeEnemyAction({ itemUuid: item.uuid, name: "Claw", description: "A claw attack." }, {
    fromUuid: async () => item,
    chatMessage: { async create() { return { uuid: "ChatMessage.manual" }; } }
  });
  assert.equal(uses, 0);
  assert.deepEqual(result, { status: "committed", resultMessageUuid: "ChatMessage.manual" });
});

test("descriptive actions publish escaped plain text and commit only when a message exists", async () => {
  let content = "";
  const action = { descriptive: true, name: "Обвал <опасно>", description: "Камни & пыль" };
  const committed = await executeEnemyAction(action, { chatMessage: {
    async create(data) { content = data.content; return { uuid: "ChatMessage.scene" }; }
  } });
  assert.equal(committed.status, "committed");
  assert.match(content, /&lt;опасно&gt;/);
  assert.match(content, /Камни &amp; пыль/);
  assert.deepEqual(await executeEnemyAction(action, { chatMessage: { create: async () => null } }),
    { status: "cancelled" });
});

function currentCard() {
  const hero = actorFixture();
  const activity = activityFixture({ uses: { max: 5, recovery: [{ period: "lr" }] } });
  const item = itemFixture({ type: "equipment", activities: [activity] });
  item.parent = hero;
  activity.item = item;
  const deltas = { item: { [item.id]: [
    { keyPath: "system.activities.use.uses.spent", delta: 2 },
    { keyPath: "system.uses.spent", delta: 1 },
    { keyPath: "system.activities.other.uses.spent", delta: 5 }
  ] } };
  const message = { type: "usage", uuid: "ChatMessage.x", author: { id: "player-1" },
    system: { item: { uuid: item.uuid }, activity: { id: activity.id, uuid: activity.uuid }, deltas },
    flags: { dnd5e: { use: { consumed: deltas } } } };
  const docs = new Map([hero, item, activity].map(doc => [doc.uuid, doc]));
  const read = (patch = {}) => submissionFromChatMessage({ ...message, ...patch },
    { party: [{ actorUuid: hero.uuid, actorId: hero.id }], submissions: {} },
    { actors: new Map([[hero.id, hero]]), fromUuid: resolverFixture(docs) });
  return { read, hero, activity, item, message, docs };
}

test("6.0 usage reads author, sources and just the current delta set", async () => {
  const { read, hero, activity, item } = currentCard();
  for (const flags of [undefined, {}]) {
    const result = await read(flags ? { flags } : {});
    assert.equal(result?.userId, "player-1");
    assert.equal(result.actorUuid, hero.uuid);
    assert.equal(result.id, "ChatMessage.x:" + item.uuid);
    assert.equal(result.activityUuid, activity.uuid);
    assert.equal(result.resource.spentCharges, 3);
    assert.equal(result.difficultyReduction, 1.5);
    assert.equal(result.chargeCountNeedsReview, false);
  }
});

test("Activity links resolve the owning item, world Item links work and invalid links stay inert", async () => {
  const { read, item, activity, docs } = currentCard();
  const link = uuid => read({ type: "base", system: {}, flags: {}, content: "@UUID[" + uuid + "]" });
  const result = await link(activity.uuid);
  assert.equal(result?.itemUuid, item.uuid);
  assert.equal(result.activityUuid, activity.uuid);
  assert.equal(result.chargeCountNeedsReview, true);
  docs.set("Item.world", itemFixture({ uuid: "Item.world" }));
  assert.equal((await link("Item.world")).itemUuid, "Item.world");
  assert.equal(await link("Actor.hero.Item.item-1.Activity.missing"), null);
  assert.equal(await link("Actor.hero"), null);
});

test("6.0 does not submit follow-up rolls, private chat or a different actor's activity", async () => {
  const { read, item, hero, message } = currentCard();
  const content = "@UUID[" + item.uuid + "]";
  for (const patch of [{ type: "damage" }, { type: "attack" }, { type: "save" }, { whisper: ["gm"] }, { blind: true }]) {
    assert.equal(await read({ content, ...patch }), null);
  }
  assert.equal(await read({ system: { ...message.system, activity: { uuid: "Actor.other.Item.x.Activity.use" } } }), null);
  hero.testUserPermission = () => assert.fail("must not check an absent author");
  assert.equal((await read({ author: null })).actorUuid, "");
  item.parent = actorFixture({ id: "other" });
  assert.equal(await read({ content, speaker: { actor: hero.id } }), null);
});

test("5.2 cards reject follow-up rolls identified only by flags.dnd5e.roll.type", async () => {
  const { read, item } = currentCard();
  const legacy = { type: "base", system: {}, content: "@UUID[" + item.uuid + "]" };
  for (const type of ["attack", "damage", "healing", "save"]) {
    const flags = { dnd5e: { item: { uuid: item.uuid }, roll: { type } } };
    assert.equal(await read({ ...legacy, flags }), null);
  }
  const flags = { dnd5e: { item: { uuid: item.uuid }, messageType: "usage", use: {} } };
  assert.equal((await read({ ...legacy, flags })).itemUuid, item.uuid);
});

test("invalid UUID lookups are inert, legacy author IDs resolve without passing a string to the permission check", async () => {
  const { item, hero } = currentCard();
  const player = { id: "player-1" };
  const session = { party: [{ actorUuid: hero.uuid, actorId: hero.id }] };
  const message = { uuid: "ChatMessage.bad", user: player.id, content: "@UUID[" + item.uuid + "]" };
  const deps = { users: new Map([[player.id, player]]), actors: new Map([[hero.id, hero]]) };
  assert.equal(await submissionFromChatMessage(message, session, { ...deps, fromUuid() { throw Error("bad UUID"); } }), null);
  hero.testUserPermission = user => user === player;
  const result = await submissionFromChatMessage(message, session, { ...deps, fromUuid: () => item });
  assert.equal(result.actorUuid, hero.uuid);
});

test("item-local device IDs select one exact Activity even with repeated labels and no source UUID", async () => {
  const device = itemFixture({ id: "wand", uuid: "Actor.hero.Item.wand", activities: ["a", "b"].map(id =>
    activityFixture({ id, uuid: "Actor.hero.Item.wand.Activity." + id })) });
  const enemy = { ...actorFixture(), items: [{ id: "other", system: { activities: [activityFixture()] } }, device] };
  const { actions } = await snapshotEnemyActor(enemy, [], { actorAdapter: { fromActor: () => ({
    actions: [{ sourceId: "wand", id: "wand-b", name: "Use" }]
  }) } });
  assert.equal(actions[0].itemUuid, device.uuid);
  assert.equal(actions[0].activityUuid, device.uuid + ".Activity.b");
  assert.equal(actions[0].activityId, "b");
});

test("a stale exact Activity never falls through to the only remaining one", async () => {
  let used = 0;
  const item = itemFixture({ activities: [{ ...activityFixture(), use: async () => { used++; return {}; } }] });
  const fromUuid = async uuid => uuid === item.uuid ? item : null;
  for (const source of [{ activityId: "old" }, { activityUuid: item.uuid + ".Activity.old" }]) {
    const result = await executeEnemyAction({ itemUuid: item.uuid, ...source }, { fromUuid });
    assert.equal(result.status, "failed");
  }
  assert.equal(used, 0);
});

test("spending one charge of a seven-charge item at dawn costs half a point", async () => {
  const hero = actorFixture();
  const item = itemFixture({ type: "equipment", uses: { max: 7, recovery: [{ period: "dawn" }] } });
  item.parent = hero;
  const submission = await submissionFromChatMessage(messageFixture({ activityUuid: "", flags: {
    use: { consumed: { item: { [item.id]: [{ keyPath: "system.uses.spent", delta: 1 }] } } }
  } }), { party: [{ actorUuid: hero.uuid }], submissions: {} }, {
    fromUuid: resolverFixture(new Map([[item.uuid, item]])), actors: { get: () => hero }
  });
  assert.equal(submission.difficultyReduction, 0.5);
  assert.equal(submission.resource.dawnOnce, false);
  assert.equal(submission.chargeCountNeedsReview, false);
});

test("the 6.0 use card prices the actual slot and ignores cantrip scaling, invalid values and plain links",async()=>{
  const {read,item,message}=currentCard();
  item.type="spell";
  for(const [level,scaling,expected] of [[3,4,7],[3,3,6],[0,4,0],[1,8,9],[5,-1,5],[3,7,3],[4,1.5,4],[2,"bad",2]]) {
    item.system.level=level;
    const row=await read({system:{...message.system,scaling}});
    assert.equal(row.resource.spellLevel,expected,String(scaling));
    assert.equal(row.endsEncounter,expected>=7);
    if(expected===6) assert.equal(row.difficultyReduction,9);
    assert.equal(item.system.level,level);
  }
  item.system.level=3;
  const row=await read({type:"base",system:{scaling:4},content:"@UUID["+item.uuid+"]",flags:{}});
  assert.equal(row.resource.spellLevel,3);
});

test("SRD snapshot prices direct spell dice with level, beam count, damage parts and original formulas",async()=>{
  const {srdSources}=await import("../scripts/srd/effects.mjs");
  const actor=actorFixture({id:"mage",type:"npc"});
  const damage={"disintegrate":75,"magic-missile":10.5,"scorching-ray":21,"ice-storm":23,"fire-bolt":11,"flame-strike":28};
  actor.items=Object.keys(damage).map(key=>{
    const {uuid,level}=srdSources.find(s=>s.key===key);
    return {id:key,uuid:actor.uuid+".Item."+key,_stats:{compendiumSource:uuid},name:key,type:"spell",system:{level}};
  });
  const snapshot=await snapshotEnemyActor(actor,[{maxHP:60}]);
  for(const [name,expected] of Object.entries(damage)){
    const row=snapshot.actions.find(a=>a.name===name);
    assert.ok(row,name);
    assert.equal(row.metrics.expectedDamage,expected,name);
    assert.equal(row.approximate,false);
    if(name==="disintegrate")assert.equal(row.cost,15);
  }
  const kept=await snapshotEnemyActor(actor,[{maxHP:60}],{actorAdapter:{fromActor:()=>({actions:[
    {id:"custom",type:"srd",srd:{key:"disintegrate"},damageFormula:"1d6+1"}
  ]})}});
  assert.equal(kept.actions[0].metrics.expectedDamage,4.5);
});
test("no compendium chat card and no commitment when the saved action was deleted or replaced",async()=>{
  const itemUuid="Compendium.dnd5e.monsters.Actor.mage.Item.spell";
  const action={itemUuid,activityUuid:itemUuid+".Activity.cast",activityId:"cast",name:"Spell"};
  let posted=0;
  for (const stale of [null,{uuid:itemUuid+".Activity.other",id:"other"}]) {
    const result=await executeEnemyAction(action,{fromUuid:async()=>stale,chatMessage:{create:async()=>{posted++;return {uuid:"ChatMessage.stale"};}}});
    assert.equal(result.status,"failed");
  }
  assert.equal(posted,0);
});
