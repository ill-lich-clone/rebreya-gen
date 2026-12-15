// Compile the full expression once. No dynamic code or lookups in game documents.
const cache = new Map()
const functions = new Map(Object.entries({floor:Math.floor, ceil:Math.ceil, round:Math.round, abs:Math.abs, min:Math.min, max:Math.max}))
const invalid = () => { throw new RangeError("Недопустимая формула") }

function diceTerm(count, sides, modifier, keep) {
    if (!(count >= 1 && count <= 200 && sides >= 1 && sides <= 1000 && keep >= 0 && keep <= count)) invalid()
    const n = !modifier ? count : modifier.startsWith("d") ? count - keep : keep
    const highest = modifier === "kh" || modifier === "dl" || modifier === "k"
    let mean = n * (sides + 1) / 2
    if (n && n < count) {
        // Sum of the n largest dice = sum over thresholds of min(n, # dice reaching threshold).
        if (sides * count > 20000) invalid()
        mean = n
        for (let k = 1; k < sides; k++) {
            const q = k / sides
            let p = q ** count, term = n
            for (let j = 0; j < n; j++) {
                term -= (n - j) * p
                p *= (count - j) / (j + 1) * ((1 - q) / q)
            }
            mean += term
        }
        if (!highest) mean = n * (sides + 1) - mean
    }
    return (die, critical) => {
        if (!die) return mean
        let sum = 0
        for (let copy = 0; copy < (critical ? 2 : 1); copy++) {
            if (n === count) {
                for (let j = 0; j < count; j++) sum += die(sides)
            } else {
                const rolls = Array.from({length:count}, () => die(sides)).sort((a,b) => highest ? b - a : a - b)
                for (let j = 0; j < n; j++) sum += rolls[j]
            }
        }
        return sum
    }
}

function compile(raw) {
    if (raw.length > 1024) invalid()
    const text = raw.toLowerCase().replace(/−/g,"-").replace(/\[[^\[\]]+\]/g, " ").trim()
    const tokens = text.match(/\d*d\d+(?:(?:kh?|kl|dh|dl)\d*)?|(?:\d*\.)?\d+|[a-z]+|\S/g) ?? []
    let pos = 0
    const accept = token => tokens[pos] === token && !!(++pos)
    function atom() {
        if (accept("+")) return atom()
        if (accept("-")) {
            const term = atom()
            return (d,c) => -term(d,c)
        }
        if (accept("(")) {
            const term = expression()
            if (!accept(")")) invalid()
            return term
        }
        const token = tokens[pos++]
        const dice = /^(\d*)d(\d+)(?:(kh?|kl|dh|dl)(\d*))?$/.exec(token)
        if (dice) return diceTerm(+(dice[1] || 1), +dice[2], dice[3], +(dice[4] || 1))
        if (functions.has(token) && accept("(")) {
            const fn = functions.get(token), args = [expression()]
            while (accept(",")) args.push(expression())
            if (!accept(")") || (fn.length === 1 && args.length !== 1)) invalid()
            return (d,c) => fn(...args.map(a => a(d,c)))
        }
        const value = Number(token)
        if (!Number.isFinite(value)) invalid()
        return () => value
    }
    function expression(min = 1) {
        let left = atom()
        for (;;) {
            const op = tokens[pos]
            const precedence = op === "+" || op === "-" ? 1 : ["*","/","%"].includes(op) ? 2 : 0
            if (precedence < min) return left
            pos++
            const a = left, b = expression(precedence + 1)
            left = (d,c) => {
                const x = a(d,c), y = b(d,c)
                if (op === "+") return x + y
                if (op === "-") return x - y
                if (op === "*") return x * y
                if (!y) invalid()
                return op === "/" ? x / y : x % y
            }
        }
    }
    const evaluate = expression()
    if (pos !== tokens.length) invalid()
    const mean = evaluate()
    if (!Number.isFinite(mean)) invalid()
    return {evaluate,mean}
}

function parsed(formula) {
    const key = String(formula ?? "").trim() || "0"
    if (cache.has(key)) return cache.get(key)
    let result
    try { result = compile(key) } catch { result = null }
    if (cache.size >= 4096) cache.clear()
    cache.set(key, result)
    return result
}

export const checkedFormula = formula => !!parsed(formula)
export function formulaValue(formula, {die,critical=false}={}) {
    const compiled = parsed(formula)
    if (!compiled) return NaN
    return die ? compiled.evaluate(die, critical) : compiled.mean
}

export function unsupportedFormula(action) {
    const parts = part => part?.damageParts?.map(p => p.formula) ?? []
    return [action.damageFormula, action.healingFormula, ...parts(action),
        ...action.attacks.flatMap(part => [part.damageFormula, ...parts(part)]),
        ...parts(action.effect), action.effect?.saveBonusFormula, action.effect?.attackBonusFormula
    ].find(value => value && !checkedFormula(value)) || ""
}
