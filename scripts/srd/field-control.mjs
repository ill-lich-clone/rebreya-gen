export function fieldControl(ctx,entry,slot,role="follow") {
    const {actor,action,key}=ctx
    const follow=new action.constructor({
        ...action,id:action.id+"-"+role+"-"+entry.id,actionSlot:slot,costs:[],uses:0,consumesSpellSlot:false,
        consumesResource:false,requiresSpellSlot:false,tags:["repeat",key],
        srd:{key,follow:true,vocal:false,level:ctx.slot,baseLevel:action.srd.baseLevel ?? action.spellLevel}
    })
    entry[role]=follow
    actor.actions.push(follow)
}
