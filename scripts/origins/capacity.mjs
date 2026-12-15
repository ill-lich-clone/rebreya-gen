// The same resource maximum drives the saved Item and an unprepared snapshot.
export const recklessLimit=level=>level>=14?5:level>=6?3:2
export function countGrants(effects){
    const counts=new Map()
    for(const e of effects){
        counts.set(e.key,(counts.get(e.key)??0)+1)
        if(e.key==="oath" && e.name==="breaker")counts.set("oathbreaker",1)
        if(e.key==="oath" && e.name==="law")counts.set("law",1)
        if(e.key==="blood-limit" && e.max===8)counts.set("demonFrenzy",2)
        if(e.key==="hunter-mark-plus")counts.set("hunterMax",Math.max(counts.get("hunterMax")??0,e.max))
        if(e.key==="metamagic")counts.set("metaMax",Math.max(counts.get("metaMax")??0,e.points))
        if(e.key==="paid-turrets")counts.set("paidStock",e.count)
        if(e.key==="ki")counts.set("kiMax",Math.max(counts.get("kiMax")??0,e.points))
    }
    return counts
}
export function trainedCapacity(rule,level,counts){
    switch(rule.key){
        case "root-magic": return level>=11?2:1
        case "turrets": return counts?.has("scout-drone") ? 1+Math.floor((level-1)/4) :
            counts?.has("turret-master") || counts?.has("drone") ? undefined :
            Math.min(2+Math.floor((level-1)/4),counts?.get("paidStock")??0)
        case "demon-form": return counts?.get("demonFrenzy")??1
        case "oath-channel":return counts?.has("law")?1:undefined
        case "lay-on-hands": return counts?.has("oathbreaker") && counts.has("oath-feature")?12:undefined
        case "reckless-attack": return recklessLimit(level)
        case "bardic-inspiration": return 1+Math.min(2,counts?.get("inspiration-plus")??0)
        case "hunter-mark": return counts?.get("hunterMax")??1
        case "metamagic":return counts?.get("metaMax")??rule.points
        case "ki": return counts?.get("kiMax")??rule.points
        case "reb-second-wind": return counts?.has("steel-heart")?6:4
    }
}
