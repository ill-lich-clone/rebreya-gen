import {pulseSource} from "./pulse-origin.mjs"
import {swallowing,swallowPower} from "./swallow-origin.mjs"
import {passiveIds} from "./monster-passives.mjs"
// Compendium links on imported actors can use either Foundry UUID syntax.
// A declared origin takes precedence over a copied document ID or identifier.
export function monsterOrigin(actor) {
    if (actor?.type!=="npc" || actor.system?.source?.rules==="2024") return
    const origin=actor._stats?.compendiumSource || actor.flags?.core?.sourceId ||
        (actor.uuid?.startsWith("Compendium.") ? actor.uuid : "")
    if (!origin) return actor.id ?? actor._id
    return /^Compendium\.dnd5e\.monsters\.(?:Actor\.)?([a-zA-Z0-9]{16})$/.exec(origin)?.[1]
}

export function drainsStrength(actor,item,activity) {
    if ((item.id ?? item._id)!=="2OUOBIN4TJDoL0sJ" || item.type!=="weapon" ||
        item.system?.source?.rules!=="2014" || item.system.type?.value!=="natural" ||
        item.system.identifier!=="strength-drain" || actor.system?.source?.rules!=="2014" ||
        monsterOrigin(actor)!=="QGcQYZbVl4bWzi4E" || (activity.id ?? activity._id)!=="dnd5eactivity000" ||
        activity.type!=="attack" || activity.activation?.type!=="action" || activity.disabled) return false
    const source=item._stats?.compendiumSource || item.flags?.core?.sourceId
    return !source || /^Compendium\.dnd5e\.monsters\.(?:Actor\.)?QGcQYZbVl4bWzi4E\.Item\.2OUOBIN4TJDoL0sJ$/.test(source)
}

const insects=new Map([["28gU50HtG8Kp7uIz","spider"],["Y0vxQVF7w2P38FK2","scorpion"]])
const individual=new Set(["spider","scorpion","wasp","centipede"])
export function monsterSpecies(actor) {
    const {identifier,details}=actor.system ?? {}
    const type=details?.type
    const fallback=identifier || type?.subtype || ""
    if (actor.type!=="npc" || type?.value!=="beast") return fallback
    if (type.swarm) return ""
    const id=insects.get(monsterOrigin(actor))
    if (id) return id
    if (individual.has(identifier)) return identifier
    return individual.has(type.subtype) ? type.subtype : fallback
}

// SRD 2014 Innate Spellcasting. The same spell can require different
// components depending on the granted trait. Names may be localized.
const traits=new Map([
    ["uRaC62ut3Hk63e7m","1OQbxoZI5BtlB2ME"],["A4OySWt5j3QXyAPW","1vaBSMUfOy6JPJ14"],
    ["PvddSEYCJ3fSHEOr","5P1VGAZQwOilwZQf"],["2tzFjiAiXJLEpuCn","68bAMIpe4jvDeR9G"],
    ["WFfPQjdkfYdIIiZT","Aw2wmqGIatxe2ImI"],["muKb2wMq6khBe1yH","BUCfQ7ihaXX75Vai"],
    ["qSKvifcPZvWEyQwS","ESEm3fGUfSKjzVUc"],["8yPzMeXvBJC2POQK","G9PENY6nw0xRxCJW"],
    ["Wkv8laBNYgkdA7lL","KOHVWl5RU9XBR8Jb"],["HiGvFK1bT8zkJA3r","L1w8yBkInMscfJ3F"],
    ["gb5HcbKlmYUvLAsk","LTomFUTBrkRi0Pj5"],["mSRxk4sD2tHfYAUo","MnoL59nOOfYatAkQ"],
    ["9kqiKxbLXk7Ved3q","OGPHF4sCVOAi87TU"],["2Wh1GHIIzBfCm8md","RCv5y7iWlfNxkinx"],
    ["AVlovjg4AFAbd6rY","UthHOT7QfZfEIUue"],["9hrSczyYfl4fSrpZ","XEByBLeOkDgL3mrr"],
    ["pnfC0DIa1eqXGjku","ZM1P6LoYSwMiIJN9"],["J40yeoOnwpvtVpHt","ZaP1H91t4FzbRqR5"],
    ["hWnnOw9zwmvWvFT7","lOYt73eaJojBDxAV"],["dhEmGtIDAZEBrsZ2","m4H3hjamBNMH09S9"],
    ["lAwQmCYEd9CtDdTb","oJCOB9X2BPsBkWW5"],["NYUeQsYqRhROcVMQ","qXzMsRTHEodqO8l2"],
    ["9HX1VdEInbRUnBVL","saq6WM959pKHuaqP"],["bUkTkdnQ3XbRcXkD","xvh2UOKv1bh03Gih"]
])
export function innateComponents(actor,trait) {
    const parent=traits.get(trait.id ?? trait._id)
    if (!parent || trait.system?.source?.rules==="2024" || monsterOrigin(actor)!==parent) return
    if (parent==="G9PENY6nw0xRxCJW") return "none" // unicorn
    if (parent==="ZaP1H91t4FzbRqR5" || parent==="m4H3hjamBNMH09S9") return "voice" // couatl, deva
    return "no-material"
}

// The djinni has an embedded variant with no source spell UUID. The
// efreeti uses the normal spell UUID but limits the summoned creature.
export function fixedElement(actor,item,source) {
    if (item.system?.source?.rules!=="2014") return
    const id=item.id ?? item._id
    if (id==="gr4aC1723KRzCJ5z" && monsterOrigin(actor)==="5P1VGAZQwOilwZQf" &&
        (!source && !item._stats?.compendiumSource && !item.flags?.core?.sourceId && !item.sourceId ||
            source?.key==="conjure-elemental")) return "air"
    if (source?.key==="conjure-elemental" && monsterOrigin(actor)==="LTomFUTBrkRi0Pj5") return "fire"
}

// NPC-specific casts stay constrained in a saved preset and after transfer
// to a worker, even if the profile and the selected element were both edited.
export function validFixedSummon(action) {
    const data=action.srd
    if (!data?.fixedSummon && data?.key!=="conjure-elemental") return true
    const native=!action.consumesSpellSlot && (action.sourceId==="gr4aC1723KRzCJ5z" ? "air" :
        action.sourceId==="gWEMjYhRVIEnKbZH" ? "fire" : null)
    const element=native || data.fixedSummon
    if (!element) return true
    return (element==="air" || element==="fire") && data.key==="conjure-elemental" &&
        data.fixedSummon===element && data.summonElement===element && data.summonProfile===element+"-elemental"
}

// Both the fallback activity and the prepared weapon otherwise expose
// a default five feet for the SRD giant octopus. Honor explicit changes.
export function tentacleReach(actor,item,activity) {
    if ((activity?.id ?? activity?._id)!=="0EXMNXLKZdP8aPSE" ||
        item.system.source?.rules!=="2014" || monsterOrigin(actor)!=="p9Xnr820UAZBOIVN") return
    const reach=item.system.range?.reach
    if (reach!=null && (reach!==5 || (item._source?.system?.range ?? item.system.range).reach!=null)) return
    return 15
}

