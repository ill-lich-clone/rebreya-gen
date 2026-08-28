const MODULE_ID = "rebreya-gen";
let registered = false;
let unavailableWarned = false;

export function registerPurchasePanelTool({
  mainApi = globalThis.game?.rebreyaMain ?? globalThis.game?.modules?.get?.("rebreya-main")?.api,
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
    visible: () => userProvider()?.isGM === true
      || [...(actorsProvider() ?? [])].some(actor => actor?.type === "character" && actor.isOwner === true),
    onChange: () => open()
  };
  mainApi.registerPanelTool(MODULE_ID, definition);
  registered = true;
  return true;
}

export function schedulePurchasePanelRegistration({
  defer = callback => globalThis.queueMicrotask(callback),
  mainApiProvider = () => globalThis.game?.rebreyaMain ?? globalThis.game?.modules?.get?.("rebreya-main")?.api,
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
    || Object.hasOwn(changes?.flags?.[MODULE_ID] ?? {}, "purchaseDraft");
}

export function isPurchaseCurrencyActorChange(changes) {
  if (Object.hasOwn(changes?.system ?? {}, "currency")) return true;
  return Object.keys(changes ?? {}).some(key => key === "system.currency" || key.startsWith("system.currency."));
}
