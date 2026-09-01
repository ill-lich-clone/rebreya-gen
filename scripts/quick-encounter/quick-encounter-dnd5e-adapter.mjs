import { FoundryActorAdapter } from "../foundry-actor-adapter.mjs";
import { classifyEnemyAction, pricePlayerResource } from "./quick-encounter-rules.mjs";

const MAGIC_ITEM_TYPES = new Set(["weapon", "equipment", "consumable", "tool"]);
const AREA_TYPES = new Set(["circle", "cone", "cube", "cylinder", "line", "radius", "sphere", "square", "wall"]);

function values(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (Array.isArray(collection.contents)) return collection.contents;
  if (typeof collection.values === "function") return Array.from(collection.values());
  if (typeof collection[Symbol.iterator] === "function") return Array.from(collection);
  return Object.values(collection);
}

function actorFromDocument(document) {
  if (!document) return null;
  if (document.documentName === "Actor" || document.constructor?.documentName === "Actor"
    || String(document.uuid ?? "").startsWith("Actor.")) return document;
  return document.actor ?? document.object?.actor ?? null;
}

function actorSnapshot(actor) {
  const directLevel = Number(actor?.system?.details?.level ?? 0);
  const classLevel = values(actor?.items)
    .filter(item => item?.type === "class")
    .reduce((total, item) => total + (Number(item?.system?.levels ?? item?.system?.level) || 0), 0);
  return {
    actorUuid: actor?.uuid ?? "",
    actorId: actor?.id ?? "",
    name: actor?.name ?? "Персонаж",
    img: actor?.img ?? "icons/svg/mystery-man.svg",
    level: directLevel > 0 ? directLevel : Math.max(1, classLevel || 1),
    maxHP: Number(actor?.system?.attributes?.hp?.max) || null,
    available: true
  };
}

function recoveryPeriods(uses) {
  return values(uses?.recovery)
    .map(entry => String(entry?.period ?? "").toLowerCase())
    .filter(period => ["sr", "lr", "dawn"].includes(period));
}

function positiveMax(uses) {
  const max = Number(uses?.max);
  return Number.isFinite(max) && max > 0 ? max : 0;
}

function getActivity(item, activityId) {
  if (!activityId) return null;
  return item?.system?.activities?.get?.(activityId)
    ?? values(item?.system?.activities).find(activity => activity?.id === activityId)
    ?? null;
}

function selectActivity(item, action = {}) {
  const byId = getActivity(item, action.activityId);
  if (byId) return byId;
  const activities = values(item?.system?.activities);
  const actionId = String(action?.id ?? "");
  const normalizedActionName = String(action?.name ?? "").trim().toLocaleLowerCase();
  const matching = activities.filter(activity => {
    const activityName = String(activity?.name ?? "").trim().toLocaleLowerCase();
    const qualifiedName = `${String(item?.name ?? "").trim()}: ${String(activity?.name ?? "").trim()}`.toLocaleLowerCase();
    return activity?.uuid === actionId || activityName === normalizedActionName || qualifiedName === normalizedActionName;
  });
  return matching.length === 1 ? matching[0] : activities.length === 1 ? activities[0] : null;
}

function actionActivityReference(actor, action) {
  const actionId = String(action?.id ?? "");
  if (actionId.includes(".Activity.")) {
    return { activityUuid: actionId, activityId: actionId.split(".Activity.")[1] ?? "" };
  }

  const item = values(actor?.items).find(candidate => candidate?.uuid === action?.sourceUuid
    || candidate?.id === action?.sourceId || candidate?._id === action?.sourceId);
  const activity = selectActivity(item, action);
  return { activityUuid: activity?.uuid ?? "", activityId: activity?.id ?? activity?._id ?? "" };
}

function readConsumedEntries(message, itemId) {
  const source = message?.flags?.dnd5e?.use?.consumed?.item?.[itemId];
  if (Array.isArray(source)) return source;
  if (source && typeof source === "object") return values(source);
  return [];
}

