import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";

import { compilePack, extractPack } from "@foundryvtt/foundryvtt-cli";

import { buildNpcPackDocuments } from "../scripts/npc/npc-table-builder.mjs";

const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npcSourcePath = path.join(moduleRoot, "NPC-gen.txt");
const tavernSourcePath = path.join(moduleRoot, "site", "js", "tavern.js");
const packDirectory = path.join(moduleRoot, "packs");
const packName = "rebreya-npc-tables";
const packPath = path.join(packDirectory, packName);
const legacyPackPath = path.join(packDirectory, `${packName}.db`);

const [npcSource, tavernSource] = await Promise.all([
  fs.readFile(npcSourcePath, "utf8"),
  fs.readFile(tavernSourcePath, "utf8")
]);

const documents = buildNpcPackDocuments({ npcSource, tavernSource });
const sourceDirectory = await fs.mkdtemp(path.join(os.tmpdir(), `${packName}-source-`));
const verificationDirectory = await fs.mkdtemp(path.join(os.tmpdir(), `${packName}-verify-`));

assertExactPackTarget(packPath);

try {
  await fs.mkdir(packDirectory, { recursive: true });
  await Promise.all(documents.map((document, index) => {
    const filename = `${String(index + 1).padStart(3, "0")}-${document._id}.json`;
    const packSourceDocument = addPackKeys(document);
    return fs.writeFile(
      path.join(sourceDirectory, filename),
      `${JSON.stringify(packSourceDocument, null, 2)}\n`,
      "utf8"
    );
  }));

  await fs.rm(packPath, { recursive: true, force: true });
  await compilePack(sourceDirectory, packPath, { log: true });

  const packStats = await fs.stat(packPath);
  if (!packStats.isDirectory()) {
    throw new Error(`Compiled pack is not a directory: ${packPath}`);
  }

  await extractPack(packPath, verificationDirectory, { log: false });
  const extractedDocuments = await readJsonDocuments(verificationDirectory);
  extractedDocuments.forEach(removePackKeys);
  const expectedDocuments = [...documents].sort(compareDocumentIds);
  extractedDocuments.sort(compareDocumentIds);

  if (!isDeepStrictEqual(extractedDocuments, expectedDocuments)) {
    throw new Error("Compiled LevelDB pack does not exactly match generated source documents");
  }

  const legacyRemoved = await removeLegacyPackAfterSuccess();

  console.log(`Compiled and verified ${documents.length} RollTable documents in ${path.relative(moduleRoot, packPath)}`);
  console.log(legacyRemoved
    ? `Removed obsolete legacy artifact ${path.relative(moduleRoot, legacyPackPath)}`
    : `Obsolete legacy artifact already absent at ${path.relative(moduleRoot, legacyPackPath)}`);
} finally {
  await Promise.all([
    fs.rm(sourceDirectory, { recursive: true, force: true }),
    fs.rm(verificationDirectory, { recursive: true, force: true })
  ]);
}

function assertExactPackTarget(targetPath) {
  const resolvedPacks = path.resolve(packDirectory);
  const resolvedTarget = path.resolve(targetPath);
  const expectedTarget = path.join(resolvedPacks, packName);

  if (resolvedTarget !== expectedTarget || path.dirname(resolvedTarget) !== resolvedPacks) {
    throw new Error(`Refusing to replace unexpected pack target: ${resolvedTarget}`);
  }
}

async function removeLegacyPackAfterSuccess() {
  const resolvedLegacy = path.resolve(legacyPackPath);
  const expectedLegacy = path.join(path.resolve(packDirectory), `${packName}.db`);
  if (resolvedLegacy !== expectedLegacy) {
    throw new Error(`Refusing to remove unexpected legacy target: ${resolvedLegacy}`);
  }

  try {
    const legacyStats = await fs.stat(resolvedLegacy);
    if (!legacyStats.isFile()) {
      throw new Error(`Legacy target is not a file: ${resolvedLegacy}`);
    }
    await fs.unlink(resolvedLegacy);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function readJsonDocuments(directory) {
  const files = await collectJsonFiles(directory);
  return Promise.all(files.sort().map(async file => JSON.parse(await fs.readFile(file, "utf8"))));
}

async function collectJsonFiles(directory) {
  const files = [];
  const entries = await fs.readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectJsonFiles(entryPath));
    else if (entry.isFile() && entry.name.endsWith(".json")) files.push(entryPath);
  }

  return files;
}

function compareDocumentIds(left, right) {
  return String(left?._id ?? "").localeCompare(String(right?._id ?? ""));
}

function addPackKeys(document) {
  const packSourceDocument = structuredClone(document);
  packSourceDocument._key = `!tables!${packSourceDocument._id}`;
  for (const result of packSourceDocument.results) {
    result._key = `!tables.results!${packSourceDocument._id}.${result._id}`;
  }
  return packSourceDocument;
}

function removePackKeys(document) {
  delete document._key;
  for (const result of document.results ?? []) delete result._key;
  return document;
}
