// One pool of temporary HP at a time. Only its current source may
// remove the remainder on expiry, including after partial absorption.
export function offerTemporaryHP(target,amount,source) {
    if (!(amount>target.tempHP) || target.srd?.monster?.swarm) return false
    target.tempHP=amount
    target.temporaryHPSource=source?.id ?? null
    return true
}
