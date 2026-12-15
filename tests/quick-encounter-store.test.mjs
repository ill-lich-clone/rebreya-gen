import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_QUICK_ENCOUNTER_STORE,
  QUICK_ENCOUNTER_SETTING_KEY,
  QuickEncounterStore,
  registerQuickEncounterSetting
} from "../scripts/quick-encounter/quick-encounter-store.mjs";

function settingsFixture(initial = { schemaVersion: 1, revision: 0, active: null, archive: [] }) {
  let value = structuredClone(initial);
  let failure = null;
  return {
    get: () => structuredClone(value),
    set: async (_module, _key, next) => {
      if (failure) throw failure;
      value = structuredClone(next);
      return structuredClone(value);
    },
    failWith(error) { failure = error; },
    recover() { failure = null; },
    read: () => structuredClone(value)
  };
}

function storeFixture(settings = settingsFixture(), overrides = {}) {
  let id = 0;
  return new QuickEncounterStore({
    settings,
    currentUser: () => ({ id: "gm-1", isGM: true }),
    users: () => [{ id: "gm-1", active: true }, { id: "gm-2", active: true }],
    now: () => 1000,
    createId: () => `qe-${++id}`,
    ...overrides
  });
}

function playableDraft() {
  return {
    initialDifficulty: 30,
    party: [{ actorUuid: "Actor.hero", name: "Hero" }],
    enemies: [{ actorUuid: "Actor.ogre", name: "Ogre", actions: [] }]
  };
}

test("registration creates the hidden schema-one world setting", () => {
  const registrations = [];
  registerQuickEncounterSetting({
    register(module, key, options) { registrations.push({ module, key, options }); }
  });
  assert.equal(QUICK_ENCOUNTER_SETTING_KEY, "quickEncounterStore");
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].module, "rebreya-gen");
  assert.equal(registrations[0].key, "quickEncounterStore");
  assert.deepEqual({
    scope: registrations[0].options.scope,
    config: registrations[0].options.config,
    type: registrations[0].options.type,
    default: registrations[0].options.default
  }, {
    scope: "world",
    config: false,
    type: Object,
    default: { schemaVersion: 1, revision: 0, active: null, archive: [] }
  });
});

test("missing and malformed persisted values recover to the exact default", async () => {
  for (const value of [undefined, null, {},
    { schemaVersion: 2, revision: 9, active: {}, archive: [] },
    { schemaVersion: 1, revision: 1, active: {}, archive: [] }]) {
    const settings = { get: () => value };
    assert.deepEqual(await storeFixture(settings).load(), structuredClone(DEFAULT_QUICK_ENCOUNTER_STORE));
  }
});

test("serialized dispatch persists increasing revisions without dropping events", async () => {
  const settings = settingsFixture();
  const store = storeFixture(settings);
  await store.createDraft({ initialDifficulty: 30, party: [], enemies: [] });
  await Promise.all([
    store.dispatch({ eventId: "difficulty", type: "DIFFICULTY_SET", value: 40 }),
    store.dispatch({ eventId: "party", type: "PARTY_SET", party: [{ actorUuid: "Actor.hero" }] })
  ]);
  assert.equal(settings.read().revision, 3);
  assert.equal(settings.read().active.initialDifficulty, 40);
  assert.equal(settings.read().active.party.length, 1);
});

test("load preserves unavailable document snapshots for recovery UI", async () => {
  const initial = {
    schemaVersion: 1,
    revision: 4,
    active: {
      id: "qe-missing",
      ownerUserId: "gm-1",
      status: "active",
      phase: "round-1-players",
      party: [{ actorUuid: "Actor.deleted", name: "Удалённый герой", available: false }],
      enemies: [{ actorUuid: "Actor.missing", name: "Удалённый враг", available: false, actions: [] }],
      submissions: {},
      purchases: {},
      events: [],
      processedEventIds: []
    },
    archive: []
  };
  const loaded = await storeFixture(settingsFixture(initial)).load();
  assert.deepEqual(loaded.active.party, initial.active.party);
  assert.deepEqual(loaded.active.enemies, initial.active.enemies);
});

test("completed sessions are compacted and only the newest fifty remain", async () => {
  const archive = Array.from({ length: 50 }, (_, index) => ({ id: `old-${index}` }));
  const settings = settingsFixture({ schemaVersion: 1, revision: 0, active: null, archive });
  const store = storeFixture(settings);
  await store.createDraft(playableDraft());
  await store.dispatch({ eventId: "start", type: "SESSION_STARTED" });
  await store.dispatch({ eventId: "finish", type: "SESSION_COMPLETED" });
  const persisted = settings.read();
  assert.equal(persisted.active, null);
  assert.equal(persisted.archive.length, 50);
  assert.equal(persisted.archive[0].id, "old-1");
  assert.equal(persisted.archive.at(-1).status, "completed");
  assert.deepEqual(persisted.archive.at(-1).actionSnapshots, []);
});