function resourceDescriptor(item, activity, actor, message) {
  if (item?.type === "spell") {
    return { resource: { kind: "spell", spellLevel: Number(item.system?.level) || 0 }, chargeCountNeedsReview: false };
  }

  const itemUses = item?.system?.uses;
  const activityUses = activity?.uses ?? activity?.system?.uses;
  const selectedUses = positiveMax(activityUses) ? activityUses : itemUses;
  const periods = recoveryPeriods(selectedUses);
  const usesMax = positiveMax(selectedUses);
  const hasConsumption = values(activity?.consumption?.targets ?? item?.system?.consume).length > 0
    || Boolean(item?.system?.consume?.target);
  const isMagicItem = MAGIC_ITEM_TYPES.has(item?.type) && (usesMax > 0 || hasConsumption || periods.length > 0);

  if (isMagicItem) {
    const entries = readConsumedEntries(message, item.id);
    const activityId = activity?.id ?? "";
    const matching = entries.filter(entry => {
      const keyPath = String(entry?.keyPath ?? "");
      return keyPath === "system.uses.spent"
        || (activityId && keyPath === `system.activities.${activityId}.uses.spent`);
    });
    const spentCharges = matching.reduce((total, entry) => total + Math.max(0, Number(entry?.delta) || 0), 0);
    const chargeCountNeedsReview = matching.length === 0 || spentCharges <= 0;
    return {
      resource: {
        kind: "magic-item",
        usesMax,
        recoveryPeriods: periods,
        spentCharges: chargeCountNeedsReview ? 1 : spentCharges,
        dawnOnce: periods.includes("dawn")
      },
      chargeCountNeedsReview
    };
  }

  if (item?.type === "feat" || usesMax > 0) {
    return {
      resource: {
        kind: "feature",
        usesMax,
        proficiencyBonus: Number(actor?.system?.attributes?.prof) || 0,
        recoveryPeriods: periods
      },
      chargeCountNeedsReview: false
    };
  }

  return { resource: { kind: "unknown" }, chargeCountNeedsReview: false };
}

function htmlEscape(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isCompendiumEmbeddedActivityUuid(uuid) {
  return String(uuid ?? "").startsWith("Compendium.") && String(uuid).includes(".Activity.");
}

async function publishDescriptiveAction(action, chatMessage, fallbackDescription = "") {
  const description = action?.description || action?.reason || fallbackDescription;
  const message = await chatMessage?.create?.({
    content: `<p><strong>${htmlEscape(action?.name)}</strong></p><p>${htmlEscape(description)}</p>`
  });
  return message ? { status: "committed", resultMessageUuid: message.uuid ?? "" } : { status: "cancelled" };
}

export function supportsQuickEncounterSystem(system = globalThis.game?.system) {
  if (system?.id !== "dnd5e") return { status: "unsupported-system", systemId: system?.id ?? "" };
  const [major, minor] = String(system.version ?? "0.0.0").split(".").map(Number);
  return major === 5 && minor === 2
    ? { status: "supported", systemId: "dnd5e", systemVersion: system.version }
    : { status: "unsupported-version", systemId: "dnd5e", systemVersion: system.version };
}

export async function resolveDroppedActor(dropData = {}, dependencies = {}) {
  const fromUuid = dependencies.fromUuid ?? globalThis.fromUuid ?? globalThis.foundry?.utils?.fromUuid;
  const actors = dependencies.actors ?? globalThis.game?.actors;
  const packs = dependencies.packs ?? globalThis.game?.packs;
  const tokens = dependencies.tokens ?? globalThis.canvas?.tokens;

  if (dropData.uuid && fromUuid) {
    const actor = actorFromDocument(await fromUuid(dropData.uuid));
    if (actor) return actor;
  }
  if (dropData.pack && dropData.id) {
    const actor = actorFromDocument(await packs?.get?.(dropData.pack)?.getDocument?.(dropData.id));
    if (actor) return actor;
  }
  const actorId = dropData.actorId ?? dropData.groupActorId ?? dropData.id;
  if (actorId && ["Actor", "group", "character", "npc"].includes(dropData.type)) {
    const actor = actors?.get?.(actorId) ?? null;
    if (actor) return actor;
  }
  if (dropData.type === "Token" && dropData.id) {
    return actorFromDocument(tokens?.get?.(dropData.id)?.document ?? tokens?.get?.(dropData.id));
  }
  return null;
}

export async function snapshotPartyGroup(groupActor, dependencies = {}) {
  const fromUuid = dependencies.fromUuid ?? globalThis.fromUuid ?? globalThis.foundry?.utils?.fromUuid;
  const actors = dependencies.actors ?? globalThis.game?.actors;
  const direct = [];
  for (const member of values(groupActor?.system?.members)) {
    let actor = member?.actor ?? actors?.get?.(member?.actorId) ?? actors?.get?.(member?.id) ?? null;
    if (!actor && member?.uuid && fromUuid) actor = actorFromDocument(await fromUuid(member.uuid));
    if (actor) direct.push(actor);
  }
  let members = direct;
  if (!members.length) {
    const rebreyaMain = dependencies.rebreyaMain ?? globalThis.game?.rebreyaMain;
    try {
      const context = await Promise.resolve(rebreyaMain?.getGroupContext?.({ groupActorId: groupActor?.id }));
      members = Array.isArray(context?.members) ? context.members : [];
    }
    catch (_error) {
      members = [];
    }
  }
  return members.map(actorSnapshot);
}

export function extractUuidLinks(content) {
  return Array.from(String(content ?? "").matchAll(/@UUID\[([^\]]+)\](?:\{[^}]*\})?/g), match => match[1]);
}

