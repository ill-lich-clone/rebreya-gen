import { basketFingerprint, isPurchaseDraftNonEmpty, normalizePurchaseDraft } from "./purchase-core.mjs";

const MODULE_ID = "rebreya-gen";
const FLAG_KEY = "purchaseDraft";

export class PurchaseDraftConflictError extends Error {
  constructor(message = "Черновик закупки уже изменён в другом окне.") {
    super(message);
    this.name = "PurchaseDraftConflictError";
    this.code = "draft-conflict";
  }
}

export class PurchaseDraftStore {
  #cancel;
  #flagKey;
  #moduleId;
  #now;
  #pending = new Map();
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
    const raw = typeof actor?.getFlag === "function"
      ? actor.getFlag(this.#moduleId, this.#flagKey)
      : actor?.flags?.[this.#moduleId]?.[this.#flagKey];
    return normalizePurchaseDraft(raw);
  }

  read(actor) { return this.load(actor); }

  async save(actor, value, { expectedRevision } = {}) {
    if (!actor || typeof actor.setFlag !== "function") throw new TypeError("Персонаж недоступен для сохранения черновика.");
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
    await actor.setFlag(this.#moduleId, this.#flagKey, saved);
    return normalizePurchaseDraft(saved);
  }

  queueSave(actor, value, { expectedRevision } = {}) {
    const actorId = String(actor?.id ?? "").trim();
    if (!actorId) return Promise.reject(new TypeError("Персонаж недоступен для сохранения черновика."));
    const existing = this.#pending.get(actorId);
    if (existing?.timer) this.#cancel(existing.timer);
    const deferred = {};
    deferred.promise = new Promise((resolve, reject) => Object.assign(deferred, { resolve, reject }));
    const entry = existing ?? { actor, expectedRevision, waiters: [] };
    entry.actor = actor;
    entry.value = normalizePurchaseDraft(value);
    entry.expectedRevision = existing ? existing.expectedRevision : expectedRevision;
    entry.waiters.push(deferred);
    entry.timer = this.#schedule(() => { void this.flush(actorId); });
    this.#pending.set(actorId, entry);
    return deferred.promise;
  }

  scheduleSave(actor, value, expectedRevision) {
    return this.queueSave(actor, value, { expectedRevision });
  }

  async flush(actorId) {
    const id = String(actorId ?? "").trim();
    const entry = this.#pending.get(id);
    if (!entry) return null;
    this.#pending.delete(id);
    if (entry.timer) this.#cancel(entry.timer);
    try {
      const saved = await this.save(entry.actor, entry.value, { expectedRevision: entry.expectedRevision });
      entry.waiters.forEach(waiter => waiter.resolve(saved));
      return saved;
    }
    catch (error) {
      entry.waiters.forEach(waiter => waiter.reject(error));
      throw error;
    }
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
    const current = this.load(actor);
    if (current.revision !== expectedRevision) throw new PurchaseDraftConflictError();
    const currentFingerprint = basketFingerprint({ actorId: actor?.id, rows: current.rows });
    if (currentFingerprint !== fingerprint) throw new PurchaseDraftConflictError("Черновик закупки уже содержит другие строки.");
    const user = this.#userProvider();
    if (user?.isGM !== true && actor?.isOwner !== true) throw new Error("У вас нет прав на черновик этого персонажа.");
    if (typeof actor?.unsetFlag === "function") await actor.unsetFlag(this.#moduleId, this.#flagKey);
    else await actor.setFlag(this.#moduleId, this.#flagKey, normalizePurchaseDraft());
    return normalizePurchaseDraft();
  }
}
