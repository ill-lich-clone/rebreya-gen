// Source identity survives localisation, renamed embedded items and actor copies.
// Keep the optional feats in classfeatures and this 2014 race pack separate.
const traits=new Map(Object.entries({
    "0kUsT4sMUOr5FcoX":"savage-attacks",
    "4v2PiBrAbqDizdSJ":"trance",
    "7Yoo9hG0hfPSmBoC":"brave",
    "97c8i9Z28thvZuA8":"relentless-endurance",
    EHhr9umJ5kxJFCQH:"gnome-cunning",
    G7hkETvAYFLSLIVW:"dwarven-toughness",
    GWPjKFeIthBBeCFJ:"naturally-stealthy",
    JrUcwLR2aQC09iUM:"breath-weapon-brass",
    KL7wx9Q8XNJQir0k:"breath-weapon-white",
    KVgvW5yhKcmQUanz:"breath-weapon-blue",
    LOMdcNAGWh5xpfm4:"lucky",
    NnSZlrsHCFeH3cCq:"breath-weapon-black",
    OQA1sHxKnSJq01dL:"artificers-lore",
    PqxZgcJzp1VVgP8t:"halfling-nimbleness",
    YPQQBZAuRiSwuBfh:"breath-weapon-gold",
    bFpLM0N3uTeHLdzu:"breath-weapon-copper",
    cnTbpPPeGW7vGjOV:"fey-ancestry",
    kB61JPKQrDBbSNU7:"breath-weapon-red",
    koRPOLtj8XAFMwnW:"tinker",
    lXIxndsBaQglHBtO:"breath-weapon-green",
    mQPZDRbUhgYTbXKa:"stonecunning",
    pAYTdRGftNr8AitK:"breath-weapon-silver",
    pJzMSk9qYywYy65w:"breath-weapon-bronze",
    q71Pe1F8RRtEJt8Q:"hellish-resistance",
    ufysTkqet2Ctmtyi:"dwarven-resilience",
    wJc88B8OP1y1xzMw:"infernal-legacy"
}).map(([id,key])=>["Compendium.dnd5e.races.Item."+id,key]))

export function racialFeature(item) {
    if (item.type!=="feat") return
    return traits.get(item._stats?.compendiumSource || item.flags?.dnd5e?.sourceId || item.uuid)
}