// Non-damaging NPC activities have no generic damage/healing payload.
// Resolve grant identity before interpreting their special outcomes.
const powers=new Map([
    ["OdzhvEDeD06BWsZS",["KOHVWl5RU9XBR8Jb","dDlrfAXYYcXdTANa","fey-charm",{magical:true,mutualGaze:true}]],
    ["7AGmP2dRLYmORUX7",["OQqybZoMeDFn5AFD","bkCJcO9MdO88ON0n","death-glare",{magical:true,mutualGaze:true}]],
    ["nE7YNnVM7srBcdfl",["5P1VGAZQwOilwZQf","5QSOnuuVfbhaFcH4","djinni-whirlwind",{magical:true}]],
    ["PVdWTEQBuiAglD7l",["banHjKDMCegbUwYE","O0oP6dlhQ4kdTAGU","elemental-whirlwind",{inBody:"air"}]],
    ["5XUFTldfE6mtRUfd",["namJz755U1EhvEJa","wNdhnTTQQLAgCSv9","elemental-whelm",{inBody:"water"}]],
    ["1IE8rHcJIihDWCda",["jOANE6M0My6UJF4e","SxPANomeaxHZmpVZ","blink-dog-teleport",{magical:true,biteId:"DcZYdK2iycSJzamK"}]],
    ["Ps56FcAJxi2L3QdZ",["G9PENY6nw0xRxCJW","dnd5eactivity000","shimmering-shield",{magical:true}]],
    ["rlA41r2MlaqmVjvf",["8MD1vRBTcgSXXk3u","y0nBhuvbLEpW7yZg","ignited-illumination"]],
    ["gvmNtrdfZXCNiAY3",["iGBdQA3IuKsurcUy","Zf6mfw7MGBJxkegq","duergar-enlarge",{magical:true}]],
    ["lUm5wbaBhfO54dlB",["iGBdQA3IuKsurcUy","1wj57M6m7yuqQhtN","duergar-invisibility",{magical:true}]],
    ["qLd01BTjVwH6NUfH",["MUpBNDoJEr09bLaO","KoAbPzGOJ6vf7w7p","sprite-invisibility",{magical:true}]],
    ["Cdis1lnjFvqfoScV",["saq6WM959pKHuaqP","dnd5eactivity000","invisible-passage",{magical:true}]],
    ["8qYBpaA8c3BuBujY",["3UUNbGiG2Yf1ZPxM","iuQ878Y9dLNBjNXU","ink-cloud",{radius:5}]],
    ["b2HxeZRj8hT3VrLc",["p9Xnr820UAZBOIVN","iuQ878Y9dLNBjNXU","ink-cloud",{radius:20}]],
    ["RTpPc5fs27dBqDuj",["BUCfQ7ihaXX75Vai","DkJgrFw9xkTp7btO","blinding-breath"]],
    ["g7e60AxXarlQ9xQC",["v99wOosUJjUgcUNF","F3xwtrQUfbqAQtjK","monster-web"]],
    ["W9YaQ2zrCYR6sjNk",["aKt7vFAS1J0x3FQm","F3xwtrQUfbqAQtjK","monster-web",{largeOnly:true}]]
])
// Parent and embedded IDs are both required: the same feature is copied onto non-dragons.
const dragonBreaths=new Map([
    ["35Y64PEFFdvQS0ra",["fquJJiKubd6XKMXP","breath-weapons","YElWYv6C5UfhAu48"]],
    ["3uIursokd3KdZrW3",["BvB2dSi53xjWSnaF","cold-breath"]],
    ["7vswgicsiMfS4ZTS",["bylvyjev8yh0oVj6","breath-weapons","O02zuaLvAqtmgutQ"]],
    ["85ahD1jEo9B3POaQ",["y0ah5CNeERfDAyP9","poison-breath"]],
    ["AyvniEKtyroOe83p",["XuuhDCc4RQcZOXUL","breath-weapons","CkPMajPOZWWj3gl0"]],
    ["FzvZ6xl3U9GoL9ju",["K9vktdgJkPWfYjwa","breath-weapons","O02zuaLvAqtmgutQ"]],
    ["GP8JMSDugRxuLOD2",["a3xDshs0j4FSNSo8","poison-breath"]],
    ["IZMbiAHqQpzPo0CX",["ABS9Om2RejM5wrRF","acid-breath"]],
    ["J1QVPd8POvcPaqx4",["ENcwNUKxDAqH6V9l","breath-weapons","9gMvqjbgKK42uyzr"]],
    ["KH6ZrUiUOKQCOlRH",["pFFlq9KvfXzAxhU8","poison-breath"]],
    ["M4eX4Mu5IHCr3TMf",["6bromElr0abqNXJL","acid-breath"]],
    ["MO382D2sxtAIuUC5",["yAA3vcH0THsoKJfy","breath-weapons","J4QhEMZOdsyIy2D6"]],
    ["NmQLj0zv4FmfuSan",["nRygf5tL7Jm91beK","breath-weapons","YElWYv6C5UfhAu48"]],
    ["QSytPah5WKoFJ1zt",["VnIBkSFvqaQrq10M","breath-weapons","J4QhEMZOdsyIy2D6"]],
    ["SNT0JNVSngUTsj4m",["8xjypoENrUXFuApX","lightning-breath"]],
    ["VCuG0Z3MrO8kfDU0",["2a60l0GqXGN8lx4R","breath-weapons","YElWYv6C5UfhAu48"]],
    ["ZyIBOoZZD0nDaO2s",["Ux5JGRZ4jABEO0K9","fire-breath"]],
    ["aTITHYYxthuZBPBn",["B6x6ELPZ0slZPuXN","cold-breath"]],
    ["azCbLQt5LAYwTI7U",["JmVLjWM4G6OOQxl4","breath-weapons","O02zuaLvAqtmgutQ"]],
    ["bcapsJdIhY5WktpT",["RV4M3hdgqPgUlKip","acid-breath"]],
    ["cGM3iVYTtCsYXjzO",["tU4OoHX9Hwg3qGLM","lightning-breath"]],
    ["ckOF3vQrnjFnZIDU",["rkt5Li8O6ix5LCKf","breath-weapons","J4QhEMZOdsyIy2D6"]],
    ["eykRfV85DQJoCkmc",["zwKc0TIAiEv0BNvl","breath-weapons","9gMvqjbgKK42uyzr"]],
    ["geM2F7HvVGhtk3h4",["zyGeyMoiSCtULHw6","breath-weapons","9gMvqjbgKK42uyzr"]],
    ["gf9QbHdMAfvFtxcv",["eBC65VcONbhbFHwI","breath-weapons","9gMvqjbgKK42uyzr"]],
    ["hY9ptpO5Xl2tfkcj",["DogAlXwHCyvsBynk","breath-weapons","YElWYv6C5UfhAu48"]],
    ["ijsfYEDqSuwQXwNN",["UjT93YD55B87gMqZ","steam-breath"]],
    ["irz834sqAxRihtSG",["HsJrAS1hqUisyq9J","breath-weapons","CkPMajPOZWWj3gl0"]],
    ["mNijwXPMhwR7yYfc",["dDDGb8PVdU0irZz8","lightning-breath"]],
    ["naSoHU9KbkgeNIwB",["5vCVx0zwz1FKIvTX","breath-weapons","J4QhEMZOdsyIy2D6"]],
    ["najtPRiHLR6buSWe",["7LCUjJcHm3odI9C8","lightning-breath"]],
    ["pAuiNDr7nvpsW9nG",["o8kI0IWURJx3MaqK","breath-weapons","O02zuaLvAqtmgutQ"]],
    ["qNdFhY3JOkCfhG3d",["zDlCrWQVJgZFMfxY","acid-breath"]],
    ["qW8cBwg7ghCA4Cw6",["3oecwwSby4Of0PrD","breath-weapons","CkPMajPOZWWj3gl0"]],
    ["qrasJNDC7SGj7xzG",["zapwzE9ylLBsufXf","fire-breath"]],
    ["u0FWdplSOMTXGnN1",["A9Cya4gGBfMB0WCr","breath-weapons","CkPMajPOZWWj3gl0"]],
    ["u1UQfHutP5eEKkjM",["K38ku0AFxbQfZwXL","cold-breath"]],
    ["vFeFRlF2FOgf2HIL",["YNcRo7g6odnkv8XG","fire-breath"]],
    ["vc2TAgIuq4yInjbf",["8ZXdgzpI6WytT63w","cold-breath"]],
    ["zgWkII3VoE4AHCND",["KVIjYSLZoYmdFwzS","fire-breath"]],
    ["zjqjcRWKDMc59Tnx",["24ASM5lkwXZkQtEC","poison-breath"]]
])
const breathFeatures={
    "acid-breath":"zjcGly9P3Gn9MXt7","breath-weapons":"KcUjvqIXZI3APp5a","cold-breath":"iHOaiOqwUWIfCljJ",
    "fire-breath":"bGSW8IuWURWiWtxr","poison-breath":"JAEclghgOT24pQD9","lightning-breath":"LVnd9fq9cQj7rR0Q",
    "steam-breath":"4UuuUKjATTixrZGP"
}

