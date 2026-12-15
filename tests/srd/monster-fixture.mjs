import {readPacks} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"

// Only assign document identities. All derived statistics must come from
// the adapter itself. The extracted data remains unchanged.
let library
export async function rawMonster(name) {
    if (!library) {
        const {monsters}=await readPacks(["monsters"])
        library=new Map(monsters.map(doc=>[doc.name,doc]))
    }
    const original=library.get(name)
    if (!original) throw Error("Нет монстра SRD 2014 "+name)
    const doc=structuredClone(original)
    doc.id=doc._id
    for(const item of doc.items) item.id=item._id
    return doc
}

export async function monster(name,patch={},options={}) {
    const doc=await rawMonster(name)
    const result=FoundryActorAdapter.fromActor(doc,{team:"enemy",...options})
    return Object.assign(result,patch)
}
