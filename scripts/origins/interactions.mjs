const allowance=actor=>actor.srd?.origins?.rules?.interactions?.[0]?.count??1

// Doors have their own scene rule. A free interaction spent drawing an item,
// manipulating a light, receiving a berry or reloading is shared by all four.
export function canInteract(actor,state){
    return actor.srdInteractionTurn!==(state.srdTurn??0) || (actor.interactionCount??1)<allowance(actor)
}
export function useInteraction(actor,state){
    const now=state.srdTurn??0
    actor.interactionCount=actor.srdInteractionTurn===now?(actor.interactionCount??1)+1:1
    actor.srdInteractionTurn=now
}