export function dragonBreath(actor,item) {
    if (actor.system?.details?.type?.value!=="dragon" || actor.system.source?.rules!=="2014" ||
        item.type!=="feat" || item.system?.source?.rules!=="2014" ||
        item.system.type?.value!=="" && item.system.type?.value!=="monster") return false
    const match=dragonBreaths.get(monsterOrigin(actor))
    if (!match || match[0] !== (item.id ?? item._id) || match[1]!==item.system.identifier) return false
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId
    if (match[0]==="RV4M3hdgqPgUlKip") return ref==="Compendium.dnd5e.monsters.Actor.IZMbiAHqQpzPo0CX.Item.ABS9Om2RejM5wrRF"
    const id=breathFeatures[match[1]]
    return ref==="Compendium.dnd5e.monsterfeatures."+id || ref==="Compendium.dnd5e.monsterfeatures.Item."+id
}

const secondaryBreaths=new Map([
    ["O02zuaLvAqtmgutQ",["sleep-breath","con"]],
    ["YElWYv6C5UfhAu48",["repulsion-breath","str"]],
    ["CkPMajPOZWWj3gl0",["slowing-breath","con"]],
    ["J4QhEMZOdsyIy2D6",["weakening-breath","str"]],
    ["9gMvqjbgKK42uyzr",["paralyzing-breath","con"]]
])

export function secondaryBreath(actor,activity) {
    const owner=monsterOrigin(actor),id=activity.id ?? activity._id
    if (!id || dragonBreaths.get(owner)?.[2]!==id) return
    const [key,ability]=secondaryBreaths.get(id)
    const template=activity.target?.template
    const size=Number(template?.size)
    const push=key==="repulsion-breath"
    const rounds=push?0:Number(activity.duration?.value)*10
    const saves=activity.save?.ability
    if (activity.type!=="save" || activity.activation?.type!=="action" || +activity.activation.value!==1 ||
        activity.damage?.parts?.length || !(saves?.has?.(ability) || saves?.includes?.(ability)) ||
        template?.type!=="cone" || template.units!=="ft" || !Number.isFinite(size) || size<=0 ||
        !push && (activity.duration?.units!=="minute" || !Number.isInteger(rounds) || rounds<=0)) return
    // All four descriptions say 60 ft. In 2014 the two youngest dragons push less.
    const feet=push?(owner==="hY9ptpO5Xl2tfkcj"?30:owner==="NmQLj0zv4FmfuSan"?40:60):0
    return {activity,key,specific:{ability,dragonAction:true,dragonBreath:true,rounds,feet,size}}
}

export function markDragonDamage(actor,item,activity,action) {
    action.srd={...action.srd,dragonAction:true}
    if (action.recharge) action.rechargeKey ||= item.uuid || item.id || item._id
    if ((activity.id ?? activity._id)==="w2CftR6CLr5PZ7zY" && monsterOrigin(actor)==="hY9ptpO5Xl2tfkcj" &&
        action.aoeShape==="line" && action.range===120 && action.areaSize===120 && action.areaWidth===5 &&
        activity.target?.template?.size==="120" && activity.range?.units==="self") action.range=action.areaSize=40
}

// Three ancient dragons have obsolete source links in the translated
// description. Match the actual embedded presence, owner and sequence.
const presenceSources=new Map([
    ["pZcXLBLl3Unn9etS",["35Y64PEFFdvQS0ra","J1T00n4aCL5ybwJS","ELDmyLyylWECD3NF"]],
    ["vln3DAK5YQJNWMty",["3uIursokd3KdZrW3","QAzUtpWvNd9ptDjZ","4uVdT50I0B5iSUOI"]],
    ["XyhdTtNxXj219dlP",["7vswgicsiMfS4ZTS","MUTDiPrzhDqLYlKU","tUSrxZU11ay5xOos"]],
    ["ebLmzTCe2tSvj7KR",["GP8JMSDugRxuLOD2","dhanHpeimPZOKFTP","mIf9xHBdVc62IXUH"]],
    ["WGGtJeKC6RjDyMC2",["KCvt4FdOVJbuZ3T0","Eb4utmmDfdnqLOZV","kOKeR98ICp6DfL0J"]],
    ["A3azHlbNcHLRgogu",["M4eX4Mu5IHCr3TMf","P47jJ8bjQulsbdUg","vmDwKYjvyQWmj8V5"]],
    ["W6aNcnRIymq6cl2M",["MO382D2sxtAIuUC5","TUvgGNvTgO6MlepM","VC4UO1Msee3sYqG4"]],
    ["HDGLlSq9suLd9DIn",["SNT0JNVSngUTsj4m","gbM7g0hyrF6MMYqR","v3Ba0MC3j0HvaSyF"]],
    ["P4bK8qQ7SlmtJi6F",["VCuG0Z3MrO8kfDU0","Sn1RpgmvWb3DPz66","cOKcv5QJEmms2Hfe"]],
    ["ySrfqC410pMPhqpH",["ZyIBOoZZD0nDaO2s","nF4ZHYj37UstHCUT","dnd5eactivity000"]],
    ["DeqgPZF8smOMxmVH",["aTITHYYxthuZBPBn","UGfL5qnzzi2y2pNj","ldzmPAis9plip4SR"]],
    ["xWSOEwthNmDecfQ8",["cGM3iVYTtCsYXjzO","kWquVg3QhBwODyz3","dnd5eactivity000"]],
    ["EIQHfjph1Viay95e",["ckOF3vQrnjFnZIDU","GlvW2Ae0hvh1zCOV","bZR5WrnW63Pq7dKR"]],
    ["6CFNRWnWv0IY4aJC",["geM2F7HvVGhtk3h4","ajPmtUy0amdphs7D","93GHwDNFlQJenoLi"]],
    ["mkEH0cxZiY4KL8Hq",["gf9QbHdMAfvFtxcv","shoHSForHM2cwBtd","mcp0tpw8LTE4uzL3"]],
    ["kBBFeaEBaGACIQ1b",["irz834sqAxRihtSG","qfV8YlDhXHfI9Uin","GxZ2KG0fxbOLbLTG"]],
    ["aK8gzRFcKnL7yzcH",["pAuiNDr7nvpsW9nG","IiNKOgZ3djF0mBXR","rWZiKFDO6pp5bLDn"]],
    ["jlrnZ2xIJO0YxtRP",["qNdFhY3JOkCfhG3d","RKsS1lZwBekMMGMt","bFxsKzwoVXq5aFFT"]],
    ["t7C48MOTONNfLBUV",["u0FWdplSOMTXGnN1","8GXBUXkbu1e62ZDK","dnd5eactivity000"]],
    ["NMJFBWWE31eRqrxX",["vFeFRlF2FOgf2HIL","Whn4pPAB1YSnvocN","S9M1XMtTfRQDncpG"]],
    ["CowO8pcqsA4xwGf7",["zjqjcRWKDMc59Tnx","lQLxY76Q2g6iB9UT","wkL79n5qEUxAnBo8"]]
])
function presenceSource(actor,item,activities) {
    const s=item.system,id=item.id ?? item._id
    const match=presenceSources.get(id)
    if (!match || actor.system.source?.rules!=="2014" || s.source?.rules!=="2014" ||
        monsterOrigin(actor)!==match[0] || s.type?.value!=="monster") return
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId
    const original="Compendium.dnd5e.monsters.Actor.M4eX4Mu5IHCr3TMf.Item.A3azHlbNcHLRgogu"
    if (id==="A3azHlbNcHLRgogu" ? !/^Compendium\.dnd5e\.monsterfeatures\.(?:Item\.)?nb6zOmwIIJBLz4iT$/.test(ref) : ref!==original) return
    const [a]=activities
    if (activities.length!==1 || (a.id ?? a._id)!=="2VOmvThI0bGdUsMt" || a.disabled || a.type!=="save" ||
        a.activation?.type!=="action" || +a.activation.value!==1 || s.uses?.max || a.uses?.max ||
        a.consumption?.targets?.length || a.damage?.parts?.length || a.duration?.units!=="minute" ||
        +a.duration.value!==1 || a.range?.units!=="ft" || +a.range.value!==120 ||
        !(a.save?.ability?.has?.("wis") || a.save?.ability?.includes?.("wis"))) return
    const terrifyingSight=match[0]==="KCvt4FdOVJbuZ3T0"
    const dragonAction=!terrifyingSight && actor.system.details?.type?.value==="dragon"
    return {key:"frightful-presence",activity:a,specific:{presenceFor:match[1],terrifyingSight,dragonAction}}
}

