import { extractTableResultText } from "./table-result.mjs";
import { PurchaseDraftStore } from "./purchase/purchase-draft-store.mjs";
import { basketFingerprint } from "./purchase/purchase-core.mjs";
import {
  RebreyaEncounterCalculatorApplication,
  calculateEncounterDifficulty,
  canUseEncounterCalculator,
  openEncounterCalculator
} from "./encounter-calculator.mjs";
import {
  EncounterSimulatorApp,
  openEncounterSimulator
} from "./encounter-simulator-app.mjs";
import { registerCombatBehaviorSettings } from "./combat-behavior-settings.mjs";
import {
  RebreyaNpcGeneratorApplication,
  canUseNpcGenerator,
  exportNpcToJournal,
  openNpcGenerator
} from "./npc-generator-app.mjs";
import {
  RebreyaPurchaseApplication,
  openPurchaseApp,
  refreshOpenPurchaseApp
} from "./purchase/purchase-app.mjs";
import {
  getPurchaseSettlementStore,
  registerShoppingSettlementSetting
} from "./purchase/purchase-settlement-store.mjs";
import {
  affectsCalendarActor,
  affectsCalendarSetting,
  isPurchaseCurrencyActorChange,
  isPurchaseDraftActorChange,
  schedulePurchasePanelRegistration
} from "./purchase/purchase-panel-integration.mjs";
import {
  RebreyaQuickEncounterApplication,
  canUseQuickEncounter,
  createQuickEncounterSceneTool,
  initializeQuickEncounterFeature,
  openQuickEncounter,
  registerQuickEncounterKeybinding
} from "./quick-encounter/quick-encounter-integration.mjs";

const MODULE_ID = "rebreya-gen";
const APP_ID = "rebreya-gen-tavern-generator-app";
const CONTROL_NAME = "rebreya-gen-control";
const PANEL_TOOL_NAME = "rebreya-gen-panel";

let activeApp = null;

class RebreyaTavernGeneratorApplication extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: [MODULE_ID],
    tag: "section",
    window: {
      title: "Генератор таверн",
      icon: "fa-solid fa-beer-mug-empty",
      resizable: true
    },
    position: {
      width: 1180,
      height: 820
    }
  };

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "ttg-shell";

    const iframe = document.createElement("iframe");
    iframe.className = "ttg-frame";
    iframe.title = "Генератор таверн Rebreya-gen";
    iframe.src = foundry.utils.getRoute(`modules/${MODULE_ID}/site/index.html`);
    iframe.setAttribute("loading", "eager");

    root.append(iframe);
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onClose(options) {
    super._onClose(options);
    if (activeApp === this) activeApp = null;
  }
}

function canUseGenerator() {
  return Boolean(game.user?.isGM);
}

function denyGeneratorAccess() {
  ui.notifications?.warn("Генератор таверн доступен только мастеру.");
  return null;
}

function openTavernGenerator() {
  if (!canUseGenerator()) return denyGeneratorAccess();

  if (activeApp?.rendered) {
    activeApp.bringToFront();
    centerApplicationWindow(activeApp);
    return activeApp;
  }

  activeApp = new RebreyaTavernGeneratorApplication();
  activeApp.render(true);
  requestAnimationFrame(() => centerApplicationWindow(activeApp));
  return activeApp;
}

function centerApplicationWindow(app) {
  if (!app?.setPosition) return;

  const margin = 40;
  const width = Math.min(1180, Math.max(760, window.innerWidth - margin));
  const height = Math.min(820, Math.max(640, window.innerHeight - margin));
  const left = Math.max(8, Math.round((window.innerWidth - width) / 2));
  const top = Math.max(8, Math.round((window.innerHeight - height) / 2));

  app.setPosition({ width, height, left, top });
}

async function rollDroppedTable(dropData) {
  if (!canUseGenerator()) return { ok: false, error: "Генератор таверн доступен только мастеру." };

  const table = await resolveRollTable(dropData);
  if (!table) return { ok: false, error: "Перетащенный документ не является RollTable." };
  return rollTableDocument(table);
}

async function rollTableByUuid(uuid) {
  if (!canUseGenerator()) return { ok: false, error: "Генератор таверн доступен только мастеру." };

  const table = await resolveRollTable({ uuid });
  if (!table) return { ok: false, error: "Таблица слухов больше не найдена." };
  return rollTableDocument(table);
}