export async function submissionFromChatMessage(message, session, dependencies = {}) {
  const fromUuid = dependencies.fromUuid ?? globalThis.fromUuid ?? globalThis.foundry?.utils?.fromUuid;
  const actors = dependencies.actors ?? globalThis.game?.actors;
  const itemUuid = message?.flags?.dnd5e?.item?.uuid
    ?? message?.getFlag?.("dnd5e", "item.uuid")
    ?? extractUuidLinks(message?.content).find(uuid => uuid.includes(".Item."));
  if (!itemUuid || !fromUuid) return null;
  const item = await fromUuid(itemUuid);
  if (!item) return null;
  const submissionId = `${message.uuid}:${item.uuid}`;
  if (session?.submissions?.[submissionId]) return null;

  const party = session?.party ?? [];
  const speakerId = message?.speaker?.actor ?? "";
  let actor = speakerId ? actors?.get?.(speakerId) ?? null : null;
  if (!actor && item?.parent && (item.parent.id === speakerId || item.parent.uuid === speakerId)) actor = item.parent;
  if (actor && !party.some(member => member.actorUuid === actor.uuid || member.actorId === actor.id)) return null;

  if (!actor) {
    const resolvedMembers = [];
    for (const member of party) {
      const candidate = member.document ?? (member.actorUuid && fromUuid ? actorFromDocument(await fromUuid(member.actorUuid)) : null);
      if (candidate) resolvedMembers.push(candidate);
    }
    const owned = resolvedMembers.filter(candidate => candidate.testUserPermission?.(message.user, "OWNER") === true);
    if (owned.length === 1) actor = owned[0];
  }

  const activityUuid = message?.flags?.dnd5e?.activity?.uuid
    ?? message?.getFlag?.("dnd5e", "activity.uuid")
    ?? "";
  const activityId = message?.flags?.dnd5e?.activity?.id
    ?? message?.getFlag?.("dnd5e", "activity.id")
    ?? String(activityUuid).split(".Activity.")[1]
    ?? "";
  let activity = activityUuid && fromUuid ? await fromUuid(activityUuid) : null;
  activity ??= getActivity(item, activityId);
  const descriptor = resourceDescriptor(item, activity, actor ?? item.parent, message);
  const pricing = pricePlayerResource(descriptor.resource);

  return {
    id: submissionId,
    messageUuid: message.uuid,
    itemUuid: item.uuid,
    activityUuid,
    actorUuid: actor?.uuid ?? "",
    actorName: actor?.name ?? "Не определён персонаж",
    userId: message?.user?.id ?? message?.user ?? "",
    name: item.name ?? "Способность",
    img: item.img ?? "icons/svg/item-bag.svg",
    resource: descriptor.resource,
    chargeCountNeedsReview: descriptor.chargeCountNeedsReview,
    ...pricing
  };
}