test("non-GM users cannot create drafts dispatch or clear the archive", async () => {
  const settings = settingsFixture();
  const store = storeFixture(settings, { currentUser: () => ({ id: "player", isGM: false }) });
  await assert.rejects(store.createDraft(playableDraft()), /GM/i);
  await assert.rejects(store.dispatch({ eventId: "x", type: "SESSION_COMPLETED" }), /GM/i);
  await assert.rejects(store.clearArchive(), /GM/i);
  assert.equal(settings.read().revision, 0);
});

test("takeover succeeds only when the recorded owner is inactive", async () => {
  const settings = settingsFixture();
  const ownerStore = storeFixture(settings);
  await ownerStore.createDraft(playableDraft());

  const activeOwnerStore = storeFixture(settings, {
    currentUser: () => ({ id: "gm-2", isGM: true }),
    users: () => [{ id: "gm-1", active: true }, { id: "gm-2", active: true }]
  });
  await assert.rejects(activeOwnerStore.takeover(), /активен/i);

  const inactiveOwnerStore = storeFixture(settings, {
    currentUser: () => ({ id: "gm-2", isGM: true }),
    users: () => [{ id: "gm-1", active: false }, { id: "gm-2", active: true }]
  });
  await inactiveOwnerStore.takeover();
  assert.equal(settings.read().active.ownerUserId, "gm-2");
});

test("subscribers observe only successful persisted writes", async () => {
  const settings = settingsFixture();
  const store = storeFixture(settings);
  const revisions = [];
  store.subscribe(snapshot => revisions.push(snapshot.revision));
  await store.createDraft(playableDraft());
  settings.failWith(new Error("disk full"));
  await assert.rejects(store.dispatch({ eventId: "difficulty", type: "DIFFICULTY_SET", value: 40 }), /disk full/);
  assert.deepEqual(revisions, [1]);
  assert.equal(settings.read().revision, 1);
  assert.equal(settings.read().active.initialDifficulty, 30);
});

test("a failed write does not poison the queue for later writes", async () => {
  const settings = settingsFixture();
  const store = storeFixture(settings);
  await store.createDraft(playableDraft());
  settings.failWith(new Error("temporary"));
  await assert.rejects(store.dispatch({ eventId: "bad", type: "DIFFICULTY_SET", value: 35 }), /temporary/);
  settings.recover();
  await store.dispatch({ eventId: "good", type: "DIFFICULTY_SET", value: 45 });
  assert.equal(settings.read().revision, 2);
  assert.equal(settings.read().active.initialDifficulty, 45);
});

test("unknown or damaged stores are read-only, including automatic draft creation and explicit archive clearing",async()=>{
  const good={schemaVersion:1,revision:44,active:null,archive:[{id:"keep",party:["A"]}]};
  for (const raw of [{...good,schemaVersion:2},{...good,active:{id:"broken"}},{...good,revision:Number.MAX_SAFE_INTEGER},
    {...good,archive:{id:"keep"}}]) {
    const settings=settingsFixture(raw);
    const store=storeFixture(settings);
    const events=[];
    store.subscribe(v=>events.push(v));
    await assert.rejects(store.createDraft(playableDraft()),{code:"encounter-store-invalid"});
    await assert.rejects(store.clearArchive(),{code:"encounter-store-invalid"});
    await assert.rejects(store.takeover(),{code:"encounter-store-invalid"});
    assert.deepEqual(settings.read(),raw);
    assert.equal(events.length,0);
    await settings.set("","",good);
    await store.createDraft(playableDraft());
    assert.deepEqual(settings.read().archive,good.archive);
  }
});
test("a listener error after a durable write does not invite a second mutation or silence later subscribers",async t=>{
  const store=storeFixture();
  const warn=console.warn;
  t.after(()=>{console.warn=warn});
  const warnings=[];
  console.warn=(...data)=>warnings.push(data);
  let revision;
  store.subscribe(()=>{throw Error("closed window")});
  store.subscribe(data=>{revision=data.revision});
  await store.createDraft(playableDraft());
  assert.equal(revision,1);
  assert.ok((await store.load()).active);
  assert.equal(warnings.length,1);
});
