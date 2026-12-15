import {feature as f, rule as r, choice, variant, flexible, sizeChoice, spell, natural, skillChoice} from "../fields.mjs"
import {respiration,amphibious,sight,dark,langs,fly,poison,sunlight,fey,brute,perception,deft,claws,shift,spellChoice,
    dragonmark,gith,goblin,bugbear,goliath,aasimar} from "./shared.mjs"

const small={size:"sm",speed:{walk:25}}
const sleep=r("no-sleep","Невосприимчивость к магическому сну")
const controls=conditions=>r("mental-discipline","Устойчивость",{conditions})
const animals=f("small-animals","Общение с маленькими зверями")
// Slots have separate level gates and must retain distinct reference paths.
const enhancements=()=>[
    f("glide","Мантия ската",{effects:[{key:"glide"}]}),
    f("climb","Проворный скалолаз",{speed:{climb:30}}),
    f("swim","Подводная адаптация",{speed:{swim:30},...respiration("amphibious")})]
const gnome={...small,...langs("gnomish"),...sight,asi:{int:2},
    features:[r("gnome-cunning","Гномья хитрость")],choices:[variant([
        f("forest","Лесной гном",{asi:{dex:1},spells:[spell("minor-illusion","int")],features:[animals]}),
        f("rock","Скальный гном",{asi:{con:1},features:[f("history","Ремесленные знания"),f("tinker","Жестянщик",{tools:["tinker"]})]}),
        f("deep","Глубинный гном · POA",{asi:{dex:1},...dark,languages:["undercommon"],features:[r("stone-camouflage","Каменный камуфляж")]}),
        dragonmark("scribe","Метка письма","int",["his","calligrapher"],[["message",1,0],["comprehend-languages"],["magic-mouth",3]],
            "comprehend-languages illusory-script animal-messenger silence sending tongues arcane-eye confusion dream",{asi:{cha:1}})
    ])]}
const dwarf={...sight,...langs("dwarvish"),speed:{walk:25},asi:{con:2},weapons:["battleaxe","handaxe","lighthammer","warhammer"],
    toolChoice:{count:1,pool:["smith","brewer","mason"]},
    features:[poison,r("armor-speed","Скорость в тяжёлых доспехах"),f("stonecunning","Знание камня")],
    choices:[variant([
        f("mountain","Горный дварф",{asi:{str:2},armor:["lgt","med"]}),
        f("hill","Холмовой дварф",{asi:{wis:1},features:[f("tough","Дварфийская выдержка",{hpPerLevel:1})]}),
        f("duergar","Дуэргар · MTF",{...dark,asi:{str:1},languages:["undercommon"],
            features:[sunlight,controls(["charmed","paralyzed"]),r("illusion-save","Устойчивость к иллюзиям")],
            spells:[spell("enlarge-reduce","int",3,1,{mode:"enlarge",self:true,noSun:true}),spell("invisibility","int",5,1,{self:true,noSun:true})]}),
        dragonmark("warding","Метка опеки","int",["inv","thief"],[["alarm"],["mage-armor"],["arcane-lock",3]],
            "alarm armor-of-agathys arcane-lock knock glyph-of-warding magic-circle secret-chest faithful-hound antilife-shell",{asi:{int:1}})
    ])]}

