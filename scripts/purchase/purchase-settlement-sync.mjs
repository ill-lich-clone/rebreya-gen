const CHANNEL = "module.rebreya-gen";

function requestId() {
  return globalThis.crypto?.randomUUID?.() ?? `shopping-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export class PurchaseSettlementSync {
  #activeGMProvider;
  #currentUserProvider;
  #handleRequest;
  #handleStateUpdate;
  #listener;
  #pending = new Map();
  #readinessPending = new Map();
  #readinessTimeoutMs;
  #requestTimeoutMs;
  #socket;
  #userLookup;

  constructor({ socket, currentUserProvider, activeGMProvider, userLookup, handleRequest, handleStateUpdate, requestTimeoutMs = 10000, readinessTimeoutMs = 2000 }) {
    this.#socket = socket;
    this.#currentUserProvider = currentUserProvider;
    this.#activeGMProvider = activeGMProvider;
    this.#userLookup = userLookup;
    this.#handleRequest = handleRequest;
    this.#handleStateUpdate = handleStateUpdate;
    this.#requestTimeoutMs = requestTimeoutMs;
    this.#readinessTimeoutMs = readinessTimeoutMs;
  }

  async activeGMReady() {
    this.initialize();
    const user = this.#currentUserProvider?.();
    const activeGM = this.#activeGMProvider?.();
    if (!user?.id || !activeGM?.id || activeGM.active === false) return false;
    if (user.isGM && user.id === activeGM.id) return true;
    if (typeof this.#socket?.emit !== "function") return false;
    const id = requestId();
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.#readinessPending.delete(id);
        resolve(false);
      }, this.#readinessTimeoutMs);
      this.#readinessPending.set(id, { resolve, timer, gmId: activeGM.id });
      try {
        this.#socket.emit(CHANNEL, {
          type: "readiness-ping", requestId: id, senderId: user.id, gmId: activeGM.id
        });
      }
      catch {
        this.#readinessPending.delete(id);
        clearTimeout(timer);
        resolve(false);
      }
    });
  }

  initialize() {
    if (this.#listener) return;
    if (typeof this.#socket?.on !== "function") return;
    this.#listener = (message, transportSenderId) => { void this.#onMessage(message, transportSenderId); };
    this.#socket.on(CHANNEL, this.#listener);
  }

  broadcastState(state) {
    const user = this.#currentUserProvider?.();
    if (!user?.isGM || !user.id || typeof this.#socket?.emit !== "function") return false;
    try {
      this.#socket.emit(CHANNEL, { type: "state-updated", senderId: user.id, state });
      return true;
    }
    catch { return false; }
  }

  async request(action, payload = {}, { id = requestId() } = {}) {
    this.initialize();
    const user = this.#currentUserProvider?.();
    const activeGM = this.#activeGMProvider?.();
    if (!user?.id || !activeGM?.id || activeGM.active === false) {
      throw new Error("Для изменения торговых запасов нужен активный мастер.");
    }
    if (typeof this.#socket?.emit !== "function") {
      throw new Error("Сокет Foundry недоступен.");
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(Object.assign(new Error("Мастер не ответил на запрос торговых запасов."), { code: "socket-timeout" }));
      }, this.#requestTimeoutMs);
      this.#pending.set(id, { resolve, reject, timer, gmId: activeGM.id });
      this.#socket.emit(CHANNEL, {
        type: "request",
        requestId: id,
        action,
        senderId: user.id,
        gmId: activeGM.id,
        payload
      });
    });
  }

  async #onMessage(message, transportSenderId) {
    if (!message || typeof message !== "object") return;
    if (typeof transportSenderId !== "string" || !transportSenderId) return;
    const user = this.#currentUserProvider?.();
    if (message.type === "state-updated") {
      if (message.senderId !== transportSenderId) return;
      const sender = this.#userLookup?.(transportSenderId);
      if (!sender?.isGM || sender.active === false) return;
      this.#handleStateUpdate?.(message.state);
      return;
    }
    if (message.type === "readiness-pong") {
      if (message.gmId !== transportSenderId || message.recipientId !== user?.id) return;
      const pending = this.#readinessPending.get(message.requestId);
      if (!pending || pending.gmId !== message.gmId) return;
      this.#readinessPending.delete(message.requestId);
      clearTimeout(pending.timer);
      pending.resolve(true);
      return;
    }
    if (message.type === "readiness-ping") {
      if (message.senderId !== transportSenderId) return;
      const activeGM = this.#activeGMProvider?.();
      if (!user?.isGM || user.id !== activeGM?.id || message.gmId !== user.id || !message.requestId) return;
      const sender = this.#userLookup?.(message.senderId);
      if (!sender?.id || sender.active === false) return;
      this.#socket?.emit?.(CHANNEL, {
        type: "readiness-pong", requestId: message.requestId, recipientId: sender.id, gmId: user.id
      });
      return;
    }
    if (message.type === "result") {
      if (message.gmId !== transportSenderId) return;
      if (message.recipientId !== user?.id) return;
      const pending = this.#pending.get(message.requestId);
      if (!pending || pending.gmId !== message.gmId) return;
      this.#pending.delete(message.requestId);
      clearTimeout(pending.timer);
      if (message.ok) pending.resolve(message.result);
      else pending.reject(Object.assign(new Error(message.error?.message || "Запрос торговых запасов отклонён."), {
        code: message.error?.code || "request-rejected"
      }));
      return;
    }
    if (message.type !== "request") return;
    if (message.senderId !== transportSenderId) return;
    const activeGM = this.#activeGMProvider?.();
    if (!user?.isGM || user.id !== activeGM?.id || message.gmId !== user.id) return;
    const sender = this.#userLookup?.(message.senderId);
    if (!sender?.id || sender.active === false || !message.requestId || typeof message.action !== "string") return;
    let result;
    let error;
    try {
      result = await this.#handleRequest(message.action, message.payload, { sender, requestId: message.requestId });
    }
    catch (cause) {
      error = { code: cause?.code || "request-rejected", message: cause?.message || "Запрос отклонён." };
    }
    this.#socket?.emit?.(CHANNEL, {
      type: "result",
      requestId: message.requestId,
      recipientId: sender.id,
      gmId: user.id,
      ok: !error,
      ...(error ? { error } : { result })
    });
  }
}
