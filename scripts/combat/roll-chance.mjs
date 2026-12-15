// Count successful faces, then pairs where both (or either) succeed.
// Natural 1 and 20 are forced outcomes only for attacks.
export function d20Chance(required,mode={},attack=false) {
    if (mode.autoFail) return 0
    const floor=attack ? 1 : 0
    const n=Math.max(floor,Math.min(20-floor,21-Math.ceil(required)))
    if (!!mode.advantage===!!mode.disadvantage) return n/20
    return n*(mode.advantage ? 40-n : n)/400
}