const presenceSequences=new Map([...presenceSources.values()].map(row=>[row[1],row]))
export function disabledSequence(actor,item,activities) {
    const match=presenceSequences.get(item.id ?? item._id)
    if (!match || item.system?.source?.rules!=="2014" || monsterOrigin(actor)!==match[0]) return false
    return !activities.some(a=>!a.disabled && (a.id ?? a._id)===match[2] && a.type==="utility" &&
        a.activation?.type==="action" && Number(a.activation.value)===1)
}

export function presenceForSequence(item,actions,activity) {
    if (item.system?.identifier!=="multiattack" || item.system.source?.rules!=="2014" ||
        !/^Compendium\.dnd5e\.monsterfeatures\.(?:Item\.)?EqoLg8T8EHvhJgKE$/.test(
            item._stats?.compendiumSource || item.flags?.core?.sourceId)) return
    const id=item.id ?? item._id
    const action=id && actions.find(t=>t.srd?.presenceFor===id && t.srd.key==="frightful-presence")
    if (action && !activity.disabled && activity.type==="utility" && activity.activation?.type==="action" &&
        Number(activity.activation.value)===1 && !activity.consumption?.targets?.length &&
        !activity.uses?.max && !item.system.uses?.max &&
        (activity.id ?? activity._id)===presenceSources.get(action.sourceId)?.[2]) return {presenceId:action.id}
}

// Exact owner and embedded identities survive localization. A healing or
// damage activity with a special trigger must never stand in for the action.
const concealment=new Map([
    ["ABjkKWIBbRYp2fy5",["dLQiESMsfsXijD5c","CaKaGslGFsgCW6kV","invisibility"]],
    ["MLfZqvhaJjB78YiT",["bwtkdzavdNHISgp4","CaKaGslGFsgCW6kV","invisibility"]],
    ["vJR81iEOZYNMuAdz",["8KSVpQZyzius93ko","dnd5eactivity000","invisibility"]],
    ["1YhP86rTuRIXKFi2",["bwtkdzavdNHISgp4","zQ8s6ZTP8J2d98cR","scare"]],
    ["3Sr6MrVgbTGw66Aa",["8KSVpQZyzius93ko","GOxCtC3OE9qlrlyn","variable-illumination"]],
    ["RAnyTfj3CGaiGK3W",["8KSVpQZyzius93ko","quvwx7Q5NsmXvFPL","consume-life"]]
])

const featureIds={"consume-life":"r2nM5I77LnSvkLvD","variable-illumination":"iQGaWIinmYFPRF94",
    invisibility:"dA5X2eQuOtHywpQF",scare:"gqrKcFwxHhmwrP2q"}

function concealmentOrigin(item,owner,key) {
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId
    if (!ref || ref==="Compendium.dnd5e.monsters.Actor."+owner+".Item."+(item.id??item._id)) return true
    // The imp's installed feature was copied from the quasit in the same pack.
    if (key==="invisibility" && owner==="dLQiESMsfsXijD5c")
        return ref==="Compendium.dnd5e.monsters.Actor.bwtkdzavdNHISgp4.Item.MLfZqvhaJjB78YiT"
    return ref==="Compendium.dnd5e.monsterfeatures."+featureIds[key] ||
        ref==="Compendium.dnd5e.monsterfeatures.Item."+featureIds[key]
}

function concealmentPower(actor,item,activities,source) {
    const [owner,id,key]=source
    const a=activities.find(t=>(t.id??t._id)===id)
    const veil=key==="invisibility", glow=key==="variable-illumination", scare=key==="scare"
    if (actor.system.source?.rules!=="2014" || monsterOrigin(actor)!==owner || !concealmentOrigin(item,owner,key) ||
        item.system.source?.rules!=="2014" || item.system.identifier!==key || !a || a.disabled ||
        a.type!==(veil?"utility":glow?"enchant":"save") ||
        a.activation?.type!==(glow || key==="consume-life" ? "bonus":"action")) return {skip:true}
    if (veil) return a.duration?.concentration ? {key:"monster-invisibility",activity:a,
        specific:{magical:true,innateVeil:true}} : {skip:true}
    if (glow) return {key,activity:a}
    if (scare) {
        const costs=a.consumption?.targets
        if (!(Number(item.system.uses?.max)>0) || !Array.from(costs??[]).some(t=>t.type==="itemUses" && !t.target && +t.value>0))
            return {skip:true}
        return {key:"quasit-scare",activity:a,specific:{terrifyingSight:true}}
    }
    const rider=activities.find(t=>(t.id??t._id)==="XXlHnpAClv3SEWrJ" && !t.disabled &&
        t.type==="heal" && t.activation?.type==="special")
    return rider ? {key,activity:a,specific:{magical:true},rider} : {skip:true}
}

// The sphinxes and nalfeshnee have an embedded source copied from the solar.
const jumpSources=new Map([
    ["EMJe4NIzUdNIQj9S",["egsSDYbqoLCelb0J","NywngA99aYzVVRFV"]],
    ["mw93amZDA4ctKqvQ",["uZ8NrRenwYZ4qNf6","dnd5eactivity000"]],
    ["vzwfZvoOTxx0afIN",["rUg5JMnKNnZNBAq9","ceqRWRMK1a37epib",0,"solar"]],
    ["H4Qnl5aNwIuOiKvm",["lOYt73eaJojBDxAV","ceqRWRMK1a37epib",1]],
    ["dZvwgTh5Bex9FM0C",["6wbasdWWqtXeIAyD","uklF2NbFqnNyuHOp",2,"solar"]],
    ["zlcpHG8JZGvViCqm",["nEC1BRwM8Lx9hLXW","nfaYtrEmylWmLluh",2,"solar"]],
    ["W5ceTePXIPlUuiEY",["G9PENY6nw0xRxCJW","8owft3XymVhz240J",0,"unicorn"]]
])

