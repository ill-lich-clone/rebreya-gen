// Benefit the holder on genuinely fractional awards. Ability modifiers,
// level thresholds and the number of whole grid steps remain discrete.
export const share=(actor,n)=>actor?.srd?.origins?.rules?.["round-up"]?Math.ceil(n/2):Math.floor(n/2)
