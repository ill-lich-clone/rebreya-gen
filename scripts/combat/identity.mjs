// An Actor or a name identifies the source, not an individual entry. Only
// copies made from one quantity field intentionally share a statistics row.
export function distinctParticipants(rows, existing=[]) {
    const ids=new Set(existing.map(row=>String(row.id)))
    const groups=new Set(existing.map(row=>String(row.baseId ?? row.id)))
    const reserved=new Set([...ids,...groups])
    for(const row of rows) {
        reserved.add(String(row.id))
        reserved.add(String(row.baseId ?? row.id))
    }
    const sequence=new Map()
    function fresh(prefix) {
        let n=sequence.get(prefix) ?? 1
        while(reserved.has(prefix+"~"+(++n))) {}
        sequence.set(prefix,n)
        const key=prefix+"~"+n
        reserved.add(key)
        return key
    }
    return rows.map((row,index)=>{
        let id=String(row.id ?? "").trim() || "participant-"+(index+1)
        if(ids.has(id)) id=fresh(id)
        let baseId=String(row.baseId ?? "").trim() || id
        if(groups.has(baseId)) baseId=groups.has(id) ? fresh(baseId) : id
        ids.add(id)
        groups.add(baseId)
        if(row.id===id && row.baseId===baseId) return row
        // Keep model methods and user-supplied data without mutating the source.
        return Object.assign(Object.create(Object.getPrototypeOf(row)),row,{id,baseId})
    })
}

export const copyCount=(actor,scene)=>scene && actor.tokenId ? 1 : actor.quantity
export const copyId=(actor,index)=>actor.id+"-"+index