function teleportSource(actor,item,activities,[owner,id,cost,copy]) {
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId
    const embedded="Compendium.dnd5e.monsters.Actor."
    const solar=embedded+"lOYt73eaJojBDxAV.Item.H4Qnl5aNwIuOiKvm"
    const feature="Compendium.dnd5e.monsterfeatures."
    const origin=copy==="solar" ? ref===solar :
        ref===feature+"PPzVD90vab60FqCt" || ref===feature+"Item.PPzVD90vab60FqCt"
    const activity=activities.find(a=>(a.id??a._id)===id)
    const unicorn=copy==="unicorn"
    const handled=[id]
    if (monsterOrigin(actor)!==owner || actor.system.source?.rules!=="2014" ||
        item.system?.source?.rules!=="2014" || item.system.identifier!=="teleport" ||
        ref && !origin && ref!==embedded+owner+".Item."+(item.id??item._id) || !activity || activity.disabled ||
        activity.type!==(cost===2?"teleport":"utility") || activity.activation?.type!==(cost?"legendary":"action") ||
        +(activity.activation.value??1)!==(cost||1) || !["ft","mi","m","km"].includes(activity.range?.units) ||
        !Number.isFinite(+activity.range?.value) || !(+activity.range.value>0) ||
        unicorn && (!(+item.system.uses?.max>0) || +activity.target?.affects?.count!==3)) return {skip:true,handled}
    return {handled,activity,key:"monster-teleport",specific:{magical:true,teleport:unicorn?"unicorn":"solo"}}
}

export function validMonsterTransfer({srd}) {
    const {destination:p,passengerIds:ids,teleport}=srd
    if (teleport!=="solo" && teleport!=="unicorn") return false
    if (p!=null && (typeof p!=="object" || Array.isArray(p) || !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
        p.elevation!=null && !Number.isFinite(p.elevation) ||
        p.levelId!=null && (typeof p.levelId!=="string" || !p.levelId))) return false
    return ids==null || teleport==="unicorn" && Array.isArray(ids) && ids.length<=3 &&
        ids.every(id=>typeof id==="string" && id.trim()) && new Set(ids).size===ids.length
}

// Match the owner as well as the embedded ID. The same identifier may be
// an unrelated homebrew ability, even on a translated copy of a known NPC.
export function monsterItem(item,owner,source) {
    const id=item.id??item._id
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId
    return item.system?.source?.rules==="2014" && (!ref ||
        ref==="Compendium.dnd5e.monsters.Actor."+owner+".Item."+id ||
        ref==="Compendium.dnd5e.monsters."+owner+".Item."+id ||
        !!source && (ref==="Compendium.dnd5e.monsterfeatures.Item."+source ||
            ref==="Compendium.dnd5e.monsterfeatures."+source))
}

// The installed dragons copy their wing activity from the same embedded
// feature. Pair it with each SRD actor and item, never the translated name.
const wings=new Map([
    ["35Y64PEFFdvQS0ra","KJWOOKbRqafMpKNb"],["3uIursokd3KdZrW3","wrwCK6PkwJMQ6e1g"],
    ["7vswgicsiMfS4ZTS","oKHKm9QeOQCdWI8x"],["GP8JMSDugRxuLOD2","JIdJJzhbgwbd235E"],
    ["M4eX4Mu5IHCr3TMf","iUiQzMwuCHfvZMPB"],["MO382D2sxtAIuUC5","dnubJctJh9euCpmD"],
    ["SNT0JNVSngUTsj4m","bvpVmANGxNgRpcKU"],["VCuG0Z3MrO8kfDU0","EZt1TGEK0zFWLKn8"],
    ["ZyIBOoZZD0nDaO2s","hjyotO2wbcLOvhxW"],["aTITHYYxthuZBPBn","pGuesBrMPVXJKZuN"],
    ["cGM3iVYTtCsYXjzO","BVm93fESzDI3ALm0"],["ckOF3vQrnjFnZIDU","I5ZsIqGdxTsJxGW4"],
    ["geM2F7HvVGhtk3h4","owMrPj4m3vzs55yN"],["gf9QbHdMAfvFtxcv","sNdseIDCIfYFVjrX"],
    ["irz834sqAxRihtSG","HphVvv2raYm2FmQJ"],["pAuiNDr7nvpsW9nG","mkwoBCTLQ2aDhYp6"],
    ["qNdFhY3JOkCfhG3d","r1ngkxvY1jbVMhd6"],["u0FWdplSOMTXGnN1","zSDxMl2fiuqd2N4r"],
    ["vFeFRlF2FOgf2HIL","H9jw4u1UuLiO3nGr"],["zjqjcRWKDMc59Tnx","ZQgu7hPgoqbnKm1m"]
])

export function markLegendaryArea(actor,item,activity,action) {
    if (actor.system?.source?.rules!=="2014" || item.type!=="feat" || item.system?.source?.rules!=="2014" ||
        activity.disabled || activity.type!=="save" || action.type!=="save" || action.actionSlot!=="legendary") return
    const owner=monsterOrigin(actor), id=item.id??item._id, save=activity.id??activity._id
    if (owner==="bfh29vIEoGzI240e" && id==="sXU9KTYnmgi08EQw" && save==="Ro8ltLqMQLl16Qey" &&
        monsterItem(item,owner,"EguIm3u5kkopYwEM") && action.saveAbility==="con" && action.areaSize>0) {
        action.srd={...action.srd,disruptLife:true,magical:true}
        action.range=action.areaSize
    } else if (id && wings.get(owner)===id && save==="4U3711rd7WmlJIhy" && action.saveAbility==="dex" &&
        actor.system.details?.type?.value==="dragon" && action.range>0 &&
        (monsterItem(item,owner) || item._stats?.compendiumSource==="Compendium.dnd5e.monsters.Actor.M4eX4Mu5IHCr3TMf.Item.iUiQzMwuCHfvZMPB")) {
        action.srd={...action.srd,wingAttack:true}
        // The 2014 text grants both damage and prone only on a failed save.
        // The generic activity has a stale 'half' flag. Keep its dice and DC.
        action.tags=action.tags.filter(tag=>tag!=="saveHalf")
        action.conditionPayload={id:"prone",level:1,supported:true,remainingRounds:0,durationRounds:0}
        action.areaSize=action.range
    } else return
    Object.assign(action,{isAoE:true,areaOrigin:"self",aoeShape:"radius",targetCount:20})
}

const specialTraits=new Map([
    ["SSHb3L6BEgIgfo8n",["Hm4o2FgPZsdbXjLq","K5xMZVNv8m2Pw87E","Y2x7ewOSlmprWOD1","utility","berserk","mjn0iMGrjGTOn42w"]],
    ["K5xMZVNv8m2Pw87E",["YOqhbf8WsX0jH9Fu","QOWoa60SwvsQJifN","Y2x7ewOSlmprWOD1","utility","berserk","vEEJei0CNaNbfQ2w"]],
    ...[["saNeJhD61HGgts1B","Hm4o2FgPZsdbXjLq"],["og0rfDmwPObM3ulb","YOqhbf8WsX0jH9Fu"],
        ["yjYIBPfeldB4GfPg","h98AuPfomEPcCibP"],["eIZ74cwM3wnLHNIX","z3gSIXHHWYaHjfBT"]]
        .map(([id,owner])=>[id,[owner,"MFuiImIvLzYA3osc","","","immutableForm",true]]),
    ["hftXBQthz8jMjFTs",["YOqhbf8WsX0jH9Fu","TVPqMOcoLNFBUMyG","KqGcNJprXjCSYI7R","heal","absorb","acid"]],
    ["MjPSsJkOhT9vW4Zf",["Hm4o2FgPZsdbXjLq","KTsFgSQlDetDDm1f","sHJKs30Lu6S4HwKs","heal","absorb","lightning"]],
    ["y2j6GWf1Ur3GRtYI",["h98AuPfomEPcCibP","UH57LTsTGDxl2oS6","LKRYRmwynsrsR4KJ","heal","absorb","fire"]],
    ["Ee9WvQyqy1lRYtuj",["Hm4o2FgPZsdbXjLq","uxFQ3TxO3isW5WKK","fnXr5wvfMuSNczkZ","utility","fireAversion",true]]
])

