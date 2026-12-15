import {attach,usePool} from "./core.mjs"
import {magicSave} from "./instant-death.mjs"
import {finalPower} from "./staff-power.mjs"

export function staffStrike(ctx,details,weapon) {
    if (!usePool(ctx.actor,weapon.pool)) return false
    if (weapon.key==="staff-of-power") finalPower(ctx,details.action.sourceId,weapon.pool)
    else details.withering=weapon.dc
    return true
}

export function wither(ctx,target,dc) {
    if (!target.dead && target.currentHP>0 && !magicSave(ctx,target,"con",dc))
        attach(ctx,target,{key:"staff-of-withering",remaining:600})
}
