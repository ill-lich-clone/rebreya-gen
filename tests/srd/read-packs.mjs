import { cp, mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { extractPack } from "@foundryvtt/foundryvtt-cli"

// LevelDB creates a lock and rewrites its log even for a read. Only open private copies.
export async function readPacks() {
    const root = resolve(tmpdir())
    const tmp = await mkdtemp(join(root, "rebreya-srd-"))
    const docs = []
    try {
        for (const [pack, type] of [["spells", "spell"], ["classfeatures", "feat"]]) {
            const copy = join(tmp, pack)
            const output = join(tmp, pack + "-json")
            await cp(resolve("../../systems/dnd5e/packs", pack), copy, {
                recursive: true,
                filter: path => !["LOCK", "LOG", "LOG.old", "lost"].includes(basename(path))
            })
            await extractPack(copy, output, { log: false })
            for (const file of (await readdir(output, { recursive: true })).sort()) {
                if (!file.endsWith(".json")) continue
                const doc = JSON.parse(await readFile(join(output, file), "utf8"))
                if (doc.type === type) docs.push(doc)
            }
        }
    } finally {
        if (dirname(resolve(tmp)) !== root || !basename(tmp).startsWith("rebreya-srd-")) throw new Error(tmp)
        await rm(tmp, { recursive: true, force: true })
    }
    return docs
}
