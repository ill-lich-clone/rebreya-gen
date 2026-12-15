import { createHash } from "node:crypto"

function fingerprint(rows) {
    return {total:rows.length,hash:createHash("sha256").update(JSON.stringify(rows.sort())).digest("hex")}
}

export function indexOrigins({items,races=[],itemChecks=[]}) {
    return {
        races:fingerprint(races.map(r=>[r.uuid,r.key,r.type])),
        magic:fingerprint(items.filter(i=>i.magical).map(i=>[i.uuid,i.key])),
        casts:fingerprint(items.flatMap(i=>i.casts.map(c=>[i.uuid,c.id]))),
        properties:fingerprint(itemChecks.map(r=>[r.uuid,r.key,r.scenario]))
    }
}

// Reviewed dnd5e 6.0.6 SRD 2014 IDs. Keep separate from scenario dispatch.
// A changed selection requires reviewing the affected identities before updating the hash.
export const installedOrigins={
    races:{total:35,hash:"29fd47437cb3c46adcd6d9c2bb4c1818c40581d4bdd4aff1f918804c0df83146"},
    magic:{total:599,hash:"fc78e19f421467549272850dffbc1a9d545abbbda9305be54d0c8bb75d545490"},
    casts:{total:132,hash:"07036747d2d1493b96433703c96a6f6bf6b7d078dafb4a97fc67d7fb912e6bac"},
    properties:{total:415,hash:"1cce81544cef4f101a5840634e612f582b627913cb54d00b657343c4119340ad"}
}

for (const group of Object.values(installedOrigins)) Object.freeze(group)
Object.freeze(installedOrigins)

export function missingGroups(report,expected=installedOrigins) {
    const current=indexOrigins(report)
    return Object.entries(current).filter(([key,{hash,total}])=>{
        const baseline=report.originBaseline?.[key]
        const pinned=expected?.[key]
        return !total || pinned?.total!==total || pinned.hash!==hash || baseline?.total!==total || baseline.hash!==hash
    }).map(([key])=>key)
}
