import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import test from "node:test";
import { packDirectory } from "./heroes/srd-fixture.mjs";
import { withMediumPacks } from "../tools/combat-medium.mjs";
import { buildHero } from "../scripts/heroes/hero-factory.mjs";
import { FoundryActorAdapter as Adapter } from "../scripts/foundry-actor-adapter.mjs";
import { EncounterSimulator } from "../scripts/combat-simulator.mjs";

const check = existsSync(packDirectory) ? test : test.skip;
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Keep the full roster and the second JS engine out of the same process.
check("две копии одной сборки на карте независимо расходуют ресурсы, повторяются и переживают сбой воркера", async () => {
  const { Worker } = await import("node:worker_threads");
  const { captureScene } = await import("../scripts/scene/scene.mjs");
  const { SeriesController } = await import("../scripts/combat/series.mjs");
  const hero = await withMediumPacks(async catalog => {
    const actor = await buildHero(catalog, { classId: "sorcerer", level: 5 });
    return Adapter.fromActor(actor, { team: "party", source: { position: { x: 2, y: 1 } } });
  });
  assert.equal(hero.level, 5);
  assert.equal(hero.srd.classes.sorcerer, 5);
  const scene = captureScene({
    id: "twins", width: 1200, height: 600, grid: { type: 1, distance: 5, size: 100, units: "ft" },
    environment: { globalLight: { enabled: true, bright: true } },
    walls: Array.from({ length: 6 }, (_, i) => ({
      id: "partition" + i, c: [500, i * 100, 500, i * 100 + 100], door: i === 2 || i === 4 ? 1 : 0,
      ds: 0, move: 1, sight: 1, sound: 1, light: 1
    }))
  });
  const combatants = [0, 1, 2, 3].map(i => ({
    ...hero, id: "copy-" + i, baseId: "copy-" + i, team: i < 2 ? "party" : "enemy",
    start: true, position: { x: i < 2 ? 3 : 7, y: i % 2 ? 2 : 4 }
  }));
  const simulator = new EncounterSimulator({ scene, combatants,
    options: { seed: "twins", maxRounds: 8, showDebugRun: true, useDeathSaves: true } });
  const source = digest([scene, hero, simulator.combatants]);
  const expected = Array.from({ length: 4 }, (_, i) => simulator.runOnce(i));
  assert.ok(expected.some(r => r.events.some(e => e.type === "door")));
  assert.ok(expected.some(r => r.party.every(t => t.resourcesUsed > 0)));
  for (const r of expected) assert.equal(new Set([...r.party, ...r.enemies].map(t => t.id)).size, 4);
  for (const fail of [false, true]) {
    let received = 0;
    function workerFactory(url) {
      const w = new Worker(new URL("./fixtures/combat-node-worker.mjs", import.meta.url), { workerData: url.href });
      w.on("message", data => {
        if (!w.onmessage) return;
        w.onmessage({ data });
        if (data.type === "result" && ++received === 1 && fail) w.onerror?.({ message: "worker offline" });
      });
      w.on("error", e => w.onerror?.(e));
      return w;
    }
    const ctl = new SeriesController({ simulator, iterations: 4, workerCount: 1, workerFactory, chunkSize: 2 });
    const outcome = await ctl.start();
    assert.equal(outcome.fallback, fail);
    assert.equal(received, fail ? 1 : 4);
    assert.deepEqual(outcome.summary, simulator.aggregateResults(expected, 4));
    for (const [i, original] of expected.entries()) assert.deepEqual(ctl.replay(i), original);
    assert.equal(digest([scene, hero, simulator.combatants]), source);
  }
});