async function resolveRollTable(dropData = {}) {
  let table = null;
  const fromUuidFn = globalThis.fromUuid ?? foundry.utils?.fromUuid;

  if (dropData.uuid && fromUuidFn) {
    table = await fromUuidFn(dropData.uuid);
  }

  if (!table && dropData.pack && dropData.id) {
    table = await game.packs.get(dropData.pack)?.getDocument(dropData.id);
  }

  if (!table && dropData.type === "RollTable" && dropData.id) {
    table = game.tables.get(dropData.id);
  }

  const documentName = table?.documentName ?? table?.constructor?.documentName;
  return documentName === "RollTable" ? table : null;
}

async function rollTableDocument(table) {
  const draw = await table.draw({ displayChat: false, recursive: true });
  const results = draw?.results ?? draw?.RollTableDraw?.results ?? [];
  const result = results[0];
  const text = extractTableResultText(result);

  if (!text) {
    return {
      ok: false,
      uuid: table.uuid,
      tableName: table.name,
      error: "Таблица бросилась, но результат оказался пустым."
    };
  }

  return {
    ok: true,
    uuid: table.uuid,
    tableName: table.name,
    text
  };
}

async function ensureTavernFolder() {
  const folder = game.folders.find(f => f.type === "JournalEntry" && f.name === "Таверны");
  if (folder) return folder;

  return Folder.create({
    name: "Таверны",
    type: "JournalEntry",
    sorting: "a",
    color: "#8a5a2b"
  });
}

async function exportTavernToJournal(payload = {}) {
  if (!canUseGenerator()) return { ok: false, error: "Генератор таверн доступен только мастеру." };

  const sections = Array.isArray(payload.sections) ? payload.sections : [];
  if (!sections.length) return { ok: false, error: "В таверне пока нет заполненных строк для экспорта." };

  const folder = await ensureTavernFolder();
  const name = sanitizeJournalName(payload.title);
  const content = buildJournalContent({ ...payload, title: name, sections });
  const journal = await JournalEntry.create({
    name,
    folder: folder.id,
    pages: [{
      name: "Описание",
      type: "text",
      title: { show: false },
      text: {
        format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
        content
      }
    }]
  });

  journal.sheet?.render(true);
  ui.notifications?.info(`Таверна сохранена в журнал "${journal.name}".`);
  return { ok: true, id: journal.id, uuid: journal.uuid, name: journal.name, folder: folder.name };
}