// The SRD Flesh Golem's Berserk item is copied from the Clay Golem, not
// the generic feature. Only its exact embedded origin is equivalent.
function fleshBerserk(item) {
    return (item.id??item._id)==="SSHb3L6BEgIgfo8n" && item.system?.source?.rules==="2014" &&
        /^Compendium\.dnd5e\.monsters\.(?:Actor\.)?YOqhbf8WsX0jH9Fu\.Item\.K5xMZVNv8m2Pw87E$/.test(
            item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId)
}

export function specialTrait(actor,item) {
    const row=specialTraits.get(item.id??item._id)
    if (!row || actor.system.source?.rules!=="2014" || monsterOrigin(actor)!==row[0] ||
        !monsterItem(item,row[0],row[1]) && !fleshBerserk(item)) return
    if (!row[2]) return {[row[4]]:row[5]}
    const activities=item.system.activities
    const activity=activities?.get?.(row[2]) ?? activities?.[row[2]] ??
        (Array.isArray(activities) && activities.find(a=>(a.id??a._id)===row[2]))
    if (activity && !activity.disabled && activity.type===row[3] && activity.activation?.type==="special")
        return {[row[4]]:row[5]}
}

const monsterActivities=new Map([
    ["lOzkFHeXCdO2FB9X",["qoFEjfrANBdrCP6m","LYjmuZ7QyGDPVBoT","horrifying-visage","save","action",{pulse:true,ability:"wis"},"lBN86BToCJgkakL3"]],
    ["QeobH0xuWk2yWmsb",["CqQ6pXQA5WXZNOm3","SStRaAbx3AgLlBAU","luring-song","save","action",{pulse:true,magical:true,ability:"wis",continueSong:"0tRgUwr7Rj5c7kPm"},"IALpDTyYdDOzmDb5"]],
    ["qzSE2ZiVMLKsWF4F",["g7FSu2oU4YHPgWNA","QwLySmRaYcAPebjO","darkness-aura","utility","action",{monsterField:true,magical:true},"jhAU6pb5GvbjwTX7"]],
    ["JVbj7KABKYi3Z8U3",["kz2fW9xb5CcvXLX4","UmjK0kfobgLTjdOu","fetid-cloud","utility","action",{monsterField:true,fieldSave:"ZwNb6VN8YJEZdHV1"},"XwcFK21aM2BThgSk"]],
    ["K0T5NDyi2n8Yt8Ts",["kVg37NlPcACAzjCT","hiENaqOgCBRB5rlo","kraken-ink","utility","legendary",{monsterField:true,fieldSave:"qfZqaaSpH5AIxvFM"},"bojUXmNOZ2rJVujD"]],
    ["eEVWpD5omMdUkWLu",["6oc29m5uzzzb0pk3","6NlNH6h0uxCCjmPL","vrock-spores","save","action",{pulse:true,ability:"con",spores:"cM4sk9IHslq0iS0v"},"ihWvcWsnfqW2HFlA"]],
    ["RFPDYIhkmBW2B47S",["rUg5JMnKNnZNBAq9","dnd5eactivity000","horror-nimbus","save","action",{pulse:true,ability:"wis",magical:true,nimbus:true},"hu2pgYS1RD7hglvg"]],
    ["EjeLsaCua7yjgxax",["z85EsGS2GVWj46qE","oAMdl1NGqF6BXRQu","guardian-shield","utility","reaction",{support:true},"yHcr3vlkmtInELj2"]],
    ["GOADsI5dGE3ah0Vi",["YOqhbf8WsX0jH9Fu","0LU54uMl4stHZOQd","clay-haste","utility","action",{support:true,magical:true,slam:"vEEJei0CNaNbfQ2w"},"ZIGTG2qhkJ54jEk4"]],
    ["9aTwUWuZQLhMxjcD",["z3gSIXHHWYaHjfBT","o1gVWezg9dluEi5a","stone-golem-slow","save","action",{support:true,magical:true,ability:"wis"},"BDnjS1sQi2pdARh8"]],
    ["FK0ZF8egty0u713z",["D5UqYD1EnTrJaMTO","u349cIbCWlRWoQ0X","leadership","utility","action",{support:true},"cl5sUkAIeJoAG4gh"]],
    ["9LzZrzdWIZpjFIGV",["PVD5wRdyO7iCJPs1","YlbwXUwUD6nJY83h","divine-eminence","utility","bonus",{support:true,magical:true},"lVrnjqBrv90VH96d"]],
    ["7p94WH1WPMhF1ZP9",["f6HaKROPIcBRmSd1","EvjW1JDaQ0XOo3jR","rug-smother","attack","action",{gripStrike:true,smother:true,constrictDC:13,attackMedium:true}]],
    ["KQRvDGowc6ihejLu",["8pX2JhWUpTNNRBVx","lIu1LNYAMT8FLBjR","blinding-spittle","save","action",{spittle:true,ability:"dex"},"0awyZX05OnVLF4k2"]],
    ["bTiw89tDx64zTqDk",["qZyLwdx7lj5d1wfD","V3G7YupPtK1OuiYB","roper-tendril","attack","action",{gripStrike:true,constrictDC:15,tendril:true}]],
    ["iGuyFLbKazqPCcXY",["qZyLwdx7lj5d1wfD","dnd5eactivity000","roper-reel","utility","action",{reel:25},"IwQRhCTgCfAADyt8"]],
    ["fyF8vQbuvkuLKmKf",["qZyLwdx7lj5d1wfD","lkupXc7YCrWoYWM4","roper-multiattack","utility","action",{roper:"mBRjMwEitGrPDm5I"},"EqoLg8T8EHvhJgKE"]],
    ["XUzROtGqVZS61Ofm",["P6qC8jB3pnEH0tIE","BrAr9lF8TvsDoyxu","chuul-tentacles","save","action",{ability:"con",poisonGrip:true},"nKpLMXS9E10TSGhU"]],
    ["c9z4o0fkxq37v8KY",["DDO9lDCDtNHkfShP","MEMqdbvq8fIu4T89","children-of-the-night","summon","action",{magical:true},"dm2G9HupHZbZRvNm"]],
    ["RADMbiPme1Hrfu8E",["ET4PEVEiNJLU4f7c","vNy9KUqUheOdKL27","create-specter","summon","action",{},"SlAF2AE4ZKoUvQql"]],
    ["6PwbK4d0W11LsEkf",["bfh29vIEoGzI240e","kblmZb7jFASyLh6M","legendary-cast","utility","legendary",{legendSpell:"cantrip"}]],
    ["V0O6My4SjXUmirH6",["6wbasdWWqtXeIAyD","dnd5eactivity000","legendary-cast","utility","legendary",{legendSpell:"prepared"},"7HPC39yg8OYshJos"]],
    ["COSA7NBYXiWccqNu",["nEC1BRwM8Lx9hLXW","dnd5eactivity000","legendary-cast","utility","legendary",{legendSpell:"prepared"},"7HPC39yg8OYshJos"]],
    ["Uox2GEp5GMXOOXOc",["bfh29vIEoGzI240e","wmTdXl8uA71bwJeN","frightening-gaze","save","legendary",{ability:"wis",magical:true},"cpnrDGQrqgPlSmwR"]],
    ["iXcyU8grGuxZbkYJ",["lOYt73eaJojBDxAV","fOKbYw2p3tXhOyn2","blinding-gaze","save","legendary",{ability:"con"},"8C6hkMXWLeymmJ5C"]],
    ["o4v4mHxP82HTbIOX",["DDO9lDCDtNHkfShP","Ysznhkr9oI1Omv7o","legendary-move","utility","legendary",{stride:1,freeExit:true}]],
    ["wYuyOwVFLle1u78H",["KCvt4FdOVJbuZ3T0","HNY4MIUjFzcj7q0B","legendary-move","utility","legendary",{stride:0.5}]],
    ["UF0mfYsgI4ay6mzv",["qoFEjfrANBdrCP6m","WcBEt039Ueelll14","ghost-possession","save","action",{ability:"cha"},"NI3FPb5jQsePdlVl"]],
    ["RHezeN7HzNf2oKYP",["DDO9lDCDtNHkfShP","kzseXOAXwSg10knT","vampire-charm","save","action",{control:true,magical:true,ability:"wis"},"ykoo88OJOdfYH7mH"]],
    ["2bFCfFfjRNmhyE8A",["VmdyZDjqAc8vdncY","ZFCUDfqONxiB5KBa","fiend-charm","save","action",{control:true,magical:true,ability:"wis"},"ykoo88OJOdfYH7mH"]],
    ["Wpa7li8EJJJ7W3kA",["shhHtE7b92PefCWB","TgxTvzC6OmS8hIUb","aboleth-enslave","save","action",{control:true,magical:true,ability:"wis"},"gbcy9MyUF06iUC88"]]
])

