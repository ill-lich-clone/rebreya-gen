import {monsterOrigin} from "./monster-origin.mjs"

const weapons=new Map([
    ["CPYK1Z2mSHqxQQWl",["mGDgJDLCAX64OxIj","warpick",8]],
    ["BtZSR7u0sdDGP5LT",["PH4naaT2i7b9nrhq","javelin",6]]
])

// These are the only two SRD base rolls using a world flag for die count.
// A prepared dnd5e label can already contain the modifier and a prior count.
export function duergarWeapon(actor,item,activity,part,str) {
    if (!part || item?.type!=="weapon") return
    const row=weapons.get(item.id ?? item._id)
    if (!row || monsterOrigin(actor)!=="iGBdQA3IuKsurcUy" || actor.system.source?.rules!=="2014") return
    const [id,baseItem,die]=row, s=item.system, base=s.damage?.base
    const token="(max(@flags.world.duergar-enlarge-dice, 1))d"+die
    if (s.source?.rules!=="2014" || (activity.id ?? activity._id)!==id || s.type?.baseItem!==baseItem ||
        activity.attack?.ability && activity.attack.ability!=="str" || activity.attack?.type?.classification==="spell" ||
        activity.damage?.includeBase===false || !base?.custom?.enabled || base.custom.formula!==token) return
    const text=part.formula.replace(token,"1d"+die)
    const match=/^(?:[12]|\(max\([012],\s*1\)\))d([68])(?=\s*(?:$|[+-]))/.exec(text)
    if (!match || +match[1]!==die) return
    const suffix=text.slice(match[0].length)
    const first=/^\s*([+-])\s*(\d+)(?=\s*(?:$|[+-]))/.exec(suffix)
    const mod=Number(str)||0
    const add=!mod || first && Number(first[1]+first[2])===mod ? "" : mod>0 ? " + "+mod : " - "+Math.abs(mod)
    part.formula="1d"+die+add+suffix
    return die
}
