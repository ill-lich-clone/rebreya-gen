// Observe only a private simulator instance during acceptance checks. Do not
// add ledgers, hooks or extra cloning to the production simulation loop.
const total=rows=>Object.values(rows).reduce((n,v)=>n+v,0)
const kind=a=>a.tags?.includes("magicItem")?"item":a.tags?.includes("spell")?"spell":
    a.srd?.key || a.tags?.includes("feature")?"feature":"basic"

// Derive the expected debit from the declaration and the pre-payment balances.
// The simulator's return value is evidence to check, never the price oracle.
function expectedSlot(actor,action) {
    if (!action.consumesSpellSlot) return 0
    const minimum=Math.max(1,action.spellLevel || 1)
    const pactOnly=!!action.srd?.pactOnly
    const upcast=action.type==="srd" || action.srd?.key && action.tags?.includes("spell") ||
        action.effect?.upcastTargets===true
    for (let level=minimum;level<=(pactOnly?5:9);level++) {
        const slot=actor.spellSlots?.[level]
        if (slot?.value>0 && (slot.pact?.value>0 || !pactOnly && (level===minimum || upcast))) return level
    }
    return 0
}

function compareBalances(expected,actual,label,issues) {
    for (const key of new Set([...Object.keys(expected),...Object.keys(actual??{})])) {
        if (expected[key]!==actual?.[key] || !(expected[key]>=0)) issues.push(label+" · "+key)
    }
}

export function observePayment(actor,action,invoke,issues) {
    const before=actor.resourcesUsed
    const slot=expectedSlot(actor,action)
    const slots=structuredClone(actor.spellSlots??{})
    const pools={...actor.pools}, ledger={...actor.resourceUses}
    const record=(label,n=1)=>{ledger[label]=(ledger[label]??0)+n}
    const uses=action.usesRemaining
    const useOne=!action.costs?.length && action.uses>0 && !action.recharge
    const recharge=action.recharge>0
    if (slot) {
        slots[slot].value--
        if (slots[slot].pact?.value>0) slots[slot].pact.value--
        record("Ячейка "+slot+" ур.")
    }
    let price=Number(!!slot)
    if (!slot && !action.costs?.length && action.consumesResource) {
        record(action.resourceLabel || action.sourceName || action.name || "Ресурс")
        price++
    }
    for (const [i,c] of (action.costs??[]).entries()) {
        const cost=action.srd?.metamagic==="twinned-spell" && i===action.costs.length-1 && slot>action.spellLevel ? slot : c.cost
        if (!cost) continue
        pools[c.key]=(pools[c.key]??c.remaining)-cost
        record(c.label,cost)
        price+=cost
    }
    const spent=invoke()
    if (spent!==slot || !!slot!==!!action.consumesSpellSlot) issues.push("Ячейка · "+action.name)
    for (const k of new Set([...Object.keys(slots),...Object.keys(actor.spellSlots??{})])) {
        const a=slots[k],b=actor.spellSlots?.[k]
        if (!a || !b || a.value!==b.value || a.max!==b.max || a.value<0 ||
            a.pact?.value!==b.pact?.value || a.pact?.max!==b.pact?.max ||
            (b.pact?.value??0)>b.value) issues.push("Остаток ячеек · "+k)
    }
    compareBalances(pools,actor.pools,"Остаток ресурса",issues)
    compareBalances(ledger,actor.resourceUses,"Счётчик расхода",issues)
    if (useOne && (action.usesRemaining!==uses-1 || uses<1)) issues.push("Применения · "+action.name)
    if (recharge && (action.rechargeCharged || action.rechargeKey &&
        actor.actions.some(a=>a.rechargeKey===action.rechargeKey && a.rechargeCharged))) issues.push("Перезарядка · "+action.name)
    if (actor.resourcesUsed-before!==price) issues.push("Стоимость действия · "+action.name)
    return spent
}

export function observeTrial(sim) {
    const choices=[],issues=[]
    const original=sim.payActionResources
    const own=Object.hasOwn(sim,"payActionResources")
    let result
    try {
        sim.payActionResources=function(actor,action) {
            if (actor.team!=="party" || actor.summonedById) return original.call(this,actor,action)
            const entry={id:action.id,kind:kind(action),key:action.srd?.key,sourceId:action.sourceId,
                slot:action.actionSlot,actorId:actor.id}
            const before=actor.resourcesUsed
            const slot=observePayment(actor,action,()=>original.call(this,actor,action),issues)
            entry.spellSlot=slot
            entry.spent=actor.resourcesUsed-before
            choices.push(entry)
            return slot
        }
        result=sim.runOnce(0)
    } finally {
        if (own) sim.payActionResources=original
        else delete sim.payActionResources
    }
    let resources=0
    for (const actor of result.party) {
        if (total(actor.resourceUses)!==actor.resourcesUsed ||
            Object.values(actor.resourceUses).some(v=>!Number.isFinite(v) || v<0) ||
            choices.filter(c=>c.actorId===actor.id).reduce((s,c)=>s+c.spent,0)>actor.resourcesUsed)
            issues.push("Итог расхода · "+actor.id)
        resources+=actor.resourcesUsed
    }
    return {result,choices,resources,costVerified:!issues.length,issues}
}

export function observeChoice({sim,state,actor,roller,roundStats},candidates) {
    const actions=candidates.filter(a=>a.actionSlot==="action" || a.actionSlot==="bonus")
    if (!actions.length) return
    const selected=new Set(actions.map(a=>a.id))
    const alternatives=actor.actions.filter(a=>!selected.has(a.id) && !a.disabled && a.executable!==false &&
        ["action","bonus"].includes(a.actionSlot)).length
    const paid=[],decisions=[],issues=[]
    const original=sim.payActionResources
    const own=Object.hasOwn(sim,"payActionResources")
    sim.payActionResources=function(owner,a) {
        if (owner!==actor) return original.call(this,owner,a)
        const before=owner.resourcesUsed
        const slot=observePayment(owner,a,()=>original.call(this,owner,a),issues)
        paid.push(a.id)
        decisions.push({key:a.srd?.origin ?? a.srd?.key ?? a.type,kind:kind(a),slot,spent:owner.resourcesUsed-before})
        return slot
    }
    try {sim.runTurn(state,actor,roller,roundStats)}
    finally {
        if (own) sim.payActionResources=original
        else delete sim.payActionResources
    }
    return {selected:paid.some(id=>selected.has(id)),candidates:[...selected],used:paid,alternatives,
        decisions,costVerified:!issues.length,issues}
}

// A second trial, with the competing actions of the complete build. Outside
// tests for HP thresholds, do not give a level-20 hero a nearly defeated foe.
export function prepareContest({key,target,other}) {
    for (const enemy of [target,other]) {
        if (!enemy) continue
        enemy.maxHP=enemy.currentHP=160
        enemy.AC=15
    }
    if (key==="sleep" || key==="color-spray") target.currentHP=10
    if (key==="power-word-kill") target.currentHP=95
    if (key==="power-word-stun") target.currentHP=140
    if (key==="divine-word") target.currentHP=45
}