const oozes=new Map([
    ["jF9rqlnLBWRoCnpK",["NwQpeeaMxAC3fRft","black-pudding"]],
    ["iruCpiLtSuIAoEm6",["xBhG7Dos3tkg9jWz","ochre-jelly"]]
])
function splitPower(actor,item,activities,[owner,profile]) {
    if (actor.system.source?.rules!=="2014" || monsterOrigin(actor)!==owner ||
        !monsterItem(item,owner,"NzHwrEuKnKxZ4NTP")) return {skip:true}
    const uuid="Compendium.dnd5e.monsters.Actor."+owner
    const sizes=[]
    let activity
    for (const [id,size,rank] of [["lnQUX5t8FkfwBXF0","med",2],["Lqw20oXln5ANuHDx","sm",1]]) {
        const a=activities.find(a=>(a.id??a._id)===id)
        if (!a || a.disabled || a.type!=="summon" || a.activation?.type!=="reaction" ||
            !a.creatureSizes?.includes(size) || !a.profiles?.some(p=>p.uuid===uuid && Number(p.count)===2)) continue
        activity??=a
        sizes.push(rank)
    }
    return activity ? {activity,key:"ooze-split",specific:{native:true,split:profile,sizes}} : {skip:true}
}

export function monsterPower(actor,item,activities) {
    if ((item.id??item._id)==="Jwm0r4Us1rwS6XfV" && monsterOrigin(actor)==="f6HaKROPIcBRmSd1") return {skip:true}
    if (specialTraits.has(item.id??item._id) && specialTrait(actor,item)) return {skip:true}
    const ooze=oozes.get(item.id??item._id)
    if (ooze) return splitPower(actor,item,activities,ooze)
    const native=monsterActivities.get(item.id??item._id)
    if (native && monsterOrigin(actor)===native[0]) {
        const [owner,id,key,type,slot,fields,source]=native
        const activity=activities.find(a=>(a.id??a._id)===id)
        if (actor.system.source?.rules!=="2014" || !monsterItem(item,owner,source) ||
            !activity || activity.disabled || activity.type!==type || activity.activation?.type!==slot)
            return {skip:true}
        if (fields.gripStrike && item.type!=="weapon" || !fields.gripStrike && item.type!=="feat") return {skip:true}
        return {activity,key,specific:{native:true,...fields}}
    }
    const pulse=pulseSource(actor,item,activities,monsterOrigin)
    if (pulse) return pulse
    const jump=jumpSources.get(item.id??item._id)
    if (jump) return teleportSource(actor,item,activities,jump)
    const swallow=swallowing.get(item.id??item._id)
    if (swallow) return swallowPower(monsterOrigin(actor),actor,item,activities,swallow)
    const veil=concealment.get(item.id ?? item._id)
    if (veil) return {...concealmentPower(actor,item,activities,veil),
        handled:veil[2]==="consume-life" ? [veil[1],"XXlHnpAClv3SEWrJ"] : [veil[1]]}
    if (item.system?.identifier==="frightful-presence") return presenceSource(actor,item,activities)
    const source=powers.get(item.id ?? item._id)
    if (!source || item.system?.source?.rules!=="2014" || monsterOrigin(actor)!==source[0]) return
    const activity=activities.find(a=>(a.id ?? a._id)===source[1])
    if (source[0]==="iGBdQA3IuKsurcUy" && (actor.system.source?.rules!=="2014" || activity?.disabled ||
        activity?.type!=="utility" || activity.activation?.type!=="action" || !(Number(item.system.uses?.max)>0))) return {skip:true}
    if (!activity || activity.disabled) return source[3]?.inBody || source[3]?.mutualGaze || source[2]==="djinni-whirlwind" ? {skip:true} : undefined
    return {key:source[2],specific:source[3],activity}
}

// Parent, triggering attack, optional bonus attack, prone-only attack.
// The saber-toothed tiger's translated text may still link the ordinary tiger's claw.
const charges=new Map([
    ["slVyUWagsSZ5CXSh",["55PkbskG5iBZGrgR","05Vs3AiPgtQkX84S",null,"FneLrX10GhkE2o4E"]],
    ["3lFDjIui9laz2qgt",["AijNdqMurWxDxUSl","t4bERcqBVDvjJ2gx","c7iYo6g3A6DP8V4w"]],
    ["wklAUVakX97y0z2S",["FayqbnjBMszO6Pat","7GCnVtakQo6iZyn7","YypXtXEL61FqWYOP"]],
    ["iWDQPwdffkW06c2Y",["G9PENY6nw0xRxCJW","ORrGdhTLKLTKK3BH"]],
    ["4LYRJH02EsSnZUNc",["MiYRAIHwm9It1in8","S7i3GTdoo6tyc2wL","Hx541foatcQiMSZj","Hx541foatcQiMSZj"]],
    ["vVxV62ZM3EEkz4KX",["SBCe2BSa6opTS5M4","uFv78t6CwySS1gio"]],
    ["1ArcmRCn5G0t6sOo",["SsuCaF2fIEoDdFA3","zHwaxxXcDz8AE8Bj"]],
    ["1KyNbDtLLrcA5lj0",["T1xZTDCGuvMBSq8d","7MiLYgDyM2Rm3nEb","7MiLYgDyM2Rm3nEb"]],
    ["MB7KUNGnxz6mw1J5",["c9XDGsTJRy9HUaxQ","tTZCmbeeSHXXFZGJ"]],
    ["4jztSrWQNxc4q55u",["e5IQxSJO7ySEDdSH","h5lGnMKW65NWIi2W","6UWSefP0BqnmYwAz","6UWSefP0BqnmYwAz"]],
    ["xSzDPptifNbKyf5N",["hQt3qIahnB1Odb40","epOt7fzXcBz9Hf0i",null,"jDA6wujGF6L3tPBM"]],
    ["3jkeGG7QcQI0bi6W",["hjhERRzafCiFFVLA","CHIayoaCAZj0GBkM","gKj1TlVfDhLp5WIk"]],
    ["AxlrZ7HMHoj6zgo5",["jLPhaBnMtAbB5dp1","r6mBkCtL5j6Y6sBr","ZHBbc5K4n6sU17rC","ZHBbc5K4n6sU17rC"]],
    ["TSmET06nE61H6HC2",["lZR4lhNmYSf89s4Q","ypnf9maxKh66ucMe"]],
    ["ZL9z3WPrZFreDTuY",["rjqk7ToMD8sGr3n4","t8cKnWGtgVCfhW5v"]],
    ["9Ayx6ARdliy8D5lj",["tYYoifu9teGLetVI","I9zJprscDFYpwwJR","npiswgaiGzupcEmw"]],
    ["fmILoB0arLdodNGB",["y8sRU8Ks2lcrGsaf","I3ioyE4CVHPLGGy7"]]
])

