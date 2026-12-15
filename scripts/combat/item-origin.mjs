function purchaseSource(item) {
    const receipt=item.flags?.["rebreya-main"]?.purchaseBasketTransaction
    if (receipt?.version!==1 || !receipt.transactionId || !receipt.rowId || typeof receipt.sourceUuid!=="string") return
    const ref=/^Item\.([^.]+)$/.exec(receipt.sourceUuid)
    if (!ref) return receipt.sourceUuid
    // Main removes _stats from the copy. Resolve only the named world
    // item during import, and only while its identity still agrees.
    const original=globalThis.game?.items?.get?.(ref[1])
    if (!original || original.uuid!==receipt.sourceUuid || original.type!==item.type ||
        original.system?.source?.rules==="2024" || original.system?.identifier!==item.system?.identifier) return
    return original._stats?.compendiumSource ?? original.flags?.core?.sourceId
}
export function source(item) {
    if (item.system?.source?.rules === "2024") return
    const uuid = item._stats?.compendiumSource ?? item.flags?.core?.sourceId ?? purchaseSource(item)
    return /^Compendium\.dnd5e\.items\.(?:Item\.)?(\w+)$/.exec(uuid)?.[1]
}
