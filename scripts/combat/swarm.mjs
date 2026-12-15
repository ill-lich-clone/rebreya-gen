import {monsterOrigin} from "./monster-origin.mjs"
import {passiveIds} from "./monster-passives.mjs"

const swarms=new Map(passiveIds.filter(row=>row[2]==="swarm").map(row=>[row[0],row]))

// Only the ten SRD activities can supply this token. Do not evaluate an
// arbitrary expression from the world or make the opening HP permanent.
export function swarmBite(actor,item,activity,part) {
    if (actor?.system?.details?.type?.swarm!=="tiny" || !part || item?.type!=="weapon") return
    const source=swarms.get(monsterOrigin(actor))
    if (!source) return
    const [,trait,,kind,weapon,attack,formula]=source
    const s=item.system
    if (actor.system.source?.rules!=="2014" || s.source?.rules!=="2014" ||
        s.type?.value!=="natural" || (item.id??item._id)!==weapon || (activity.id??activity._id)!==attack ||
        s.range?.reach!==0 || activity.damage?.includeBase===false || !s.damage?.base?.custom?.enabled ||
        s.damage.base.custom.formula!==formula) return
    const feature=actor.items?.get?.(trait) ?? (actor.items?.contents ?? actor.items)?.find?.(i=>(i.id??i._id)===trait)
    if (!feature || feature.system?.source?.rules!=="2014") return
    const match=/^\((2|4) - \(@statuses\.bloodied( \* 2)?\)\)d([46])$/.exec(formula)
    if (!match || (match[1]==="4")!==!!match[2]) return
    const full=match[1]+"d"+match[3],half=Number(match[1])/2+"d"+match[3]
    // A prepared label can already be reduced. Preserve independent
    // bonuses and other damage types, changing only the first die pool.
    const text=part.formula
    const prefix=[formula,full,half,formula.replace("@statuses.bloodied","1"),
        formula.replace("@statuses.bloodied","0")].find(p=>text.startsWith(p) && /^\s*(?:$|[+-])/.test(text.slice(p.length)))
    if (!prefix) return
    part.formula=full+text.slice(prefix.length)
    return {bloodiedDice:half,...(kind==="swarm-of-centipedes" && {centipedes:true})}
}