export function chargeSource(actor,item) {
    const id=item.id ?? item._id
    const row=charges.get(id)
    if (!row || monsterOrigin(actor)!==row[0]) return
    const [,hit,bonus,proneOnly]=row
    return {id,hit,bonus,proneOnly}
}

// Source checks do not depend on a translated display name, current locale
// or the identifier of a world copy.
const passives=new Map(passiveIds.map(row=>[row[0]+row[1],row]))
export function passiveSource(actor,item) {
    if (item.system?.source?.rules!=="2014") return
    const id=item.id ?? item._id
    if (typeof id!=="string" || id.length!==16) return
    return passives.get(monsterOrigin(actor)+id)
}

const touches=new Map([
    ["th3hfRWQ3PT9f3Gs",["8MD1vRBTcgSXXk3u","YskO6RC8JaTt3EqY","OuZcepCj3KXR6GNq"]],
    ["fdt2FIirmBRCpRBm",["8SMQl75HLjhuSeau","8AVbNMC2R4WCRU2P","dFEUCLc4Cmb2DETC"]]
])
export function fieryTouch(actor,item,activities) {
    const pair=touches.get(item.id ?? item._id)
    if (!pair || item.system?.source?.rules!=="2014" || monsterOrigin(actor)!==pair[0]) return
    const burn=activities.find(a=>(a.id ?? a._id)===pair[2] && a.type==="damage" && !a.disabled)
    if (burn) return {hit:pair[1],burn}
}

const sunlightTraits=new Map([
    ["utDSjYtAdPyR8rKZ","1OQbxoZI5BtlB2ME"],
    ["Up2YzkDn0uBKQj6K","1vaBSMUfOy6JPJ14"],
    ["lerO3O0PsIcIBxDq","5ngbctIMeEnuC1p1"],
    ["6ptySzeP45liCkZe","ET4PEVEiNJLU4f7c"],
    ["3WwJUKXEtMQkARMv","PuPo4H4Dcxigf0fY"],
    ["x0kH7E7cx85DTWOh","QGcQYZbVl4bWzi4E"],
    ["b3DMmZTTUvs2c2qK","iGBdQA3IuKsurcUy"],
    ["6fVu7XdsLkwtzHrs","rbyp54px2D0ql4QK"]
])
export function sunlightTrait(actor,item) {
    const source=sunlightTraits.get(item.id ?? item._id)
    return source && actor.system.source?.rules==="2014" && monsterOrigin(actor)===source
}

// Detect shares the adult black dragon's check. Only the original embedded
// copy has no parent reference. Match both its owner and its document id.
const detectOwners=new Map([
    ["WgUegZGipkJq5dgj","35Y64PEFFdvQS0ra"],
    ["YCXSWL2hnjYZ1MQP","3uIursokd3KdZrW3"],
    ["U9WqW9QBVAUjz5ii","7vswgicsiMfS4ZTS"],
    ["9ot6ZkIpu8tbxeOW","GP8JMSDugRxuLOD2"],
    ["RnqMV5Ur5n9S3wIt","M4eX4Mu5IHCr3TMf"],
    ["DyLYgvIioxP7vk3a","MO382D2sxtAIuUC5"],
    ["3gjBmbGioIalgW1i","SNT0JNVSngUTsj4m"],
    ["nl3TSPaAwBq3HY7J","VCuG0Z3MrO8kfDU0"],
    ["YDvB5ipqtHrFiCgc","ZyIBOoZZD0nDaO2s"],
    ["nCeKL8yoB4CR1Enc","aTITHYYxthuZBPBn"],
    ["mkWSsQbEzK9uK5OI","cGM3iVYTtCsYXjzO"],
    ["ly0rceQFqZCbZTZH","ckOF3vQrnjFnZIDU"],
    ["rIVKpPu8DgBY0UND","geM2F7HvVGhtk3h4"],
    ["GMOVbnqJ2kl00H9C","gf9QbHdMAfvFtxcv"],
    ["pqagd5goSTbjBWsm","irz834sqAxRihtSG"],
    ["7rEcQDwSZg8VJq8u","pAuiNDr7nvpsW9nG"],
    ["JXvdKNPRIfGOuCft","qNdFhY3JOkCfhG3d"],
    ["BGvTL3Cf8gOmWlHX","shhHtE7b92PefCWB"],
    ["A1WQMCZWph8N0Scn","u0FWdplSOMTXGnN1"],
    ["2lNyRKaXxiaVtDb8","vFeFRlF2FOgf2HIL"],
    ["7781gKbWcPVddYQw","zjqjcRWKDMc59Tnx"]
])
export function legendaryDetect(actor,item,activities) {
    const s=item.system, id=item.id ?? item._id
    if (s?.identifier!=="detect" || s.type?.value!=="monster" || s.source?.rules!=="2014" ||
        actor.system?.source?.rules!=="2014" || !detectOwners.has(id) || detectOwners.get(id)!==monsterOrigin(actor)) return false
    const origin=item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId
    if (id==="RnqMV5Ur5n9S3wIt" ? origin : origin!=="Compendium.dnd5e.monsters.Actor.M4eX4Mu5IHCr3TMf.Item.RnqMV5Ur5n9S3wIt") return false
    const [a]=activities
    if (activities.length!==1 || (a.id ?? a._id)!=="efOEi8J50goW5M9v" || a.disabled || a.type!=="check" ||
        a.activation?.type!=="legendary" || +a.activation.value!==1 || a.activation.condition ||
        s.uses?.max || a.uses?.max || a.consumption?.targets?.length || a.check?.bonus ||
        a.check?.ability && a.check.ability!=="wis") return false
    const skills=a.check?.associated
    return (skills?.size ?? skills?.length)===1 && (skills.has?.("prc") ?? skills.includes?.("prc"))===true
}

const drains=new Map([
    ["uqHuj7Pjf2sjny21",["DDO9lDCDtNHkfShP",null,"FGQogOc79BXur5xb","bite"]],
    ["pW4iNTQphTJ3litv",["DDO9lDCDtNHkfShP","WdpSeGqhZpptz37y","7e7JMHdQoduWIiuN","bite"]],
    ["eb0O9cQ8N6lovLyI",["VmdyZDjqAc8vdncY","iq0J225DCbHYU2hU","hczxJO21CcoyyyO7","kiss"]],
    ["SCTJPlV2KrhVflgI",["shhHtE7b92PefCWB","OejKD6LitlURecxp","BLAfoRFqdsLvNZmm","psychic"]]
])
export function linkMonsterDrain(actor,item,activity,action) {
    const row=drains.get(action.sourceId)
    if (!row || !action.executable || actor.system?.source?.rules!=="2014" || monsterOrigin(actor)!==row[0]) return
    const [owner,source,id,drain]=row
    if ((activity.id??activity._id)!==id || !monsterItem(item,owner,source) ||
        activity.disabled || activity.activation?.type!==action.actionSlot) return
    action.srd={...action.srd,drain}
    if (drain==="psychic") {
        // The activity refers to the same pool as its legendary activation.
        const budget=action.costs.find(c=>c.key==="attribute:resources.legact.value")
        if (budget && !budget.error && budget.cost===action.legendaryCost)
            action.costs=action.costs.filter(c=>c!==budget)
    }
}
