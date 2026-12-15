const alternative=/\bor\b|(?<!\p{L})(?:или|либо)(?!\p{L})/iu
export const rangedPair=text=>/\btwo ranged attacks\b|(?<![\p{L}\d])(?:две|2)\s+(?:дальнобойные|дальние)\s+атаки(?!\p{L})/iu.test(text)

// Only the SRD's unambiguous clauses. Unrecognized free text still uses
// the adapter's linked-item and legacy multiattack handling.
export function separateSequences(text, links, attacks) {
    const melee=attacks.filter(a=>a.tags.includes("melee"))
    const ranged=attacks.filter(a=>a.tags.includes("ranged"))
    const same=(actions,count)=>actions.map(action=>[{action,count}])
    if (/makes two melee attacks, each one with a different weapon/i.test(text)) {
        const pairs=[]
        for (const [i,action] of melee.entries()) {
            for (const other of melee.slice(i+1)) if (other.sourceId!==action.sourceId)
                pairs.push([{action,count:1},{action:other,count:1}])
        }
        return pairs
    }
    if (/makes two attacks, only one of which can be/i.test(text)) {
        // No unrestricted second bite. Do not assume a grapple or a change of form.
        const limited=new Set(links.map(x=>x.action.sourceId))
        return same(attacks.filter(a=>!limited.has(a.sourceId)),2)
    }
    if (!links.length) {
        if (/(?:makes three melee attacks|(?:три|3)\s+рукопашные\s+атаки)/i.test(text) &&
            alternative.test(text) && rangedPair(text)) return [...same(melee,3),...same(ranged,2)]
        if (/makes three attacks\.\s*(?:<\/p>)?\s*$/i.test(text)) return same(attacks,3)
        return
    }
    const sequences=[],extra=[]
    let current=[],end=0
    for (const entry of links) {
        const before=text.slice(end,entry.link.index)
        const after=text.slice(entry.link.end,entry.link.end+90)
        end=entry.link.end
        if (current.length && (/\b(?:if both attacks|in place of|replace|when its)\b/i.test(before) ||
            /^[^.!?]{0,32}\bin place of\b/i.test(after))) {
            if (/\bin place of any melee attack\b/i.test(after)) extra.push([{...entry,count:3}])
            break
        }
        if (current.length && (alternative.test(before) || /\b(?:alternatively|in (?:hybrid|humanoid) form)\b/i.test(before))) {
            const previous=current.at(-1)
            if (/^\s*twice\b/i.test(after)) entry.count=2
            else if (/\beither with\b/i.test(text) && previous.count>1) entry.count=previous.count
            sequences.push(current)
            // "one bite and one with its claws or spear" keeps the bite.
            current=entry.count===1 && previous.count===1 && alternative.test(before)
                ? current.slice(0,-1) : []
        }
        current.push(entry)
    }
    if (!sequences.length && current.length===links.length) return
    if (current.length) sequences.push(current)
    return sequences.concat(extra)
}
