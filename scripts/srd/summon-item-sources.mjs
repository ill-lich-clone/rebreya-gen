// The item UUID selects the table even when its embedded copy is localized.
// Entries are in die order, cross-checked against the installed SRD RollTables.
const bag=(id,color,table)=>({id,key:"bag-of-tricks-"+color,range:20,score:19,rounds:Infinity,
    table:Object.freeze(table.split(" ")),activity:"utility",shared:true})

const elemental=(id,element,key,preparation)=>({id,key:key??"elemental-gem-of-"+element,
    range:90,score:40,rounds:600,concentration:true,activity:"utility",profile:element+"-elemental",
    gem:!key,command:!!key,preparation,ground:element==="earth" && !!key})

const horn=(id,metal,dice,requires)=>({id,key:metal+"-horn-of-valhalla",range:60,score:50,rounds:600,
    activity:"damage",profile:"berserker",horn:dice,requires,command:true})

const figurine=(id,suffix,profile,hours,label,extra={})=>({id,key:"figurine-of-wondrous-power-"+suffix,
    range:60,score:extra.pacifist || extra.defendOnly ? 0 : 19,rounds:hours*600,activity:"utility",
    profile,figurine:true,command:true,label,...extra})

export const itemSummons=Object.freeze([
    figurine("41kYCmKq0PbGVKaM","ivory-goat-of-travail","giant-goat",3,"Козёл перевозки"),
    figurine("8CaODbNQtxHGuVjn","ivory-goat-of-terror","giant-goat",3,"Козёл ужаса",{pacifist:true,activity:"save"}),
    figurine("9nxSHbqlDdngtuuz","onyx-dog","mastiff",6,"Ониксовая собака",{onyx:true}),
    figurine("CI58LNiwrTpmWYMp","bronze-griffon","griffon",6,"Бронзовый грифон"),
    figurine("GP2bvHlxVi30OEmo","marble-elephant","elephant",24,"Мраморный слон"),
    figurine("M5qkJ7erLqWYUHa0","obsidian-steed","nightmare",24,"Обсидиановый скакун",{defendOnly:true}),
    figurine("Minr6xegwoHFvAjG","golden-lions","lion",1,"Золотые львы",{pair:true}),
    figurine("XEH5YErAN1WSytln","serpentine-owl","giant-owl",8,"Серпентиновая сова",{mental:true}),
    figurine("iLt7wTWr4cJnQulJ","ivory-goat-of-traveling","riding-horse",1,"Козёл путешествия",{hourly:true}),
    figurine("nMtmxeYrbyFdv0bg","silver-raven","raven",12,"Серебряный ворон"),
    figurine("s2kQs21J3cFg7ZSs","ebony-fly","giant-fly",12,"Эбеновая муха",{pacifist:true}),
    horn("lTfo6OVvAY2iJ4oq","silver",2),
    horn("QYJyQCnIQeLiMrmJ","brass",3,"sim"),
    horn("sqcerAMszpe3hwyI","bronze",4,"med"),
    horn("qVuZznv0MnIjDU70","iron",5,"mar"),
    elemental("HLEhnzLbpRbYdAHo","water"),
    elemental("IGwDN9gtYxCrlrCr","earth"),
    elemental("dsjke4vPPsc9gsxH","fire"),
    elemental("zDJ4oEt5HArN1xmP","air"),
    elemental("TWFS1BtruQeE10BY","earth","stone-of-controlling-earth-elementals"),
    elemental("rRMaaGZ7qbzqMvoI","water","bowl-of-commanding-water-elementals","Чаша наполнена водой"),
    elemental("OcjcplcUWH07Kn9k","fire","brazier-of-commanding-fire-elementals","В жаровне горит огонь"),
    elemental("sXEkkTDXWQDUMzsC","air","censer-of-controlling-air-elementals","В курильнице горят благовония"),
    bag("9Ifr8fGvJ1bArzOW","grey","weasel giant-rat badger boar panther giant-badger dire-wolf giant-elk"),
    bag("DxIdfGoJEYQj8o3D","rust","rat owl mastiff goat giant-goat giant-boar lion brown-bear"),
    bag("LHaqMvrx3PfSzWMQ","tan","jackal ape baboon axe-beak black-bear giant-weasel giant-hyena tiger")
].map(Object.freeze))
const byId=new Map(itemSummons.map(d=>[d.id,d]))
const byKey=new Map(itemSummons.map(d=>[d.key,d]))
export const itemSource=id=>byId.get(id)
export const summoningItem=key=>byKey.get(key)

export function validItemSummon(action) {
    const s=action.srd,d=summoningItem(s?.key)
    if (!d) return s?.summonItem==null
    if (d.id!==s.summonItem || s.summonProfile!=null || s.summonElement!=null || s.summonCount!=null ||
        (s.commandWord??false)!==!!d.command || (s.concentration??false)!==!!d.concentration ||
        (s.readyForSummoning!=null && (!d.preparation || typeof s.readyForSummoning!=="boolean")) ||
        !s.device || action.consumesSpellSlot || action.range!==d.range || action.actionSlot!=="action" ||
        !action.sourceId || action.costs?.length!==1) return false
    if (d.horn ? s.hornDice!==d.horn || typeof s.trained!=="boolean" || !d.requires && !s.trained :
        s.hornDice!=null || s.trained!=null) return false
    if (d.pair ? s.figurines!==1 && s.figurines!==2 : s.figurines!=null) return false
    if (d.defendOnly ? typeof s.goodAlignment!=="boolean" : s.goodAlignment!=null) return false
    const [cost]=action.costs
    if (d.figurine && (s.recall || cost?.cost!==(s.figurines??1))) return false
    return cost?.key==="uses:"+action.sourceId && Number.isInteger(cost.cost) && cost.cost>0 &&
        Number.isFinite(cost.remaining) && cost.remaining>=0 && !cost.error
}
