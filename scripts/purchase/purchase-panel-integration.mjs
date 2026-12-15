const MODULE_ID = "rebreya-gen";
let registered = false;
let unavailableWarned = false;

export function getMainApi() {
  return globalThis.game?.rebreyaMain ?? globalThis.game?.modules?.get?.("rebreya-main")?.api ?? null;
}

export function registerPurchasePanelTool({
  mainApi = getMainApi(),
  open,
  userProvider = () => globalThis.game?.user,
  actorsProvider = () => globalThis.game?.actors?.contents ?? []
} = {}) {
  if (registered) return false;
  if (typeof mainApi?.registerPanelTool !== "function") {
    if (!unavailableWarned) {
      console.warn(`${MODULE_ID} | Rebreya Main panel API is unavailable; purchase launcher was not registered.`);
      unavailableWarned = true;
    }
    return false;
  }
  if (typeof open !== "function") throw new TypeError("Purchase app opener is required.");

  const definition = {
    name: `${MODULE_ID}-purchase`,
    title: "Закупка",
    icon: "fa-solid fa-cart-shopping",
    order: 45,
    visible: () => true,
    onChange: () => open()
  };
  try {
    mainApi.registerPanelTool(MODULE_ID, definition);
  } catch (error) {
    console.warn(`${MODULE_ID} | Не удалось зарегистрировать закупку:`, error);
    return false;
  }
  registered = true;
  return true;
}

export function schedulePurchasePanelRegistration({
  defer = callback => globalThis.queueMicrotask(callback),
  mainApiProvider = getMainApi,
  open,
  userProvider,
  actorsProvider
} = {}) {
  if (typeof defer !== "function") throw new TypeError("Purchase panel defer function is required.");
  defer(() => registerPurchasePanelTool({
    mainApi: mainApiProvider(),
    open,
    ...(userProvider ? { userProvider } : {}),
    ...(actorsProvider ? { actorsProvider } : {})
  }));
}

export function resetPurchasePanelRegistrationForTests() {
  registered = false;
  unavailableWarned = false;
}

export function isPurchaseDraftActorChange(changes) {
  return Object.hasOwn(changes ?? {}, `flags.${MODULE_ID}.purchaseDraft`)
    || Object.hasOwn(changes ?? {}, `flags.${MODULE_ID}.-=purchaseDraft`)
    || Object.hasOwn(changes?.flags?.[MODULE_ID] ?? {}, "purchaseDraft")
    || Object.hasOwn(changes?.flags?.[MODULE_ID] ?? {}, "-=purchaseDraft")
    || Object.keys(changes ?? {}).some(key => key.startsWith(`flags.${MODULE_ID}.purchaseDraft.`));
}

export function isPurchaseCurrencyActorChange(changes) {
  if (Object.hasOwn(changes?.system ?? {}, "currency")) return true;
  return Object.keys(changes ?? {}).some(key => key === "system.currency" || key.startsWith("system.currency."));
}

const calendarKeys = new Set(["rebreya-main.groupState", "rebreya-main.groupClockState", "rebreya-main.calendarState"]);

export function affectsCalendarSetting(setting, changes) {
  return calendarKeys.has(setting?.key) && (!changes || Object.hasOwn(changes, "value"));
}

export function affectsCalendarActor(actor, changes) {
  // Main selects a player's active group by ownership of member characters.
  if (actor?.type === "character") {
    const user = globalThis.game?.user;
    if (!changes || !user?.id || user.isGM) return false;
    if (Object.hasOwn(changes, "==ownership")) return true;
    if (!changes.ownership && !Object.keys(changes).some(key => key.startsWith("ownership."))) return false;
    return [user.id, "default", `-=${user.id}`, "-=default"].some(key =>
      Object.hasOwn(changes.ownership ?? {}, key) || Object.hasOwn(changes, `ownership.${key}`));
  }
  if (actor?.type !== "group") return false;
  if (!changes || Object.hasOwn(changes.system ?? {}, "members")
      || Object.hasOwn(changes.flags?.["rebreya-main"] ?? {}, "managedPartyGroup")
      || Object.hasOwn(changes.flags?.["rebreya-main"] ?? {}, "-=managedPartyGroup")) return true;
  return Object.keys(changes).some(key => /^(system\.members|ownership|flags\.rebreya-main\.(?:-=)?managedPartyGroup)(\.|$)/u.test(key));
}
