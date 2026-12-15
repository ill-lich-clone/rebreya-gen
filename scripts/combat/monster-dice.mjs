// Projection only. The source card stays unchanged for a replay and the
// next hit can cross an HP threshold or outlast a change of size.
function primaryDice(actor,srd) {
    if (srd?.bloodiedDice) return actor.currentHP*2<=actor.maxHP && srd.bloodiedDice
    if (srd?.duergarDie && actor.srdEffects?.some(e=>e.duergar && !e.removed)) return "2d"+srd.duergarDie
}

function project(part,dice) {
    const roll=formula=>formula?.replace(/^\d+d\d+/,dice)
    const [first,...rest]=part.damageParts
    return {...part,damageFormula:roll(part.damageFormula),
        damageParts:[{...first,formula:roll(first.formula)},...rest]}
}

export function monsterStrike(actor,action,part) {
    const dice=primaryDice(actor,action?.srd)
    return dice ? project(part,dice) : part
}

export function monsterAttack(actor,action) {
    const dice=primaryDice(actor,action?.srd)
    if (!dice) return action
    const projected=project(action,dice)
    projected.attacks=action.attacks.map(part=>project(part,dice))
    return projected
}
