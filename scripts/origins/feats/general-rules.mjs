import {feature as f,choice,spell} from "../fields.mjs"
import {effect as e,emblems,one,pb,alternatives,elementChoices,elements} from "./helpers.mjs"

const anatomyTypes={aberration:"Аберрации",beast:"Звери",dragon:"Драконы",elemental:"Элементали",fey:"Феи",
    fiend:"Исчадия",giant:"Великаны",monstrosity:"Монстры",plant:"Растения",humanoid:"Гуманоиды"}
const anatomy=["type1","type2"].map((id,i)=>({...choice(id,"Тип существ · "+(i+1),
    Object.entries(anatomyTypes).map(([kind,name])=>f(kind,name,e("anatomy",{kind})))),
    shared:"anatomy",...i && {distinctFrom:"type1"}}))

const initiation=(id,title,ids)=>[id,title,{spellChoices:[{level:0,classes:["wizard"]},{level:1,ids},{level:1,ids}]}]
const gift=(id,at=1)=>spell(id,"choose",at,1,{slots:true})
const spellsFor=(id,name,grants,schools=[],classes=[])=>{
    const option=key=>spell(key,"choose",1,1,{slots:true,boost:[11,17]})
    const [first,...rest]=grants
    return f(id,name,{...(rest.length?{choices:[choice("fixed","Заклинание сущности",grants.map(([key,label])=>f(key,label,{spells:[option(key)]})))]}:
        {spells:first.map(option)}),...(schools.length||classes.length?{spellChoice:{schools,classes,level:1,boost:[11,17]}}:{})})
}
export const weaveSources=[
    spellsFor("earth","Земля",[["earthbind","maximilians-earthen-grasp"]],["con","trs"]),
    spellsFor("water","Вода",[["tidal-wave"]]),
    spellsFor("fire","Огонь",[["scorching-ray","Палящий луч"],["flaming-sphere","Пылающий шар"],["aganazzars-scorcher","Пекло Аганаззара"]],["con","evo"]),
    spellsFor("air","Воздух",[["gust-of-wind","Порыв ветра"],["warding-wind","Защитный ветер"]],["con","trs"]),
    spellsFor("nature","Природа",[["wither-and-bloom"]],[],["druid","ranger"]),
    spellsFor("astral","Астрал",[["augury"]],["evo","trs"]),
    spellsFor("limbo","Лимбо",[["alter-self"]],["con","trs"]),
    spellsFor("mechanus","Механус",[["hold-person"]],["abj","trs"]),
    spellsFor("far","Дальний предел",[["detect-thoughts","Обнаружение мыслей"],["suggestion","Внушение"],
        ["mind-spike","Пронзание разума"],["tashas-mind-whip","Психическая плеть Таши"]],["div","con"]),
    spellsFor("fiend","Исчадие",[["gift-of-gab"]],[],["warlock"]),
    spellsFor("celestial","Небожитель",[["spiritual-weapon"]],[],["cleric","paladin"]),
    spellsFor("shadow","Тень",[["invisibility"]],["ill","nec"]),
    spellsFor("fey","Фея",[["misty-step"]],["div","enc"])
]
const colors=[["acid","Кислота"],["fire","Огонь"],["lightning","Электричество"],["cold","Холод"],["poison","Яд"]]
const physical=["piercing","bludgeoning","slashing"]
const eyeNames={amethyst:"Аметист",ruby:"Рубин",sapphire:"Сапфир",topaz:"Топаз",emerald:"Изумруд",diamond:"Алмаз"}
const awakened=gem=>({key:"gem-eyes",gem,uses:1,recovery:"sr"})
const eye=(gem,fields={})=>f(gem,eyeNames[gem],{...fields,effects:[awakened(gem)]})
const studied=(gem,names,spells)=>{
    const all=Object.keys(names)
    return all.map(exclude=>{
        const skills=all.filter(x=>x!==exclude)
        return f([gem,...skills].join("-"),eyeNames[gem]+" · "+skills.map(k=>names[k]).join(", "),
            {skills,...spells && {spells},effects:[gem==="amethyst"?{...awakened(gem),skills}:{key:"gem-eyes",gem,skills}]})
    })
}
const gems=choice("gem","Самоцветные глаза",[
    eye("ruby"),eye("topaz",{senseBonus:{darkvision:30}}),
    f("diamond",eyeNames.diamond,{effects:[{key:"absorb",amount:2},awakened("diamond")]}),
    ...studied("amethyst",{arc:"Магия",nat:"Природа",his:"История"}),
    f("sapphire",eyeNames.sapphire,{spells:[spell("detect-thoughts","choose",1,1,{recovery:"sr"})],
        ...e("gem-eyes",{gem:"sapphire"}),note:"Обнаружение мыслей доступно во время пробуждения сапфира"}),
    ...studied("emerald",{dec:"Обман",per:"Убеждение",prf:"Выступление"},[spell("identify","choose")])
])
const combined=[...emblems,["rally","Воодушевление"],["defend","Защита"],["resist","Сопротивление"]]
    .map(([mode,name])=>f(mode,name,e("advanced-banner",{mode,...mode==="rally"&&{uses:1,recovery:"sr"}})))
