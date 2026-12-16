import {effectSuppressed} from "../scene/space-guards.mjs"
import {magicFlags} from "./magic.mjs"

// Keep the remainder on its source until ordinary expiry or replacement.
// Suppression alone neither consumes these points nor restores spent ones.
export function availableTempHP(target) {
    return target?.tempHP && !effectSuppressed(target,target.tempHPOrigin) ? target.tempHP : 0
}

// One pool of temporary HP at a time. Only its current source may
// remove the remainder on expiry, including after partial absorption.
export function offerTemporaryHP(target,amount,source) {
    if (!(amount>availableTempHP(target)) || target.srd?.monster?.swarm || effectSuppressed(target,source)) return false
    target.tempHP=amount
    target.temporaryHPSource=source?.id ?? null
    if (source?.magical || target.tempHPOrigin) target.tempHPOrigin=magicFlags(source)
    return true
}
