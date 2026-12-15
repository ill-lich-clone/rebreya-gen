export function createRng(seed, runIndex = 0) {
    if (!seed) return Math.random
    let state = hashString(`${seed}:${runIndex}`)
    return () => {
        state += 0x6d2b79f5
        let value = state
        value = Math.imul(value ^ (value >>> 15), value | 1)
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296
    }
}

function hashString(value) {
    let hash = 1779033703 ^ value.length
    for (let index = 0; index < value.length; index += 1) {
        hash = Math.imul(hash ^ value.charCodeAt(index), 3432918353)
        hash = (hash << 13) | (hash >>> 19)
    }
    return hash >>> 0
}