export const generalRules={
    642:e("cancel-crit",{uses:"con",recovery:"lr",unarmored:true}),649:e("analyze"),656:e("archive-spell"),
    663:e("branch-infection"),671:{effects:[{key:"initiative",bonus:"pb"},{key:"alert",preventSurprise:true}]},
    677:e("war-caster"),684:e("battle-cry",{uses:1,recovery:"10m"}),692:{spellChoice:{classes:["cleric"],level:0}},
    708:e("deception"),717:e("tame",{range:60}),726:alternatives("speech","Десятиминутная речь перед боем",[
        ["no","Без подготовки",{}],["yes","Воодушевить группу",e("inspire-prep",{amount:"level+cha",...pb,minutes:10})]]),
    733:e("recover-dice"),740:e("curse-carving"),747:e("strong-shove",{margin:5}),
    755:e("defensive-stance",{cap:5,ability:"str"}),760:e("gem-spell"),
    769:{spells:[gift("cure-wounds")],...e("wings-guard",{range:5,amount:"pb",...pb})},
    774:e("telekinetic-reprisal",{range:10,save:"str",damage:"force",formula:"2d8",distance:10,...pb}),
    779:{...elementChoices("color","Цветная инфузия",colors,damage=>e("chromatic-infusion",{damage,formula:"1d4",...one,pool:"infusion",activity:"genChromaticInf1",title:"Цветная инфузия",slot:"bonus"})),
        ...e("chromatic-reaction",{types:colors.map(([key])=>key),...pb})},
    784:e("savage-attacker"),787:e("wild-brawler",pb),795:e("gladiator"),802:{...e("turrets",{uses:"pb",recovery:"manual"}),
        ...alternatives("stock","Подготовлено обычных турелей · по 20 зм, не больше БМ",
            Array.from({length:7},(_,n)=>["count-"+n,n?n+" · оплачено "+(20*n)+" зм":"Нет оплаченных деталей",
                e("paid-turrets",{count:n})]))},
    810:e("crime-leader"),819:{effects:[{key:"stabilize-heal",amount:1},{key:"battle-medicine"}]},
    825:{spells:[spell("hunters-mark","wis",1,1,{slots:true})],effects:[{key:"tracker"}]},832:e("fast-reload"),
    839:elementChoices("element","Избранный урон",[...elements,["radiant","Излучение"],["necrotic","Некротическая энергия"],
        ["psychic","Психическая энергия"],["force","Чистая сила"]],damage=>e("element-master",{damage,...pb,pool:"element-master"})),
    879:e("firearm-master"),886:e("roll-away",{uses:"dex",recovery:"lr"}),891:alternatives("hex","Характеристика Сглаза",
        [["auto","По цели"],["str","Сила"],["dex","Ловкость"],["con","Телосложение"],["int","Интеллект"],["wis","Мудрость"],["cha","Харизма"]]
            .map(([stat,name])=>[stat,name,e("hex-master",{stat})])),
    920:e("medium-armor",{maxDex:3}),927:e("absorb",{armor:"heavy",damage:physical,amount:"pb"}),
    933:{effects:[{key:"spell-sniper",...pb},{key:"reduce-cover",steps:1,spells:true}]},
    940:e("charger",{distance:15}),946:e("summon-boost",{hp:"2level",magical:true}),955:e("grapple-bonus"),
    963:e("quick-dose"),972:{choices:[choice("emblem","Первая эмблема",combined),
        {...choice("second","Вторая эмблема",combined),distinctFrom:"emblem"}]},986:e("mounted-assist",pb),
    993:{choices:[choice("entity","Сущность",weaveSources)]},
    1043:{tools:["pois"],...e("poisoner",{convertAt:10})},1049:e("push-voice",{ability:"class"}),
    1057:e("mobile",{bonus:10,allAttacks:true}),1063:e("weak-spot",{range:60}),1069:e("commander"),
    1078:alternatives("faction","Луна",[
        initiation("white","Белая луна",["comprehend-languages","detect-evil-and-good","protection-from-evil-and-good","shield"]),
        initiation("red","Красная луна",["color-spray","disguise-self","feather-fall","longstrider"]),
        initiation("black","Чёрная луна",["dissonant-whispers","false-life","hex","ray-of-sickness"])]),
    1095:e("skulker"),1103:e("aim",{criticalRange:2}),1110:{choices:[gems]},1137:e("special-ammo"),
    1221:elementChoices("element","Стихийный адепт",elements,damage=>e("elemental-adept",{damage,min:3})),
    1228:e("swift-action",{cost:10}),1234:{spells:[spell("mage-hand","choose")],...e("telekinetic-push")},
    1242:e("dark-alchemy"),1251:e("hamstring"),1257:e("mage-slayer",one),1263:e("close-defense",{range:10,bonus:1}),
    1268:{saveChosenAbility:true},1273:e("mass-threat",{uses:"pb",ability:"class"}),1279:{upgradeTools:["cook"],...alternatives("treats","Сладости приготовлены в последние 8 часов",[
        ["no","Без подготовки",{}],["yes","Раздать группе перед боем",e("chef",pb)]])},
    1286:{choices:anatomy},1294:e("flank-expert",{uses:"dex",recovery:"lr"}),1300:e("living-command",{distance:10,ability:"cha",cooldown:10}),
    1308:{implantBonus:1}
}