function sanitizeJournalName(value) {
  const text = stripHtml(String(value ?? "")).replace(/[<>:"/\\|?*\u0000-\u001F]/g, "").replace(/\s+/g, " ").trim();
  return (text || "Таверна").slice(0, 90);
}

function buildJournalContent(payload) {
  const title = escapeHtml(payload.title || "Таверна");
  const sectionHtml = payload.sections.map(section => {
    const rows = (section.rows ?? []).map(row => (
      `<dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd>`
    )).join("");
    return `<section><h2>${escapeHtml(section.title)}</h2><dl>${rows}</dl></section>`;
  }).join("");

  return `<article class="rebreya-tavern-journal"><h1>${title}</h1>${sectionHtml}</article>`;
}

function stripHtml(value) {
  const element = document.createElement("div");
  element.innerHTML = value;
  return element.textContent ?? "";
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = String(value ?? "");
  return element.innerHTML;
}

function createSafeControlAction(callback, errorLabel) {
  return (_event, active = true) => {
    if (active === false) return false;

    try {
      callback();
    }
    catch (error) {
      console.error(`${MODULE_ID} | ${errorLabel}`, error);
    }

    return true;
  };
}

function createModuleSceneToolsRecord() {
  return {
    [PANEL_TOOL_NAME]: {
      name: PANEL_TOOL_NAME,
      title: "Rebreya-gen",
      icon: "fa-solid fa-mug-hot",
      order: 0,
      visible: true
    },
    [`${MODULE_ID}-tavern`]: {
      name: `${MODULE_ID}-tavern`,
      title: "Генератор таверн",
      icon: "fa-solid fa-beer-mug-empty",
      order: 10,
      button: true,
      visible: game.user?.isGM,
      onChange: createSafeControlAction(openTavernGenerator, "Tavern generator control click failed.")
    },
    [`${MODULE_ID}-npc`]: {
      name: `${MODULE_ID}-npc`,
      title: "Генератор НПС",
      icon: "fa-solid fa-user-pen",
      order: 20,
      button: true,
      visible: game.user?.isGM,
      onChange: createSafeControlAction(openNpcGenerator, "NPC generator control click failed.")
    },
    [`${MODULE_ID}-encounter`]: {
      name: `${MODULE_ID}-encounter`,
      title: "Калькулятор сложности",
      icon: "fa-solid fa-scale-balanced",
      order: 30,
      button: true,
      visible: game.user?.isGM,
      onChange: createSafeControlAction(openEncounterCalculator, "Encounter calculator control click failed.")
    },
    [`${MODULE_ID}-quick-encounter`]: createQuickEncounterSceneTool({ open: openQuickEncounter }),
    [`${MODULE_ID}-simulator`]: {
      name: `${MODULE_ID}-simulator`,
      title: "Симулятор боя",
      icon: "fa-solid fa-dice-d20",
      order: 40,
      button: true,
      visible: game.user?.isGM,
      onChange: createSafeControlAction(openEncounterSimulator, "Encounter simulator control click failed.")
    }
  };
}

function createModuleSceneToolsArray() {
  return Object.values(createModuleSceneToolsRecord());
}

function getTokenControlOrder(controls) {
  const tokenControl = Array.isArray(controls)
    ? controls.find(control => control?.name === "tokens" || control?.name === "token")
    : controls?.tokens ?? controls?.token ?? null;
  const tokenOrder = Number(tokenControl?.order ?? 0);
  return Number.isFinite(tokenOrder) ? tokenOrder : 0;
}

function buildModuleControlRecord(controls) {
  return {
    name: CONTROL_NAME,
    title: "Rebreya-gen",
    icon: "fa-solid fa-mug-hot",
    order: getTokenControlOrder(controls) + 2,
    visible: game.user?.isGM,
    tools: createModuleSceneToolsRecord(),
    activeTool: PANEL_TOOL_NAME
  };
}

function buildModuleControlArrayEntry(controls) {
  return {
    name: CONTROL_NAME,
    title: "Rebreya-gen",
    icon: "fa-solid fa-mug-hot",
    order: getTokenControlOrder(controls) + 2,
    visible: game.user?.isGM,
    tools: createModuleSceneToolsArray(),
    activeTool: PANEL_TOOL_NAME
  };
}

function registerModuleControlInRecord(controls) {
  if (!controls || controls[CONTROL_NAME]) return;
  controls[CONTROL_NAME] = buildModuleControlRecord(controls);
}

function registerModuleControlInArray(controls) {
  if (!Array.isArray(controls) || controls.some(control => control?.name === CONTROL_NAME)) return;

  const moduleControl = buildModuleControlArrayEntry(controls);
  const tokenIndex = controls.findIndex(control => control?.name === "tokens" || control?.name === "token");
  if (tokenIndex >= 0) controls.splice(tokenIndex + 1, 0, moduleControl);
  else controls.push(moduleControl);
}

function registerModuleSceneControl(controls) {
  if (Array.isArray(controls)) {
    registerModuleControlInArray(controls);
    return;
  }

  if (controls && typeof controls === "object") {
    registerModuleControlInRecord(controls);
  }
}

function resolveActor(actorOrId) {
  if (actorOrId && typeof actorOrId === "object" && typeof actorOrId.update === "function") {
    return actorOrId;
  }
  const idOrName = String(actorOrId ?? "").trim();
  if (!idOrName) return null;
  return globalThis.game?.actors?.get?.(idOrName)
    ?? globalThis.game?.actors?.getName?.(idOrName)
    ?? globalThis.game?.actors?.contents?.find?.(actor => actor.id === idOrName || actor.name === idOrName)
    ?? null;
}

function resetActorPurchaseDraft(actorOrId) {
  return resetPurchaseDraft(actorOrId, true);
}

function resetPendingPurchase(actorOrId) {
  return resetPurchaseDraft(actorOrId, false);
}

async function resetPurchaseDraft(actorOrId, clearRows) {
  const actor = resolveActor(actorOrId);
  if (!actor) throw new Error("Персонаж не найден.");
  const store = new PurchaseDraftStore();
  const current = store.load(actor);
  if (!clearRows && !current.pendingPurchase) return false;
  if (current.pendingPurchase) {
    await getPurchaseSettlementStore().releasePurchase({ actor, transactionId: current.pendingPurchase.transactionId });
  }
  const expectedRevision = current.revision;
  if (clearRows) {
    await store.clear(actor, { expectedRevision, fingerprint: basketFingerprint({ actorId: actor.id, rows: current.rows }) });
  } else {
    await store.save(actor, { ...current, pendingPurchase: null }, { expectedRevision });
  }
  return true;
}

const api = {
  open: openTavernGenerator,
  openTavernGenerator,
  openNpcGenerator,
  openEncounterCalculator,
  openEncounterSimulator,
  openQuickEncounter,
  openPurchaseApp,
  resetActorPurchaseDraft,
  resetPendingPurchase,
  canUseGenerator,
  canUseNpcGenerator,
  canUseEncounterCalculator,
  canUseQuickEncounter,
  calculateEncounterDifficulty,
  rollDroppedTable,
  rollTableByUuid,
  exportTavernToJournal,
  exportNpcToJournal,
  Application: RebreyaTavernGeneratorApplication,
  TavernApplication: RebreyaTavernGeneratorApplication,
  NpcApplication: RebreyaNpcGeneratorApplication,
  EncounterApplication: RebreyaEncounterCalculatorApplication,
  SimulatorApplication: EncounterSimulatorApp,
  QuickEncounterApplication: RebreyaQuickEncounterApplication,
  PurchaseApplication: RebreyaPurchaseApplication
};

Hooks.once("init", () => {
  const module = game.modules.get(MODULE_ID);
  if (module) module.api = api;
  globalThis.RebreyaGen = api;
  globalThis.TentaculusTavernGenerator = api;
  registerCombatBehaviorSettings();
  registerShoppingSettlementSetting(game.settings, {
    onChange: value => getPurchaseSettlementStore().notify(value)
  });
  schedulePurchasePanelRegistration({ open: openPurchaseApp });
  initializeQuickEncounterFeature();
  registerQuickEncounterKeybinding();

  game.keybindings.register(MODULE_ID, "open", {
    name: "Открыть генератор таверн",
    hint: "Открывает генератор таверн Rebreya-gen в отдельном окне Foundry.",
    editable: [],
    restricted: true,
    onDown: () => {
      if (!canUseGenerator()) return false;
      openTavernGenerator();
      return true;
    }
  });

  game.keybindings.register(MODULE_ID, "openNpcGenerator", {
    name: "Открыть генератор НПС",
    hint: "Открывает генератор НПС Rebreya-gen в отдельном окне Foundry.",
    editable: [],
    restricted: true,
    onDown: () => {
      if (!canUseNpcGenerator()) return false;
      openNpcGenerator();
      return true;
    }
  });

  game.keybindings.register(MODULE_ID, "openEncounterCalculator", {
    name: "Открыть калькулятор сложности",
    hint: "Открывает калькулятор сложности боевой сцены для D&D 5e.",
    editable: [],
    restricted: true,
    onDown: () => {
      if (!canUseEncounterCalculator()) return false;
      openEncounterCalculator();
      return true;
    }
  });
});

Hooks.on("getSceneControlButtons", controls => {
  if (!canUseGenerator()) return;

  registerModuleSceneControl(controls);
});

Hooks.once("ready", () => {
  schedulePurchasePanelRegistration({ open: openPurchaseApp });
  const settlementStore = getPurchaseSettlementStore();
  settlementStore.initializeSocket();
  queueMicrotask(() => {
    checkPurchaseCalendar();
    void settlementStore.loadCities().catch(error => {
      console.warn(`${MODULE_ID} | Не удалось загрузить города для закупки:`, error);
    });
  });
});

function checkPurchaseCalendar() {
  void getPurchaseSettlementStore().checkCalendar().catch(error => {
    console.warn(`${MODULE_ID} | Не удалось проверить календарь закупки:`, error);
  });
}

Hooks.on("updateActor", (actor, changes) => {
  if (affectsCalendarActor(actor, changes)) checkPurchaseCalendar();
  const draftChanged = isPurchaseDraftActorChange(changes);
  if (!draftChanged && !isPurchaseCurrencyActorChange(changes)) return;
  refreshOpenPurchaseApp(actor, { reloadDraft: draftChanged });
});

function rememberPurchaseOutcome(setting) {
  if (setting?.key !== "rebreya-main.purchaseBasketJournal") return;
  void getPurchaseSettlementStore().capturePurchaseOutcome(setting).catch(error => {
    console.warn(`${MODULE_ID} | Ошибка сохранения подтверждения закупки`, error);
  });
}

Hooks.on("updateSetting", (setting, changes) => {
  if (Object.hasOwn(changes ?? {}, "value")) rememberPurchaseOutcome(setting);
  if (affectsCalendarSetting(setting, changes)) checkPurchaseCalendar();
});
Hooks.on("createSetting", setting => {
  rememberPurchaseOutcome(setting);
  if (affectsCalendarSetting(setting)) checkPurchaseCalendar();
});
for (const hook of ["createActor", "deleteActor"]) {
  Hooks.on(hook, actor => {
    if (affectsCalendarActor(actor)) checkPurchaseCalendar();
  });
}

export {
  RebreyaEncounterCalculatorApplication,
  RebreyaNpcGeneratorApplication,
  RebreyaTavernGeneratorApplication,
  RebreyaQuickEncounterApplication,
  calculateEncounterDifficulty,
  canUseNpcGenerator,
  canUseQuickEncounter,
  exportNpcToJournal,
  openEncounterCalculator,
  openEncounterSimulator,
  openQuickEncounter,
  openNpcGenerator,
  openTavernGenerator,
  rollDroppedTable,
  rollTableByUuid,
  exportTavernToJournal
};
