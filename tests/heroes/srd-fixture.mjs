import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { extractPack } from "@foundryvtt/foundryvtt-cli";

export const packDirectory = fileURLToPath(new URL("../../../../systems/dnd5e/packs/", import.meta.url));

const heroPacks = ["classes", "heroes", "subclasses", "classfeatures", "spells", "rules", "races", "items"];

// ClassicLevel writes recovery metadata even during extraction. Never open an installed DB.
export async function readPacks(names = heroPacks, source = packDirectory) {
  const root = resolve(tmpdir());
  const dir = await mkdtemp(join(root, "rebreya-srd-"));
  const data = {};
  try {
    for (const name of names) {
      const copy = join(dir, name);
      await cp(join(source, name), copy, {
        // A linked pack must also become an independent copy before opening.
        dereference: true,
        recursive: true,
        filter: path => !["LOCK", "LOG", "LOG.old", "lost"].includes(basename(path))
      });
      data[name] = [];
      await extractPack(copy, join(dir, "out"), {
        transformEntry(doc, { documentType }) {
          if (name === "items" && names === heroPacks && doc.type !== "weapon") return false;
          if (documentType !== "Folder") data[name].push(doc);
          return false;
        }
      });
    }
    return data;
  } finally {
    if (dirname(resolve(dir)) !== root || !/^rebreya-srd-[\da-z]{6}$/i.test(basename(dir))) {
      throw new Error(`Unexpected extraction path: ${dir}`);
    }
    await rm(dir, { recursive: true, maxRetries: 3 });
  }
}

// The builder reads only the index and the requested variant documents from dnd5e.items.
export function heroPackMap(data) {
  return new Map(Object.entries(data).map(([name, docs]) => ["dnd5e." + name, {
    getIndex: async () => new Map(docs.map(({ _id, type, system }) => [
      _id, { _id, type, system: { identifier: system?.identifier, source: system?.source } }
    ])),
    async getDocuments(query = {}) {
      const ids = query._id__in && new Set(query._id__in);
      return (ids ? docs.filter(d => ids.has(d._id)) : docs)
        .map(source => ({ id: source._id, toObject: () => structuredClone(source) }));
    }
  }]));
}
