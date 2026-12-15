import {
  basketFingerprint,
  isPurchaseDraftNonEmpty,
  normalizePurchaseDraft,
  readPurchaseDraftFlag
} from "./purchase-core.mjs";

const MODULE_ID = "rebreya-gen";
const FLAG_KEY = "purchaseDraft";

export class PurchaseDraftConflictError extends Error {
  constructor(message = "Черновик закупки уже изменён в другом окне.") {
    super(message);
    this.name = "PurchaseDraftConflictError";
    this.code = "draft-conflict";
  }
}

// Foundry can deliver the update hook before actor.update resolves. Keep the
// document busy until that write settles, even for a second application window.
const writingDrafts = new WeakSet();

async function writeDraft(actor, changes) {
  if (writingDrafts.has(actor)) throw new PurchaseDraftConflictError();
  writingDrafts.add(actor);
  try { await actor.update(changes); }
  finally { writingDrafts.delete(actor); }
}

export class PurchaseDraftStore {
  #cancel;
  #flagKey;
  #moduleId;
  #now;
  #pending = new Map();
  #writing = new Map();
  #schedule;
  #userProvider;

  constructor({
    moduleId = MODULE_ID,
    flagKey = FLAG_KEY,
    gameProvider = () => globalThis.game,
    userProvider = () => gameProvider()?.user,
    delayMs = 250,
    now = () => Date.now(),
    setTimer = (callback, delay) => globalThis.setTimeout(callback, delay),
    clearTimer = timer => globalThis.clearTimeout(timer),
    schedule = callback => setTimer(callback, delayMs),
    cancel = timer => clearTimer(timer)
  } = {}) {
    this.#moduleId = moduleId;
    this.#flagKey = flagKey;
    this.#userProvider = userProvider;
    this.#now = now;
    this.#schedule = schedule;
    this.#cancel = cancel;
  }

  load(actor) {
    return normalizePurchaseDraft(readPurchaseDraftFlag(actor, this.#moduleId, this.#flagKey));
  }

  read(actor) { return this.load(actor); }

  async save(actor, value, { expectedRevision } = {}) {
    if (!actor || typeof actor.update !== "function") throw new TypeError("Персонаж недоступен для сохранения черновика.");
    const user = this.#userProvider();
    if (user?.isGM !== true && actor.isOwner !== true) throw new Error("У вас нет прав на черновик этого персонажа.");
    const current = this.load(actor);
    const expected = Number(expectedRevision);
    if (!Number.isSafeInteger(expected) || expected < 0 || current.revision !== expected) {
      throw new PurchaseDraftConflictError();
    }
    const normalized = normalizePurchaseDraft(value);
    const saved = {
      ...normalized,
      revision: current.revision + 1,
      updatedAt: this.#now(),
      updatedBy: String(user?.id ?? "").trim()
    };
    await writeDraft(actor, { flags: { [this.#moduleId]: { [this.#flagKey]: saved } } });
    return normalizePurchaseDraft(saved);
  }

  queueSave(actor, value, { expectedRevision } = {}) {
    const actorId = String(actor?.id ?? "").trim();
    if (!actorId) return Promise.reject(new TypeError("Персонаж недоступен для сохранения черновика."));
    const existing = this.#pending.get(actorId);
    if (existing?.timer) this.#cancel(existing.timer);
    const deferred = {};
    deferred.promise = new Promise((resolve, reject) => Object.assign(deferred, { resolve, reject }));
    const entry = existing ?? { actor, expectedRevision, waiters: [], previous: this.#writing.get(actorId) };
    entry.actor = actor;
    entry.value = normalizePurchaseDraft(value);
    entry.expectedRevision = existing ? existing.expectedRevision : expectedRevision;
    entry.waiters.push(deferred);
    this.#pending.set(actorId, entry);
    // The individual queueSave promises already propagate any write error.
    entry.timer = this.#schedule(() => { void this.flush(actorId).catch(() => {}); });
    return deferred.promise;
  }

  scheduleSave(actor, value, expectedRevision) {
    return this.queueSave(actor, value, { expectedRevision });
  }

  hasQueuedEdit(actorId) {
    return this.#pending.has(actorId) || this.#writing.has(actorId);
  }

  async flush(actorId) {
    const id = String(actorId ?? "").trim();
    const entry = this.#pending.get(id);
    if (!entry) return this.#writing.get(id)?.promise ?? null;
    this.#pending.delete(id);
    if (entry.timer) this.#cancel(entry.timer);
    this.#writing.set(id, entry);
    try {
      entry.promise = this.#commitEntry(entry);
      const saved = await entry.promise;
      entry.waiters.forEach(waiter => waiter.resolve(saved));
      return saved;
    }
    catch (error) {
      entry.waiters.forEach(waiter => waiter.reject(error));
      throw error;
    } finally {
      if (this.#writing.get(id) === entry) this.#writing.delete(id);
    }
  }

  async #commitEntry({ previous, actor, value, expectedRevision }) {
    if (previous) {
      const saved = await previous.promise;
      if (previous.actor === actor && previous.expectedRevision === expectedRevision) expectedRevision = saved.revision;
    }
    return this.save(actor, value, { expectedRevision });
  }

  listAvailableActors(actors, { nonEmptyOnly = false } = {}) {
    const isGM = this.#userProvider()?.isGM === true;
    return [...(actors ?? [])]
      .filter(actor => actor?.type === "character")
      .filter(actor => isGM || actor.isOwner === true)
      .filter(actor => !nonEmptyOnly || isPurchaseDraftNonEmpty(this.load(actor)))
      .sort((left, right) => String(left.name ?? "").localeCompare(String(right.name ?? ""), "ru"));
  }


  listNonEmptyActors(actors) {
    return this.listAvailableActors(actors, { nonEmptyOnly: true });
  }

  async clear(actor, { expectedRevision, fingerprint } = {}) {
    if (!actor || typeof actor.update !== "function") throw new TypeError("Персонаж недоступен для очистки черновика.");
    const current = this.load(actor);
    if (current.revision !== expectedRevision) throw new PurchaseDraftConflictError();
    const currentFingerprint = basketFingerprint({ actorId: actor?.id, rows: current.rows });
    if (currentFingerprint !== fingerprint) throw new PurchaseDraftConflictError("Черновик закупки уже содержит другие строки.");
    const user = this.#userProvider();
    if (user?.isGM !== true && actor?.isOwner !== true) throw new Error("У вас нет прав на черновик этого персонажа.");
    await writeDraft(actor, globalThis._del !== undefined
      ? { flags: { [this.#moduleId]: { [this.#flagKey]: globalThis._del } } }
      : { [`flags.${this.#moduleId}.-=${this.#flagKey}`]: null });
    return normalizePurchaseDraft();
  }
}
