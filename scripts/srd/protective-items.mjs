import {fieldException} from "../combat/magic.mjs"
import {inAntimagic} from "../scene/space-guards.mjs"
import { magicalCondition } from "./movement-effects.mjs"
import { feetPerUnit } from "../scene/units.mjs"

// IDs of the 2014 SRD items for which an equipped effect is not enough.
// Only look up a known source during import. Runtime checks read the flags.
const properties=new Map([
    ["ZdcEtbtU3VkuxIFE","brooch"],["oYZNXHth1UYxPwVi","poison"],["DWwBkOFuYf5VN3M2","stabilize"],
    ["LpD064ilKEeFzVI8","cloak"],["oxzUb5j1TMsccGW4","mantle"],["kpDbCYgUivh7NApp","shield"],
    ["XGAWqtmhK6SYBL6A","vision"],["aA7MbjnpHYoYvmuW","swim"],["wwNpAz2KMukovewN","air"],
    ["JyYwliYiWEw2g0yJ","fall"],["otYAEwhsANKHZAmk","snaring"],["9v0TPDXNa9S7aNB4","health"]
])
const gases=new Set(["cloudkill","stinking-cloud","breath-weapon-green","fetid-cloud"])
const darkvision=s=>Number((s?.ranges ?? s)?.darkvision || 0)*(s?.units ? feetPerUnit(s.units) : 1)

function enhanceVision(actor,document) {
    const raw=document._source?.system ?? document.system?._source
    const sight=raw?.attributes?.senses
    const source=(sight?.ranges ?? sight)?.darkvision
    const inherited=document.system?.details?.race
    const race=document.race ?? document.items?.get?.(inherited) ??
        (Array.isArray(document.items) && document.items.find(i=>i.type==="race"))
    const base=source!=null ? darkvision(sight) : darkvision(race?.system?.senses)
    // A transferred effect can already be part of the prepared total.
    if (raw && actor.senses.darkvision===base+60 && (source!=null || race)) return
    actor.senses.darkvision+=60
}

function snaringReaction(item,rows) {
    const s=item.system
    if (!s.attuned || s.type?.value!=="clothing") return false
    return rows(s.activities).some(a=>(a.id ?? a._id)==="dnd5eactivity000" && !a.disabled &&
        a.type==="utility" && a.activation?.type==="reaction" && Number(a.activation.value)===1 &&
        !rows(a.consumption?.targets).length && !a.uses?.max)
}

export function importWard(actor,document,id,addTrait,item,rows) {
    const key=properties.get(id)
    if (!key || actor.srd.wards?.[key] || key==="snaring" && !snaringReaction(item,rows)) return
    if (key==="health" && item.system.type?.value!=="trinket") return
    const wards=actor.srd.wards ??= {}
    wards[key]=true
    if (fieldException(item)) (actor.srd.retainedWards??={})[key]=true
    switch (key) {
        case "brooch": addTrait(actor,document,"resistances","dr","force"); break
        case "poison":
            addTrait(actor,document,"immunities","di","poison")
            addTrait(actor,document,"conditionImmunities","ci","poisoned")
            break
        case "vision": enhanceVision(actor,document); break
        case "swim":
            actor.srd.swim=actor.movement.swim=Math.max(actor.movement.swim || 0,40)
            break
        case "air": actor.srd.aquatic=true; break
    }
}

export function wardsFor(target) {
    const wards=target?.srd?.wards
    return wards && inAntimagic(target) ? target.srd.retainedWards : wards
}

export function wardSave(target,action) {
    const wards=wardsFor(target)
    return !!(wards && (wards.dragonScale && action?.srd?.dragonAction ||
        wards.shield && target.srd.carriesShield && magicalCondition(action) ||
        wards.mantle && (action?.tags?.includes("spell") || action?.srd?.spellEffect) ||
        wards.air && (gases.has(action?.srd?.key) || action?.tags?.includes("inhaled"))))
}
