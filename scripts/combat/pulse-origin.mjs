// Embedded identities keep translated labels out of combat decisions.
const mummy="UFW8M3JHzHkxUEGM"
const origins=new Map([
    ["Ijd3GKLRlMzwoSe1",["6oc29m5uzzzb0pk3","OwngUc3uEBmyHoMl","aD3HKoBnJtZL6cDj","stunning-screech","con"]],
    ["Jiua0A8CFeKc7Zun",["HPUO3weiwRQnql0d","Vc8IXjyNAIc5C6VG","VvXrTnB2FscxqbG3","moan","wis"]],
    ["Os0eEymWpLTVR2Xv",[mummy,"zlgs7Urb6F9nnlIA","ao6mxTJVYy7WaVgW","blinding-dust","con",1]],
    ["3PBv68cIzTlrzcYe",[mummy,"UR3pJCZj7UbuHzg2","Xwj2GPqTxngS0j2L","blasphemous-word","con",2]],
    ["sjY1jcYS6PdmZYKH",[mummy,"9ewBziURGwIvgPUb","LO4nrudXAKJ4DbQI","channel-negative-energy",null,2]]
])

export function pulseSource(actor,item,activities,origin) {
    const id=item.id??item._id
    const row=origins.get(id)
    if (!row) return
    const [owner,aid,source,key,ability,cost]=row
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId
    const parent="Compendium.dnd5e.monsters.Actor."+owner+".Item."+id
    const feature="Compendium.dnd5e.monsterfeatures."
    const activity=activities.find(a=>(a.id??a._id)===aid)
    const template=activity?.target?.template
    const handled=[aid]
    if (origin(actor)!==owner || actor.system.source?.rules!=="2014" || item.system?.source?.rules!=="2014" ||
        item.system?.type?.value!=="monster" || item.system.identifier!==key ||
        ref && ref!==feature+source && ref!==feature+"Item."+source && ref!==parent ||
        !activity || activity.disabled || activity.type!==(ability?"save":"utility") ||
        activity.activation?.type!==(cost?"legendary":"action") || +activity.activation.value!==(cost||1) ||
        template?.type!=="radius" || template.units!=="ft" || activity.range?.units!=="self" ||
        key==="stunning-screech" && !(+item.system.uses?.max>0)) return {skip:true,handled}
    return {key,activity,handled,specific:{pulse:true,ability,...(cost && {magical:true})}}
}

const demons=new Set(["6oc29m5uzzzb0pk3","OGPHF4sCVOAi87TU","bwtkdzavdNHISgp4","ec3lhsNv1ZRu7Qaq",
    "egsSDYbqoLCelb0J","kz2fW9xb5CcvXLX4","rUg5JMnKNnZNBAq9","uZ8NrRenwYZ4qNf6"])
export function demonType(actor,origin) {
    const type=actor.system?.details?.type
    return type?.value==="fiend" && (demons.has(origin(actor)) ||
        type.subtype?.split?.(/[,;]/).some(tag=>/^(demon|демон)$/i.test(tag.trim())))
}