export async function snapshotEnemyActor(actor, party = [], dependencies = {}) {
  const actorAdapter = dependencies.actorAdapter ?? FoundryActorAdapter;
  const combatant = await Promise.resolve(actorAdapter.fromActor(actor, { team: "enemy" }));
  const actions = (combatant?.actions ?? []).map(action => {
    const templateType = String(action.templateType ?? action.aoeShape ?? "").toLowerCase();
    const tags = new Set((action.tags ?? []).map(tag => String(tag).toLowerCase()));
    const activity = actionActivityReference(actor, action);
    const neutral = {
      id: action.id,
      itemUuid: action.sourceUuid ?? "",
      activityUuid: activity.activityUuid,
      activityId: activity.activityId,
      name: action.name,
      img: action.img || action.sourceImg || "icons/svg/sword.svg",
      damageFormula: action.damageFormula ?? "",
      attacks: (action.attacks ?? []).map(attack => ({
        damageFormula: attack.damageFormula ?? "",
        targetCount: Number(attack.targetCount) || 1
      })),
      targetCount: Number(action.targetCount) || 1,
      area: action.isAoE === true || AREA_TYPES.has(templateType),
      recharge: action.recharge?.required === true || Number(action.rechargeTarget ?? action.recharge) > 0 || Number(action.uses) > 0,
      multiattack: (action.attacks?.length ?? 0) > 1,
      ranged: tags.has("ranged") || Number(action.range) > Number(action.reach || 5),
      heavy: action.heavy === true || tags.has("heavy"),
      incapacitating: action.incapacitating === true
        || ["incapacitated", "paralyzed", "stunned", "unconscious"].includes(action.conditionPayload?.id),
      changesScene: action.changesScene === true,
      executable: action.executable !== false,
      description: action.description ?? ""
    };
    return { ...neutral, ...classifyEnemyAction(neutral, party) };
  });
  return {
    actorUuid: actor?.uuid ?? "",
    actorId: actor?.id ?? "",
    name: actor?.name ?? "Противник",
    img: actor?.img ?? "icons/svg/mystery-man.svg",
    available: true,
    actions
  };
}

export async function restoreQuickEncounterSession(session, dependencies = {}) {
  const restored = structuredClone(session);
  const fromUuid = dependencies.fromUuid ?? globalThis.fromUuid ?? globalThis.foundry?.utils?.fromUuid;
  if (!fromUuid) return restored;
  const resolve = async uuid => {
    try { return uuid ? await fromUuid(uuid) : null; }
    catch (_error) { return null; }
  };

  await Promise.all((restored.party ?? []).map(async member => {
    member.available = Boolean(actorFromDocument(await resolve(member.actorUuid)));
  }));
  await Promise.all((restored.enemies ?? []).map(async enemy => {
    enemy.available = enemy.actorUuid === "environment"
      || Boolean(actorFromDocument(await resolve(enemy.actorUuid)));
    await Promise.all((enemy.actions ?? []).map(async action => {
      if (action.descriptive === true || (!action.activityUuid && !action.itemUuid)) {
        action.available = true;
        return;
      }
      const sourceUuid = action.activityUuid || action.itemUuid;
      action.available = Boolean(await resolve(sourceUuid));
    }));
  }));
  await Promise.all(Object.values(restored.submissions ?? {}).map(async submission => {
    submission.available = Boolean(await resolve(submission.itemUuid));
  }));
  return restored;
}

export async function executeEnemyAction(action, dependencies = {}) {
  const fromUuid = dependencies.fromUuid ?? globalThis.fromUuid ?? globalThis.foundry?.utils?.fromUuid;
  const chatMessage = dependencies.chatMessage ?? globalThis.ChatMessage;
  try {
    const compendiumEmbeddedActivity = isCompendiumEmbeddedActivityUuid(action?.activityUuid);
    if (action?.descriptive === true || compendiumEmbeddedActivity
      || (!action?.activityUuid && !action?.itemUuid && action?.description)) {
      return publishDescriptiveAction(action, chatMessage,
        compendiumEmbeddedActivity ? "Выполните это действие вручную из compendium." : "");
    }

    let activity = action?.activityUuid && fromUuid ? await fromUuid(action.activityUuid) : null;
    if (!activity?.use && action?.itemUuid && fromUuid) {
      const item = await fromUuid(action.itemUuid);
      activity = selectActivity(item, action);
    }
    if (!activity?.use) return { status: "failed", error: new Error("Действие dnd5e недоступно.") };
    if (isCompendiumEmbeddedActivityUuid(activity.uuid)) {
      return publishDescriptiveAction(action, chatMessage, "Выполните это действие вручную из compendium.");
    }
    const result = await activity.use();
    if (result === undefined || result === null) return { status: "cancelled" };
    return {
      status: "committed",
      resultMessageUuid: result?.message?.uuid ?? result?.messageUuid ?? result?.uuid ?? ""
    };
  }
  catch (error) {
    return { status: "failed", error };
  }
}
