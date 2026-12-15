// Only Main imports use these aliases. Gen records its own activity ids on each
// rule. Counter identity is independent of translated and user-edited names.
const channels=new Map([
    [779,{ "19c89a1241066b4e":"chromatic-infusion","09ef6b6c13202f4e":"chromatic-reaction" }],
    [1889,{ "44e89859fd494531":"infection-control","7a751b7b9e5af04e":"vine-precision" }],
    [1377,{ eaf708492e17beb6:"word","821827b976f75a5c":"cry","830657430e908555":"cry" }],
    ["нефилимы",{ "1wotgvc1dvr89n00":"healing-hands",ezaluh1q262xj000:"true-sight" }]
])
const positive=n=>Number.isFinite(+n)?Math.max(0,Math.trunc(+n)):0
function spent(uses,maximum){
    if(!uses)return 0
    const count=positive(uses.spent),value=uses.value
    if(value==null || value==="" || !Number.isFinite(+value) || !uses.max)return count
    // A numeric max on an older pack can differ from the current BETA limit.
    // Recover the historical expenditure, then apply it to the new maximum.
    return Math.max(count,(positive(uses.max)||maximum)-positive(value))
}

function usedBy(row,rule,maximum){
    const item=row.item.system
    const channel=channels.get(row.root.ix??row.root.mainId)
    let direct=rule.activity || row.root.mainId==="нефилимы"?0:spent(item?.uses,maximum)
    const activities=item?.activities
    if(!activities)return direct
    let total=0
    const key=rule.key==="field-command"?rule.mode:rule.key
    const all=typeof activities.entries==="function"?activities.entries():Object.entries(activities)
    for(const [id,activity] of all){
        const alias=activity?._id??id
        if(rule.activity===alias){
            direct=Math.max(direct,spent(activity.uses,maximum))
            continue
        }
        if(channel && channel[alias]!==key)continue
        const flag=activity?.flags?.["rebreya-main"]?.automation
        if(flag!==true && flag!=="race-feature-activity")continue
        if(!activity.consumption?.targets?.some?.(t=>t.type==="activityUses" && !t.target))continue
        total+=spent(activity.uses,maximum)
    }
    // Main may mirror an activity charge on its Item. Do not charge it twice.
    return Math.max(direct,total)
}

// Some counters live on a different embedded item. Resolve these once per
// sheet, independently of the order of child grants and class upgrades.
export function mainResources(rows){
    const links=new Map()
    const add=(key,row)=>{
        if(!links.has(key))links.set(key,[])
        links.get(key).push(row)
    }
    for(const row of rows){
        const part=row.parts[0]
        if(part.mainId==="кирисан::кирисан-ability-1")add("revelation",row)
        for(const e of part.effects??[])if(!e.uses && (e.key==="ki" || e.key==="metamagic"))add(e.key,row)
    }
    return (row,rule,maximum)=>{
        let used=usedBy(row,rule,maximum)
        for(const other of links.get(rule.pool??rule.key)??[]){
            if(other!==row)used+=usedBy(other,rule,maximum)
        }
        return Math.max(0,maximum-used)
    }
}

// A single pool can be spent from several Items. New Gen sheets point
// every Activity at one embedded Item. On earlier sheets each Item held its
// own historical spending. Main may also store the uses on a parent Item.
export function sharedCounters(rows){
    const groups=new Map(),balances=new Map()
    function add(key,row){
        if(!groups.has(key))groups.set(key,new Set())
        groups.get(key).add(row)
    }
    for(const row of rows)for(const part of row.parts){
        if(part.mainId==="пепельные::пепельные-ability-2")add("ash",row)
        for(const e of part.effects??[])if(e.uses && e.pool && !e.activity)add(e.pool,row)
    }
    return (rule,maximum)=>{
        const key=rule.pool
        if(balances.has(key))return balances.get(key)
        const required=new Set(),present=new Set()
        let used=0
        for(const row of groups.get(key)){
            const {item}=row
            const linked=item.flags?.["rebreya-gen"]?.origin?.poolOwner
            const id=item.id??item._id
            if(linked){
                required.add(linked)
                if(linked!==id)continue
                present.add(id)
            }
            used+=usedBy(row,rule,maximum)
        }
        // Deleting the shared counter cannot restore a full pool.
        const left=required.size===present.size?Math.max(0,maximum-used):0
        balances.set(key,left)
        return left
    }
}
