// Installed SRD 2014 documents. Some descriptions link to the monster from which
// they were copied. Resolve the holder's own weapon and its activity instead.
const frog="kSAi2KRonL4G4JpO", toad="Ixo5shumxy4I9qyD", behir="x47ZnpHfYl0ptDM9", tarrasque="KCvt4FdOVJbuZ3T0"
const amphibian=["Tooheoh32mXfL0dj","hjeShYMsNTvN1QF9"]
const withSave=["CfImu0j0eosWKdUO","JiBTCgEtAZs60k7R","2pCVkETAYg7qALRu"]
const records=[
    {owner:frog,id:"9gLJgr3WzhykKRl9",activities:amphibian,bite:"VtuDa7NZ5Be8auQv",attack:"yiKzL6VicJ1lkJTt",
        dc:11,maxRank:1,exitCost:5,single:true},
    {owner:toad,id:"6aBDwlIsxceFMXxL",activities:amphibian,bite:"lYSWskOMRCVLyWLZ",attack:"yiKzL6VicJ1lkJTt",
        dc:13,maxRank:2,exitCost:5,single:true},
    {owner:behir,id:"0QJeW80m89X0RLNz",activities:withSave,bite:"4fNbTxkAFYHxDdJX",attack:"H6rWFktj3zuD8SOb",
        dc:16,maxRank:2,exitCost:15,single:true,threshold:30},
    {owner:"VBzqw2rOUvTuNOPI",id:"NwgQC3ohxcI1L3GT",activities:["IZjIl4DUiumKY8Yj","FesIfdYnpzEm3nyu"],
        bite:"Qcgc4zckQ7c1Ky8t",attack:"QCSIeH7djd1StcbV",dc:17,maxRank:2,exitCost:15,threshold:30,saveDC:15},
    {owner:tarrasque,id:"JKnHbj3EFyloyYpd",activities:withSave,bite:"suUr7bJqBqE7xk2F",attack:"92Xy9sVAW1SGLDqU",
        dc:20,maxRank:3,exitCost:30,threshold:60}
]
const byActor=new Map(records.map(r=>[r.owner,r]))
export const swallowing=new Map(records.map(r=>[r.id,r]))
const embedded=(owner,id)=>"Compendium.dnd5e.monsters.Actor."+owner+".Item."+id
const feature=id=>"Compendium.dnd5e.monsterfeatures."+id
const idOf=d=>d?.id??d?._id
function from(item,owner,origin) {
    if (item?.system?.source?.rules!=="2014") return false
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId
    return !ref || ref===embedded(owner,idOf(item)) || ref===origin ||
        !!origin && ref===origin.replace(".monsterfeatures.",".monsterfeatures.Item.")
}

function biteSource(item,r) {
    return idOf(item)===r.bite && item?.type==="weapon" && item.system?.identifier==="bite" &&
        from(item,r.owner,r.owner===frog ? embedded(frog,"RV1gfO2rNZFtide4") : feature("WdpSeGqhZpptz37y"))
}

export function jawData(owner,actor,item,activity) {
    const r=byActor.get(owner)
    if (!r || actor.system.source?.rules!=="2014" || activity.disabled || activity.type!=="attack" ||
        activity.activation?.type!=="action") return
    if (owner===behir && idOf(item)==="GCUh42hMUnKtxx8j" && idOf(activity)==="hd9HaFEwKs6aIqbu" &&
        item.system.identifier==="constrict" && from(item,owner)) return {constrictDC:r.dc,attackLarge:true,swallowGrip:true}
    if (idOf(activity)===r.attack && biteSource(item,r)) return {
        ...(owner!==behir && {constrictDC:r.dc,swallowGrip:true}),swallowBite:true
    }
}

export function chompSource(owner,item,activity) {
    return owner===tarrasque && idOf(item)==="wqgAyjgICylYksGZ" && idOf(activity)==="pk6BECQlfPbzUEV4" &&
        item.system.identifier==="chomp" && activity.activation?.type==="legendary" &&
        from(item,owner,feature("5rr8YdsGtL8WxEuE"))
}

export function swallowPower(owner,actor,item,activities,r) {
    const handled=r.activities
    const skip={skip:true,handled}
    const origin=owner===frog ? embedded(owner,"KjWqpIkqYhBbJqVi") :
        r.bite==="Qcgc4zckQ7c1Ky8t" ? embedded(toad,"6aBDwlIsxceFMXxL") : feature("aH5ncM30tP8tPQ24")
    if (r.owner!==owner || actor.system.source?.rules!=="2014" || !from(item,owner,origin) ||
        item.system.identifier!=="swallow") return skip
    const find=(i,type,slot="special")=>activities.find(a=>idOf(a)===handled[i] && !a.disabled &&
        a.type===type && a.activation?.type===slot)
    const activity=find(0,"utility","action"),rider=find(1,"damage"),check=handled[2] && find(2,"save")
    if (!activity || !rider || handled[2] && !check) return skip
    const bite=actor.items?.get?.(r.bite) ?? actor.items?.find?.(i=>idOf(i)===r.bite)
    if (!biteSource(bite,r)) return skip
    const list=bite.system.activities
    const attack=list?.get?.(r.attack) ?? list?.[r.attack] ?? list?.find?.(a=>idOf(a)===r.attack)
    if (!attack || !jawData(owner,actor,bite,attack)) return skip
    const {maxRank,exitCost,threshold,saveDC,single}=r
    return {handled,key:"swallow",activity,rider,check,bite,attack,
        specific:{biteId:r.bite,maxRank,exitCost,threshold,saveDC,single}}
}
