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
    if(!world?.illumination || !t?.position || a.srd?.origins?.rules.skulker)return false
    const light=world.illumination(t.position)
    if(light==="bright")return false
    const d=world.distance(a,t)
    if(a.senses?.blindsight>0 && d<=a.senses.blindsight)return false
    return dimSight(light,a,d)
}