export const classic={
    50:{asi:{dex:2,wis:1},speed:{walk:25},...langs("aarakocra","auran"),features:[fly(50),claws(4)]},
    51:{asi:{cha:2},...langs("celestial"),...aasimar()},
    52:{size:"sm",type:"construct",naturalAC:{base:13,ability:"dex"},toolChoice:2,choices:[flexible()],
        features:[poison,controls(["paralyzed"]),r("precision-die","Создан для успеха",{die:4,uses:"pb",recovery:"lr"}),
            f("rest","Отдых стража"),r("healing-machine","Лечащая машина")]},
    53:{...sight,features:[fey,perception,shift("star","Звёздный шаг"),f("astral-trance","Астральный транс",{skillChoice:skillChoice(),toolChoice:1})],
        choices:[flexible(),spellChoice("fire","Астральное пламя",[["sacred-flame","Священное пламя"],["light","Свет"],["dancing-lights","Пляшущие огоньки"]])]},
    54:{...sight,...langs("goblin"),asi:{str:2,dex:1},features:bugbear(),choices:[variant([f("vgm","Багбир · VGM"),f("rlw","Багбир · ERLW")])]},
    55:{asi:{int:2,wis:1},...langs("vedalken"),languageChoice:1,toolChoice:1,
        skillChoice:skillChoice(1,["arc","his","inv","med","prf","slt"]),
        features:[r("save-advantage","Бесстрастие ведалкенов",{abilities:["int","wis","cha"]}),
            r("expertise-die","Неустанная скрупулёзность",{die:4,selected:true}),f("breathing","Частично амфибия",respiration("skin",600))]},
    56:{size:"sm",asi:{cha:2,con:1},...langs("goblin"),languageChoice:1,skills:["per"],
        features:[f("growth","Рост",{size:"med",at:5}),f("blood","Чёрная исцеляющая кровь"),f("mind","Ограниченная телепатия"),
            r("save-advantage","Телепатическая проницательность",{abilities:["wis","cha"]})]},
    57:{...sight,asi:{con:2},flex:[1],choices:[
        choice("language","Язык",[f("elf","Эльфийский",{languages:["elvish"]}),f("ved","Ведалкенский",{languages:["vedalken"]})]),
        choice("enhance","Животное усиление",enhancements()),
        {...choice("next","Животное усиление · ур. 5",[...enhancements(),
            f("grasp","Хватательные придатки",{features:[natural("tentacle","Придатки",6,"bludgeoning",{grapple:true})]}),
            r("carapace","Панцирь",{bonus:1,except:["heavy"]}),
            r("acid-spit","Кислотный плевок",{uses:"con",recovery:"lr",ability:"con",save:"dex",range:30})],5),distinctFrom:"enhance"}]},
    58:{...langs("gith"),asi:{int:1},choices:[variant([f("zerai","Гитцерай",gith(true)),f("yanki","Гитъянки",gith(false))])]},
    59:{choices:[flexible()],weapons:["pistol","musket"],speed:{walk:30,swim:30},features:[brute,
        r("astral-spark","Астральная искра",{uses:"pb",amount:"pb",oncePerTurn:true,recovery:"lr"}),
        r("firearm-training","Владение огнестрельным оружием"),
        r("strength-advantage","Сила бегемота")]},
    60:gnome,
    61:{...sight,...langs("goblin"),size:"sm",asi:{dex:2,con:1},features:goblin(),choices:[variant([
        f("vgm","Гоблин · VGM"),f("rlw","Гоблин · RLW"),f("ggr","Гоблин · GGR"),
        f("dankwood","Гоблин Данквуда · AM",{replaceASI:true,asi:{dex:2,wis:1},removeFeatures:["fury-small"],features:[animals]})
    ])]},
    62:{...langs("giant"),asi:{str:2,con:1},...goliath()},
    63:{size:"sm",speed:{walk:25,climb:25},languages:["grung"],asi:{dex:2,con:1},skills:["prc"],
        immune:["poison"],conditions:["poisoned"],features:[amphibious,
            r("poison-skin","Ядовитая кожа",{dc:12,damage:"2d4"}),r("jump","Прыжок с места",{distance:25}),f("water","Зависимость от воды")]},
    64:dwarf,
    65:{...langs("primordial"),asi:{con:2},choices:[variant([
        f("air","Дженази воздуха",{asi:{dex:1},spells:[spell("levitate","con",1,1)],features:[f("breath","Бесконечное дыхание",respiration("endless"))]}),
        f("earth","Дженази земли",{asi:{str:1},spells:[spell("pass-without-trace","con",1,1)],features:[r("earth-walk","Хождение по земле",{ground:["earth","stone"]})]}),
        f("fire","Дженази огня",{asi:{int:1},...sight,resist:["fire"],spells:[spell("produce-flame","con"),spell("burning-hands","con",3,1,{level:1})]}),
        f("water","Дженази воды",{asi:{wis:1},speed:{swim:30},...respiration("amphibious"),resist:["acid"],spells:[spell("shape-water","con"),spell("create-or-destroy-water","con",3,1)]})
    ])]}
}
