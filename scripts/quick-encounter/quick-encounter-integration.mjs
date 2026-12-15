import { RebreyaQuickEncounterApplication, openQuickEncounterApplication } from "./quick-encounter-app.mjs";
import { submissionFromChatMessage, supportsQuickEncounterSystem } from "./quick-encounter-dnd5e-adapter.mjs";
import { QuickEncounterStore, registerQuickEncounterSetting } from "./quick-encounter-store.mjs";

const MODULE_ID = "rebreya-gen";
let initialized = false;
let activeApp = null;
let activeAppPromise = null;
let singletonStore = null;
let initializationDependencies = {};

function currentUser(dependencies = {}) {
  return dependencies.currentUser?.() ?? globalThis.game?.user;
}

function currentSystem(dependencies = {}) {
  return dependencies.system?.() ?? globalThis.game?.system;
}

function getStore(dependencies = {}) {
  if (dependencies.store) return dependencies.store;
  singletonStore ??= new QuickEncounterStore();
  return singletonStore;
}

function capabilityReason(capability) {
  if (capability.status === "unsupported-version") {
    return `Поддерживается dnd5e 5.2.x и 6.0.x. Обнаружена ${capability.systemVersion || "неизвестная версия"}.`;
  }
  return `Быстрые энкаунтеры поддерживают только dnd5e 5.2.x и 6.0.x. Обнаружена ${capability.systemId || "неизвестная система"}.`;
}

async function refreshQuickEncounterFromStore(dependencies = initializationDependencies) {
  if (!activeApp?.rendered) return;
  const snapshot = await getStore(dependencies).load();
  activeApp.refresh?.(snapshot.active, snapshot.revision);
}

export function initializeQuickEncounterFeature(dependencies = {}) {
  if (initialized) return;
  initialized = true;
  initializationDependencies = dependencies;
  singletonStore = dependencies.store ?? singletonStore;
  registerQuickEncounterSetting(dependencies.settings);
  const hooks = dependencies.hooks ?? globalThis.Hooks;
  const refreshOwner = user => {
    if (!activeApp?.rendered || !user?.id || activeApp.session?.ownerUserId !== user.id
        || currentUser(dependencies)?.id === user.id) return;
    activeApp.render(false);
  };
  hooks?.on?.("userConnected", refreshOwner);
  hooks?.on?.("deleteUser", refreshOwner);
  hooks?.on?.("createChatMessage", message => {
    void handleQuickEncounterChatMessage(message, dependencies).catch(error => console.warn(`${MODULE_ID} | Ошибка заявки из чата:`, error));
  });
  hooks?.on?.("updateSetting", (setting, changes, options, userId) => {
    if (setting?.key !== `${MODULE_ID}.quickEncounterStore`) return;
    // The originating client already receives the snapshot via the store subscription.
    if (userId && currentUser(dependencies)?.id === userId) return;
    void refreshQuickEncounterFromStore(dependencies).catch(error => console.warn(`${MODULE_ID} | Ошибка обновления энкаунтера:`, error));
  });
}

export async function handleQuickEncounterChatMessage(message, dependencies = initializationDependencies) {
  const user = currentUser(dependencies);
  if (!user?.isGM || supportsQuickEncounterSystem(currentSystem(dependencies)).status !== "supported") return null;
  const store = getStore(dependencies);
  const snapshot = await store.load();
  const session = snapshot?.active;
  if (!session || session.status !== "active" || session.phase === "complete" || session.ownerUserId !== user.id) return null;
  const extract = dependencies.submissionFromChatMessage ?? submissionFromChatMessage;
  const submission = await extract(message, session, dependencies.adapterDependencies ?? dependencies);
  if (!submission?.id || session.submissions?.[submission.id]) return null;
  return store.dispatch({
    eventId: `chat:${submission.id}`, sessionId: session.id,
    type: "SUBMISSION_QUEUED",
    submission
  });
}

export function canUseQuickEncounter(dependencies = {}) {
  return Boolean(currentUser(dependencies)?.isGM
    && supportsQuickEncounterSystem(currentSystem(dependencies)).status === "supported");
}

export async function openQuickEncounter(dependencies = {}) {
  const user = currentUser(dependencies);
  if (!user?.isGM) {
    globalThis.ui?.notifications?.warn?.("Быстрый энкаунтер доступен только мастеру.");
    return null;
  }
  const capability = supportsQuickEncounterSystem(currentSystem(dependencies));
  if (capability.status !== "supported") {
    globalThis.ui?.notifications?.warn?.(capabilityReason(capability));
    return null;
  }
  if (activeApp?.rendered) {
    activeApp.bringToFront?.();
    return activeApp;
  }
  if (activeAppPromise) return activeAppPromise;
  const openApplication = dependencies.openApplication ?? openQuickEncounterApplication;
  activeAppPromise = Promise.resolve(openApplication({
    store: getStore(dependencies),
    capability,
    adapter: dependencies.adapter
  })).then(app => {
    activeApp = app;
    return app;
  }).finally(() => {
    activeAppPromise = null;
  });
  return activeAppPromise;
}

export function getQuickEncounterApplication() {
  return activeApp;
}

function openFromControl(open) {
  const report = error => {
    globalThis.ui?.notifications?.error?.(error?.message || "Не удалось открыть быстрое столкновение.");
    console.error(`${MODULE_ID} | Quick encounter control click failed.`, error);
  };
  try { void Promise.resolve(open()).catch(report); }
  catch (error) { report(error); }
  return true;
}

export function createQuickEncounterSceneTool({ open = openQuickEncounter } = {}) {
  return {
    name: "rebreya-gen-quick-encounter",
    title: "Быстрый энкаунтер",
    icon: "fa-solid fa-bolt",
    order: 35,
    button: true,
    visible: globalThis.game?.user?.isGM,
    onChange: () => openFromControl(open)
  };
}

export function registerQuickEncounterKeybinding(keybindings = globalThis.game?.keybindings, { open = openQuickEncounter } = {}) {
  keybindings?.register?.(MODULE_ID, "openQuickEncounter", {
    name: "Открыть быстрый энкаунтер",
    hint: "Открывает двухраундовый быстрый энкаунтер Rebreya-gen.",
    editable: [],
    restricted: true,
    onDown: () => openFromControl(open)
  });
}

export function resetQuickEncounterIntegrationForTests() {
  initialized = false;
  activeApp = null;
  activeAppPromise = null;
  singletonStore = null;
  initializationDependencies = {};
}

export { RebreyaQuickEncounterApplication };
