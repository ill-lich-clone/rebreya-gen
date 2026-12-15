import {
  QUICK_ENCOUNTER_SCHEMA_VERSION,
  compactCompletedSession,
  createQuickEncounterSession,
  reduceQuickEncounter
} from "./quick-encounter-state.mjs";

const MODULE_ID = "rebreya-gen";

export const QUICK_ENCOUNTER_SETTING_KEY = "quickEncounterStore";
export const DEFAULT_QUICK_ENCOUNTER_STORE = Object.freeze({
  schemaVersion: QUICK_ENCOUNTER_SCHEMA_VERSION,
  revision: 0,
  active: null,
  archive: []
});

function clone(value) {
  return structuredClone(value);
}

function validSession(value) {
  return Boolean(value && typeof value === "object"
    && typeof value.id === "string" && value.id
    && typeof value.ownerUserId === "string" && value.ownerUserId
    && typeof value.phase === "string"
    && Array.isArray(value.party) && Array.isArray(value.enemies)
    && value.submissions && typeof value.submissions === "object"
    && Array.isArray(value.events) && Array.isArray(value.processedEventIds));
}

function normalizeStore(value, writing = false) {
  if (value == null) return clone(DEFAULT_QUICK_ENCOUNTER_STORE);
  if (!value || typeof value !== "object"
    || value.schemaVersion !== QUICK_ENCOUNTER_SCHEMA_VERSION
    || !Number.isSafeInteger(value.revision) || value.revision < 0 || (writing && value.revision === Number.MAX_SAFE_INTEGER)
    || !Array.isArray(value.archive)
    || !(value.active === null || validSession(value.active))) {
    if (writing) throw Object.assign(new Error("Не удалось прочитать версию или сессию быстрого столкновения. Архив сохранён. Проверьте версию модуля и резервную копию мира."), { code: "encounter-store-invalid" });
    return clone(DEFAULT_QUICK_ENCOUNTER_STORE);
  }
  return {
    schemaVersion: QUICK_ENCOUNTER_SCHEMA_VERSION,
    revision: value.revision,
    active: clone(value.active),
    archive: clone(value.archive)
  };
}

export function registerQuickEncounterSetting(settings = globalThis.game?.settings) {
  settings?.register?.(MODULE_ID, QUICK_ENCOUNTER_SETTING_KEY, {
    name: "Quick encounter state",
    hint: "Durable active quick encounter and recent history.",
    scope: "world",
    config: false,
    type: Object,
    default: clone(DEFAULT_QUICK_ENCOUNTER_STORE)
  });
}

export class QuickEncounterStore {
  #settings;
  #users;
  #currentUser;
  #now;
  #createId;
  #listeners = new Set();
  #writeQueue = Promise.resolve();

  constructor({
    settings = globalThis.game?.settings,
    users = () => Array.from(globalThis.game?.users ?? []),
    currentUser = () => globalThis.game?.user,
    now = () => Date.now(),
    createId = () => globalThis.foundry?.utils?.randomID?.() ?? crypto.randomUUID()
  } = {}) {
    this.#settings = settings;
    this.#users = users;
    this.#currentUser = currentUser;
    this.#now = now;
    this.#createId = createId;
  }

  #assertGM() {
    const user = this.#currentUser?.();
    if (!user?.isGM) throw new Error("Only a GM may modify quick encounters.");
    return user;
  }

  #read(writing = true) {
    return normalizeStore(this.#settings?.get?.(MODULE_ID, QUICK_ENCOUNTER_SETTING_KEY), writing);
  }

  async #persist(next, completed = null) {
    if (typeof this.#settings?.set !== "function") throw new Error("Хранилище быстрых столкновений недоступно.");
    await this.#settings.set(MODULE_ID, QUICK_ENCOUNTER_SETTING_KEY, clone(next));
    const persisted = clone(next);
    for (const listener of this.#listeners) {
      try { listener(clone(persisted), completed && clone(completed)); }
      catch (error) { console.warn("rebreya-gen | Ошибка обновления окна быстрого столкновения", error); }
    }
    return persisted;
  }

  #enqueue(operation) {
    const run = this.#writeQueue.then(operation, operation);
    this.#writeQueue = run.catch(() => undefined);
    return run;
  }

  async load() {
    return this.#read(false);
  }

  createDraft(input = {}) {
    return this.#enqueue(async () => {
      const user = this.#assertGM();
      const current = this.#read();
      if (current.active) throw new Error("An active quick encounter already exists.");
      const createdAt = this.#now();
      const active = createQuickEncounterSession({
        ...clone(input),
        id: input.id ?? this.#createId(),
        ownerUserId: user.id,
        createdAt
      });
      const next = { ...current, revision: current.revision + 1, active };
      await this.#persist(next);
      return clone(active);
    });
  }

  dispatch(event) {
    return this.#enqueue(async () => {
      const user = this.#assertGM();
      const current = this.#read();
      if (!current.active) throw new Error("No active quick encounter exists.");
      const owner = this.#users().find(candidate => candidate.id === current.active.ownerUserId);
      const reduced = reduceQuickEncounter(current.active, clone(event), {
        actorUserId: user.id,
        ownerActive: owner?.active === true,
        now: this.#now()
      });
      if (reduced === current.active) return clone(current.active);

      const completed = reduced.status === "completed" || reduced.phase === "complete";
      const next = {
        ...current,
        revision: current.revision + 1,
        active: completed ? null : clone(reduced),
        archive: completed
          ? [...current.archive.slice(-49), compactCompletedSession(reduced)]
          : current.archive
      };
      await this.#persist(next, completed ? reduced : null);
      return clone(reduced);
    });
  }

  takeover() {
    return this.#enqueue(async () => {
      const user = this.#assertGM();
      const current = this.#read();
      if (!current.active) throw new Error("No active quick encounter exists.");
      const owner = this.#users().find(candidate => candidate.id === current.active.ownerUserId);
      if (owner?.active === true) throw new Error("Текущий владелец активен; takeover недоступен.");
      const reduced = reduceQuickEncounter(current.active, {
        eventId: `takeover:${this.#createId()}`,
        type: "OWNER_TAKEN_OVER",
        ownerUserId: user.id
      }, {
        actorUserId: user.id,
        ownerActive: false,
        now: this.#now()
      });
      const next = { ...current, revision: current.revision + 1, active: clone(reduced) };
      await this.#persist(next);
      return clone(reduced);
    });
  }

  clearArchive() {
    return this.#enqueue(async () => {
      this.#assertGM();
      const current = this.#read();
      const next = { ...current, revision: current.revision + 1, archive: [] };
      return this.#persist(next);
    });
  }

  subscribe(listener) {
    if (typeof listener !== "function") throw new TypeError("Quick encounter listener must be a function.");
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
