// Dim light is relative to the observer. Darkvision moves ordinary
// darkness to dim and dim to bright. It cannot pierce magical darkness.
export function dimSight(light,observer,d){
    if(light!=="dim" && light!=="dark")return false
    const senses=observer.senses
    if(senses?.truesight>0 && senses.truesight>=d ||
        observer.srd?.features?.["devils-sight"] && d<=120)return false
    const dark=!!(senses?.darkvision>0 && senses.darkvision>=d)
    return light==="dim"?!dark:dark
}
export function dimPenalty(world,a,t){
    if(!world || !t?.position)return false
    const rules=a.srd?.origins?.rules
    if(rules?.perceptive && !a.srdSilenced && a.sight?.visionMode!=="blindness" &&
        !a.conditions?.some(c=>c.id==="blinded" || c.id==="deafened"))return false
    if(world.lightlyObscured?.(a,t))return true
    if(!world.illumination || rules?.skulker)return false
    const light=world.illumination(t.position)
    if(light==="bright")return false
    const d=world.distance(a,t)
    if(a.senses?.blindsight>0 && d<=a.senses.blindsight)return false
    return dimSight(light,a,d)
}

// Plan separately for every observer. The endpoint needs to provide cover
// in the actual scene. Path previews must never reveal a real token.
export function concealedSteps(state,actor,path,movement){
    const limit=actor.srd?.origins?.rules["stealth-move"]?.[0].distance
    if(!limit || !actor.sneakingFrom?.size || !movement.voluntary || !state.world.previewSight)return
    const {world}=state
    const probe=Object.create(actor)
    probe.passageMask=null
    const steps=[]
    let from=actor,total=0
    for(const step of path){
        if(!step.cost || step.teleport || step.doorId || step.jump)break
        const dest={size:actor.size,position:step}
        const distance=world.distance(from,dest)
        total+=step.cost
        if(total>movement.left(step)+.001)break
        steps.push({point:step,distance})
        from=dest
    }
    if(steps.length<2)return
    for(const observer of state.combatants){
        if(!actor.sneakingFrom.has(observer.id) || observer.dead || !observer.position)continue
        let start=0,feet=0,retry=0
        for(let i=0;i<steps.length;i++){
            const step=steps[i]
            feet+=step.distance
            if(feet>2*limit+.001)break
            if(!retry && feet>limit+.001)retry=i+1
            probe.position=step.point
            if(world.previewSight(observer,probe))continue
            if(i>start){
                for(let j=start;j<i;j++)(steps[j].mask??=new Set()).add(observer.id)
                if(retry)(steps[retry-1].retry??=[]).push(observer)
            }
            start=i+1
            retry=feet=0
        }
    }
    return steps
}

export function endPassage(state,actor){
    if(!actor.passageMask)return
    delete actor.passageMask
    for(const enemy of state.combatants)if(actor.sneakingFrom?.has(enemy.id))state.world.canSee(enemy,actor)
}
