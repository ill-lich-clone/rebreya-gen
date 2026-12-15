// SRD 2014 rules. Only an explicit entry here can create a new combat action.
// A "partial" rule still carries out its defined steps and reports the missing part.
import {grantSpellRule} from "../origins/additional-spells.mjs"
import { srdSources } from "./sources.mjs"
import {itemSummons} from "./summon-item-sources.mjs"
import { spaceRules } from "./space-rules.mjs"

const byId = new Map(srdSources.map(row => [row.id, row]))
const rules = new Map()
function register(keys, status, reason, rule = {}) {
    for (const key of keys.split(/\s+/)) {
        if (rules.has(key)) throw new Error("Duplicate SRD rule " + key)
        rules.set(key, Object.freeze({ ...rule, status, reason }))
    }
}
function active(keys, family, range, score, data = {}, missing = "") {
    const note = missing || data.summary || familyLabels[family]
    register(keys, missing ? "partial" : "active", note, { family, range, score, ...data })
}
const familyLabels = {
    attack: "Бросок атаки и урон", save: "Спасбросок и урон", missiles: "Дротики и реакция защиты",
    condition: "Состояние и повторные спасброски", heal: "Восстановление хитов", cure: "Снятие состояний",
    buff: "Временное усиление", zone: "Область действия", dispel: "Прерывание магии",
    reaction: "Реакция", power: "Порог текущих хитов", strike: "Дополнительные атаки",
    form: "Замена характеристик", summon: "Призыв", pulse: "Повторная атака",
    channel: "Божественный канал", pool: "Общий запас хитов", teleport: "Перемещение",
    monster: "Способность чудовища",
    control: "Ограничение действий", space: "Действие в пределах сцены", special: "Особые боевые условия"
}
for (const [key, data] of Object.entries(spaceRules)) {
    if (data.gap) register(key, "gap", data.gap)
    else if (data.noncombat) register(key, "noncombat", data.noncombat)
    else active(key, "space", data.range, data.score, data, data.missing)
}

register("wish", "excluded", "По выбору мастера заклинание исключено из симуляции")
register("divine-intervention", "excluded", "Результат вмешательства определяет мастер")
register("bless haste greater-invisibility hunters-mark misty-step shield-of-faith shield", "engine", "Эффект обрабатывает основной симулятор")
register("rage reckless-attack relentless-rage divine-smite aura-of-protection extra-attack", "engine", "Действующее правило симулятора Ребреи")
register("ability-score-improvement additional-fighting-style additional-magical-secrets arcane-tradition bard-college bonus-cantrip bonus-proficiencies bonus-proficiency circle-spells defensive-tactics divine-domain dragon-ancestor druid-circle eldritch-invocations expanded-spell-list expertise fighting-style hunters-prey magical-secrets martial-archetype metamagic monastic-tradition multiattack otherworldly-patron pact-boon pact-of-the-tome primal-path ranger-archetype roguish-archetype sacred-oath sorcerous-origins superior-hunters-defense", "choice", "Выбор при развитии персонажа")
register("pact-magic spellcasting", "choice", "Список заклинаний и доступные ячейки берутся из подготовленного персонажа")
register("alarm arcane-lock astral-projection awaken clone contingency create-undead fabricate forbiddance geas guards-and-wards hallow hallucinatory-terrain heroes-feast imprisonment magic-circle magnificent-mansion mirage-arcane move-earth phantom-steed planar-ally planar-binding prayer-of-healing private-sanctum raise-dead reincarnate resurrection scrying sequester simulacrum symbol teleportation-circle tiny-hut true-resurrection wind-walk", "noncombat", "Длительная подготовка, не разыгрывается как одно действие в бою")
register("animal-messenger arcane-eye arcanists-magic-aura augury clairvoyance commune commune-with-nature comprehend-languages contact-other-plane detect-magic detect-poison-and-disease detect-thoughts disguise-self divination dream find-traps identify illusory-script legend-lore locate-animals-or-plants locate-creature locate-object magic-mouth message seeming sending speak-with-animals speak-with-dead telepathic-bond tongues zone-of-truth", "noncombat", "Сведения, общение или маскировка на листе персонажа")
register("create-food-and-water creation find-the-path floating-disk gentle-repose instant-summons knock nondetection purify-food-and-drink secret-chest", "noncombat", "Путешествие, предметы или подготовка вне сражения")
register("arcane-recovery beast-speech beguiling-influence book-of-ancient-secrets druidic eldritch-master eldritch-sight evocation-savant eyes-of-the-rune-keeper font-of-inspiration gaze-of-two-minds hide-in-plain-sight mask-of-many-faces natural-recovery primeval-awareness song-of-rest sorcerous-restoration thieves-cant timeless-body tongue-of-the-sun-and-moon visions-of-distant-realms voice-of-the-chain-master whispers-of-the-grave", "noncombat", "Отдых, общение, изучение или подготовка вне боя")

active("magic-missile", "missiles", 120, 11, { dice: "1d4+1", damage: "force" })
for (const [key, range, dice, damage, score, note] of [
    ["eldritch-blast", 120, "1d10", "force", 6],
    ["fire-bolt", 120, "1d10", "fire", 6],
    ["inflict-wounds", 5, "3d10", "necrotic", 16],
    ["guiding-bolt", 120, "4d6", "radiant", 15],
    ["chill-touch", 120, "1d8", "necrotic", 5],
    ["ray-of-frost", 60, "1d8", "cold", 5],
    ["shocking-grasp", 5, "1d8", "lightning", 5],
    ["scorching-ray", 120, "2d6", "fire", 21],
    ["produce-flame", 30, "1d8", "fire", 5],
    ["acid-arrow", 90, "4d4", "acid", 15],
    ["vampiric-touch", 5, "3d6", "necrotic", 15],
    ["flame-blade", 5, "3d6", "fire", 12],
    ["spiritual-weapon", 60, "1d8+MOD", "force", 10],
    ["arcane-sword", 60, "3d10", "force", 17],
    ["arcane-hand", 120, "4d8", "force", 18]
]) {
    const repeat = ["vampiric-touch", "flame-blade", "spiritual-weapon", "arcane-sword", "arcane-hand"].includes(key)
    const bonus = ["spiritual-weapon", "flame-blade"].includes(key)
    active(key, "attack", range, score, {
        rounds: key==="produce-flame" ? 100 : repeat ? (key === "flame-blade" ? 100 : 10) : undefined,
        dice, damage, repeat, slot: bonus ? "bonus" : "action", concentration: repeat && key !== "spiritual-weapon"
    }, note)
}

for (const [key, ability, range, dice, damage, size, shape, note] of [
    ["acid-splash", "dex", 60, "1d6", "acid"],
    ["poison-spray", "con", 10, "1d12", "poison"],
    ["sacred-flame", "dex", 60, "1d8", "radiant"],
    ["vicious-mockery", "wis", 60, "1d4", "psychic"],
    ["burning-hands", "dex", 15, "3d6", "fire", 15, "cone"],
    ["thunderwave", "con", 15, "2d8", "thunder", 15, "cube"],
    ["shatter", "con", 60, "3d8", "thunder", 10, "sphere"],
    ["fireball", "dex", 150, "8d6", "fire", 20, "sphere"],
    ["lightning-bolt", "dex", 100, "8d6", "lightning", 100, "line"],
    ["blight", "con", 30, "8d8", "necrotic"],
    ["ice-storm", "dex", 300, "2d8", "bludgeoning", 20, "cylinder"],
    ["cone-of-cold", "con", 60, "8d8", "cold", 60, "cone"],
    ["flame-strike", "dex", 60, "4d6", "fire", 10, "cylinder"],
    ["chain-lightning", "dex", 150, "10d8", "lightning"],
    ["circle-of-death", "con", 150, "8d6", "necrotic", 60, "sphere"],
    ["freezing-sphere", "con", 300, "10d6", "cold", 60, "sphere", "Мгновенный взрыв без создания снаряда и заморозки воды"],
    ["disintegrate", "dex", 60, "10d6+40", "force"],
    ["harm", "con", 60, "14d6", "necrotic", 0, ""],
    ["sunburst", "con", 150, "12d6", "radiant", 60, "sphere"],
    ["finger-of-death", "con", 60, "7d8+30", "necrotic", 0, ""],
    ["fire-storm", "dex", 150, "7d10", "fire", 10, "cube"],
    ["meteor-swarm", "dex", 5280, "20d6", "bludgeoning", 40, "sphere"],
    ["sunbeam", "con", 60, "6d8", "radiant", 60, "line"],
    ["call-lightning", "dex", 120, "3d10", "lightning", 5, "sphere"],
    ["befuddlement", "int", 150, "4d6", "psychic", 0, ""]
]) {
    const repeat = key === "sunbeam" || key === "call-lightning"
    active(key, "save", range, Number.parseInt(dice) * 4, {
        rounds: repeat ? (key === "call-lightning" ? 100 : 10) : undefined,
        dice, damage, ability, size, shape, repeat, concentration: repeat
    }, note)
}

for (const [key, range, count, dice, slot, note] of [
    ["healing-word", 60, 1, "1d4+MOD", "bonus"],
    ["cure-wounds", 5, 1, "1d8+MOD"],
    ["mass-healing-word", 60, 6, "1d4+MOD", "bonus"],
    ["mass-cure-wounds", 60, 6, "3d8+MOD"],
    ["heal", 60, 1, "70"],
    ["mass-heal", 60, 1000, "700"],
    ["regenerate", 5, 1, "4d8+15", "action"],
    ["aid", 30, 3, "5"],
    ["false-life", 0, 1, "1d4+4"],
    ["second-wind", 0, 1, "1d10+LEVEL", "bonus"],
    ["wholeness-of-body", 0, 1, "LEVEL*3"],
    ["channel-divinity-preserve-life", 30, 1000, "LEVEL*5"],
    ["revivify", 5, 1, "1", "action"]
]) active(key, "heal", range, 8, { count, dice, ally: true, self: !range, slot: slot || "action" }, note)
active("spare-the-dying", "cure", 5, 9, { ally: true })
active("mending","heal",5,1,{count:1,dice:"1d8",ally:true,slot:"action"},
    "Только Лечащая машина. Требуется минута непрерывного сотворения и Кость Хитов цели. Ремонт предметов вне боя.")
active("lesser-restoration", "cure", 5, 10, { ally: true })
active("greater-restoration", "cure", 5, 15, { ally: true }, "Не все проклятия и потери характеристик представлены в снимке")
active("self-restoration", "cure", 0, 10, { self: true })
active("power-word-kill", "power", 60, 110, { threshold: 100 })
active("power-word-stun", "power", 60, 40, { threshold: 150, condition: "stunned", repeatSave: "con" })
active("divine-word", "power", 30, 22, { count: 1000, slot: "bonus", threshold: 50, ability: "cha" })
active("color-spray", "pool", 15, 9, { dice: "6d10", size: 15, shape: "cone", condition: "blinded", rounds: 1 })
active("sleep", "pool", 90, 14, { dice: "5d8", size: 20, shape: "sphere", condition: "unconscious", rounds: 10 })
active("lay-on-hands", "heal", 5, 10, { ally: true })
active("dispel-magic", "dispel", 120, 16, {})
active("restoring-touch", "dispel", 5, 15, { ally: true })
active("counterspell", "reaction", 60, 0, { slot: "reaction" })
active("hellish-rebuke", "reaction", 60, 0, { slot: "reaction", ability: "dex", dice: "2d10", damage: "fire" })

for (const [key, ability, condition, range, repeatSave, note] of [
    ["hold-person", "wis", "paralyzed", 60, "wis"],
    ["hold-monster", "wis", "paralyzed", 90, "wis"],
    ["blindness-deafness", "con", "blinded", 30, "con"],
    ["fear", "wis", "frightened", 30, "wis"],
    ["charm-person", "wis", "charmed", 30],
    ["animal-friendship", "wis", "charmed", 30],
    ["dominate-person", "wis", "charmed", 60, ""],
    ["dominate-beast", "wis", "charmed", 60, ""],
    ["dominate-monster", "wis", "charmed", 60, ""],
    ["hypnotic-pattern", "wis", "incapacitated", 120, ""],
    ["hideous-laughter", "wis", "incapacitated", 30, "wis"],
    ["entangle", "str", "restrained", 90],
    ["slow", "wis", "", 120, "wis"],
    ["bane", "cha", "", 30],
    ["faerie-fire", "dex", "", 60],
    ["bestow-curse", "wis", "", 5, ""],
    ["phantasmal-killer", "wis", "frightened", 120, "wis"],
    ["weird", "wis", "frightened", 120, "wis"],
    ["flesh-to-stone", "con", "restrained", 60, "con"],
    ["banishment", "cha", "incapacitated", 60, ""],
    ["resilient-sphere", "dex", "", 30, ""],
    ["irresistible-dance", "", "", 30],
    ["command", "wis", "", 60, ""],
    ["intimidating-presence", "wis", "frightened", 30, ""],
    ["channel-divinity-turn-undead", "wis", "", 30, ""],
    ["channel-divinity-turn-the-unholy", "wis", "", 30, ""],
    ["draconic-presence", "wis", "", 60, ""]
]) {
    const size = ({ fear: 30, "hypnotic-pattern": 30, "faerie-fire": 20, entangle: 20, weird: 30, slow: 40 })[key]
    const count = ({"channel-divinity-turn-undead": 1000, "channel-divinity-turn-the-unholy": 1000, "draconic-presence": 1000, bane: 3, slow: 6 })[key]
    const rounds = ({ "intimidating-presence": 1, command: 1, "charm-person": 600, "animal-friendship": 14400,
        "dominate-monster": 600 })[key] ?? 10
    const concentration = !["blindness-deafness", "charm-person", "animal-friendship", "command", "intimidating-presence", "channel-divinity-turn-undead", "channel-divinity-turn-the-unholy"].includes(key)
    active(key, "condition", range, 10, { ability, condition, repeatSave, size, concentration, count, rounds,
        ...(key==="irresistible-dance" && {deferredSave:"wis"}),
        shape: size ? key === "fear" ? "cone" : key === "weird" ? "sphere" : "cube" : "" }, note)
}
active("mace-of-terror","condition",30,12,{ability:"wis",condition:"frightened",count:1000,rounds:10,repeatSave:"wis"})
active("wand-of-paralysis","condition",60,19,{ability:"con",condition:"paralyzed",rounds:10,repeatSave:"con"})
active("wand-fear-cone","condition",60,12,{ability:"wis",condition:"frightened",size:60,shape:"cone",rounds:10,repeatSave:"wis"})
active("blinding-breath","condition",15,13,{ability:"dex",condition:"blinded",size:15,shape:"cone",rounds:10,repeatSave:"dex"})
active("duergar-enlarge","monster",0,12,{self:true,rounds:10})
active("duergar-invisibility","monster",0,11,{self:true,condition:"invisible",concentration:true,rounds:600})
active("sprite-invisibility invisible-passage monster-invisibility","monster",0,10,{self:true,condition:"invisible",concentration:true,rounds:Infinity})
active("quasit-scare","condition",20,10,{condition:"frightened",ability:"wis",rounds:10,repeatSave:"wis"})
active("swallow","monster",5,22)
active("consume-life","monster",5,22,{ability:"con"})
active("variable-illumination","monster",0,6,{self:true})
active("ignited-illumination","monster",0,6,{self:true,radius:10,rounds:Infinity})
active("ink-cloud","monster",0,14,{self:true,rounds:10})
active("stunning-screech","monster",20,24,{condition:"stunned",ability:"con",sound:true,rounds:1})
active("moan","monster",60,12,{condition:"frightened",ability:"wis",sound:true,rounds:1})
active("blinding-dust","monster",5,15,{condition:"blinded",ability:"con",rounds:1})
active("blasphemous-word","monster",10,25,{condition:"stunned",ability:"con",sound:true,rounds:1})
active("channel-negative-energy","monster",60,18,{rounds:1})
active("monster-teleport","monster",120,40,{self:true})
active("blink-dog-teleport","monster",40,12,{self:true})
active("shimmering-shield","monster",60,4,{ally:true,rounds:1})
active("elemental-whirlwind elemental-whelm","monster",0,26,{ability:"str"})
active("djinni-whirlwind","monster",120,16,{self:true,ability:"str",concentration:true,rounds:Infinity})
active("fey-charm","monster",30,17,{condition:"charmed",ability:"wis",rounds:14400})
active("children-of-the-night","monster",0,34,{self:true,rounds:600})
active("dismiss-night","monster",0,0,{self:true})
active("horror-nimbus","monster",15,16,{ability:"wis",rounds:10,condition:"frightened",repeatSave:"wis"})
active("horrifying-visage","monster",60,15,{ability:"wis",rounds:10,condition:"frightened",repeatSave:"wis"})
active("vrock-spores","monster",15,19,{ability:"con",rounds:10,condition:"poisoned",repeatSave:"con"})
active("darkness-aura","monster",15,16,{rounds:100,concentration:true})
active("fetid-cloud","monster",10,11,{ability:"con",rounds:10})
active("kraken-ink","monster",60,28,{ability:"con",rounds:1})
active("luring-song","monster",300,36,{ability:"wis",sound:true,condition:"charmed"})
active("guardian-shield","monster",5,0)
active("clay-haste","monster",0,35,{rounds:1})
active("stone-golem-slow","monster",10,23,{rounds:10,ability:"wis",repeatSave:"wis"})
active("leadership","monster",30,24,{rounds:10})
active("divine-eminence","monster",5,13,{rounds:1})
active("rug-smother","monster",5,20)
active("blinding-spittle","monster",15,12,{ability:"dex",rounds:1,condition:"blinded",shape:"sphere",size:5})
active("roper-tendril","monster",50,14)
active("roper-reel","monster",50,17)
active("roper-multiattack","monster",50,40)
active("chuul-tentacles","monster",10,12,{rounds:10,ability:"con",repeatSave:"con"})
active("create-specter","monster",10,28,{rounds:Infinity})
active("ooze-split","monster",0,0,{self:true})
active("legendary-cast","monster",0,14,{self:true})
active("frightening-gaze","monster",10,15,{condition:"frightened",ability:"wis",rounds:10,repeatSave:"wis"})
active("blinding-gaze","monster",30,27,{condition:"blinded",ability:"con",rounds:Infinity})
active("legendary-move","monster",0,9,{self:true})
active("ghost-possession","monster",5,52,{ability:"cha",rounds:Infinity})
active("vampire-charm","monster",30,32,{condition:"charmed",ability:"wis",rounds:14400})
active("fiend-charm","monster",30,34,{condition:"charmed",ability:"wis",rounds:14400})
active("aboleth-enslave","monster",30,42,{condition:"charmed",ability:"wis",rounds:Infinity})
active("fey-charm-release","monster",0,0,{self:true})
active("horrific-appearance","monster",30,0,{condition:"frightened",ability:"wis",rounds:10})
// Area and duration are supplied by each age's second activity.
active("sleep-breath","monster",15,32,{shape:"cone",size:15,ability:"con",condition:"unconscious"})
active("repulsion-breath","monster",30,12,{shape:"cone",size:30,ability:"str"})
active("slowing-breath","monster",15,19,{shape:"cone",size:15,ability:"con",repeatSave:"con"})
active("weakening-breath","monster",15,15,{shape:"cone",size:15,ability:"str",repeatSave:"str"})
active("paralyzing-breath","monster",15,35,{shape:"cone",size:15,ability:"con",condition:"paralyzed",repeatSave:"con"})
active("frightful-presence","monster",120,10,{condition:"frightened",ability:"wis",rounds:10,repeatSave:"wis"})
active("dreadful-glare","monster",60,12,{condition:"frightened",ability:"wis",rounds:1})
active("death-glare","monster",30,28,{ability:"wis"})
active("monster-web","monster",60,12,{condition:"restrained"})
active("wand-of-wonder","special",120,8)

for (const [key, range, concentration, rounds, note] of [
    ["mage-armor", 5, false, 4800],
    ["armor-of-shadows", 0, false, 4800],
    ["barkskin", 5, true, 600],
    ["blur", 0, true, 10],
    ["mirror-image", 0, false, 10],
    ["blink", 0, false, 10],
    ["invisibility", 5, true, 600],
    ["foresight", 5, false, 4800],
    ["divine-favor", 0, true, 10],
    ["heroism", 5, true, 10],
    ["death-ward", 5, false, 4800],
    ["warding-bond", 5, false, 600],
    ["beacon-of-hope", 30, true, 10],
    ["holy-aura", 30, true, 10],
    ["resistance", 5, true, 10],
    ["protection-from-energy", 5, true, 600],
    ["protection-from-evil-and-good", 5, true, 100],
    ["protection-from-poison", 5, false, 600],
    ["stoneskin", 5, true, 600],
    ["freedom-of-movement", 5, false, 600],
    ["mind-blank", 5, false, 14400],
    ["fire-shield", 0, false, 100],
    ["magic-weapon", 5, true, 600],
    ["enlarge-reduce", 30, true, 10],
    ["longstrider", 5, false, 600],
    ["fly", 5, true, 100],
    ["darkvision", 5, false, 4800],
    ["see-invisibility", 0, false, 600],
    ["true-seeing", 5, false, 600],
    ["true-strike", 30, true, 1],
    ["sanctuary", 30, false, 10],
    ["shining-smite", 0, true, 10],
    ["bardic-inspiration", 60, false, 100],
    ["patient-defense", 0, false, 1],
    ["superior-defense", 0, false, 10],
    ["channel-divinity-sacred-weapon", 0, false, 10],
    ["holy-nimbus", 0, false, 10],
    ["countercharm", 30, false, 1],
    ["fiendish-vigor", 0, false, 600]
]) {
    const bonus = ["divine-favor", "magic-weapon", "shining-smite", "bardic-inspiration", "patient-defense", "sanctuary"].includes(key)
    const count = ["countercharm", "holy-aura", "beacon-of-hope"].includes(key) ? 1000 : 1
    active(key, "buff", range, 8, { ally: key !== "true-strike", self: !range, concentration, rounds, count, slot: bonus ? "bonus" : "action",
        ...(key==="enlarge-reduce" && {ability:"con"}) }, note)
}

for (const [key, kind, range, radius, rounds, ability, dice, damage, when, note] of [
    ["darkness", "darkness", 60, 15, 100, "", "", "", ""],
    ["daylight", "daylight", 60, 60, 600, "", "", "", ""],
    ["light", "light", 5, 20, 600, "", "", "", ""],
    ["dancing-lights", "light", 120, 10, 10, "", "", "", ""],
    ["silence", "silence", 120, 20, 100],
    ["fog-cloud", "fog", 120, 20, 600, "", "", "", ""],
    ["wall-of-force", "barrier", 120, 10, 100, "", "", "", ""],
    ["forcecage", "barrier", 100, 5, 600, "", "", "", ""],
    ["wall-of-stone", "barrier", 120, 10, 100, "dex", "", "", ""],
    ["spirit-guardians", "guardians", 15, 15, 100, "wis", "3d8", "radiant", "start"],
    ["moonbeam", "moonbeam", 120, 5, 10, "con", "2d10", "radiant", "start"],
    ["cloudkill", "fog", 120, 20, 100, "con", "5d8", "poison", "start"],
    ["incendiary-cloud", "fog", 150, 20, 10, "dex", "10d8", "fire", "end"],
    ["insect-plague", "difficultTerrain", 300, 20, 100, "con", "4d10", "piercing", "end"],
    ["spike-growth", "difficultTerrain", 150, 20, 100, "", "2d4", "piercing", "move"],
    ["web", "difficultTerrain", 60, 10, 600, "dex", "", "", "start"],
    ["grease", "difficultTerrain", 60, 5, 10, "dex", "", "", "end"],
    ["black-tentacles", "difficultTerrain", 90, 10, 10, "dex", "3d6", "bludgeoning", "start"],
    ["sleet-storm", "fog", 150, 40, 10, "dex", "", "", "start"],
    ["stinking-cloud", "fog", 90, 20, 10, "con", "", "", "start"],
    ["guardian-of-faith", "guardian", 30, 10, 4800, "dex", "20", "radiant", "enter"],
    ["flaming-sphere", "sphere", 60, 5, 10, "dex", "2d6", "fire", "end"],
    ["wall-of-fire", "fog", 120, 10, 10, "dex", "5d8", "fire", "end"],
    ["blade-barrier", "difficultTerrain", 90, 10, 100, "dex", "6d10", "slashing", "start"],
    ["wall-of-thorns", "difficultTerrain", 120, 10, 100, "dex", "7d8", "slashing", "end"]
]) {
    const self = key === "spirit-guardians"
    const concentration = !["grease", "light", "daylight", "guardian-of-faith", "forcecage"].includes(key)
    active(key, "zone", range, dice ? 14 : 6, { kind, radius, rounds, ability, dice, damage, when, ...(key==="forcecage" ? {deferredSave:"cha"} : key==="light" && {deferredSave:"dex"}), self, ally: key === "light", concentration }, note)
}

for (const key of ["wild-shape", "polymorph", "true-polymorph", "shapechange", "animal-shapes"]) {
    active(key, "form", key === "polymorph" ? 60 : ["true-polymorph", "animal-shapes"].includes(key) ? 30 : 0, 18,
        { ally: true, self: ["wild-shape", "shapechange"].includes(key), concentration: key !== "wild-shape",
            rounds: key === "animal-shapes" ? 14400 : 600, count: key === "animal-shapes" ? 1000 : 1,
            ...(key==="polymorph" && {ability:"wis"}) },
        key==="shapechange" || key==="true-polymorph"
            ? "Доступны звери из каталога SRD. Другие типы существ, предметы и превращение навсегда не моделируются" : "")
}
for (const [key,range,reason] of [
    ["conjure-animals",60,"Группа зверей, которые также считаются феями. Число и ПО зависят от ячейки и выбора группы"],
    ["conjure-woodland-beings",60,"Группа фей, общая инициатива, приказы и отдельные ходы"],
    ["conjure-minor-elementals",90,"Группа малых элементалей по ПО и ячейке, приказы и отдельные ходы"],
    ["conjure-elemental",90,"Источник стихии, место, ПО и срок. При потере контроля элементаль становится враждебным"],
    ["conjure-fey",90,"Фея или фея в облике зверя. При потере контроля становится враждебной до окончания срока"],
    ["conjure-celestial",90,"Небожитель с ПО до 4 или до 5 на девятой ячейке. Приказ и концентрация"],
    ["animate-objects",120,"Предметы сцены пяти размеров, приказ бонусным действием и возврат. Без карты предполагаются Крошечные предметы"]
]) register(key,"active",reason,{family:"summon",range,score:20,concentration:true,rounds:key==="animate-objects"?10:600})
active("flurry-of-blows martial-arts frenzy", "strike", 5, 8, { slot: "bonus" })
active("whirlwind-attack", "strike", 5, 12, { count: 1000 })
active("volley", "strike", 150, 12, { count: 1000 })
active("dimension-door", "teleport", 500, 10, { self: true })
active("time-stop", "control", 0, 20, { self: true })

register("action-surge improved-critical superior-critical survivor jack-of-all-trades remarkable-athlete danger-sense brutal-critical radiant-strikes evasion elusive uncanny-dodge sneak-attack colossus-slayer multiattack-defense steel-will divine-strike blessed-healer disciple-of-life supreme-healing agonizing-blast eldritch-spear dark-ones-blessing fiendish-resilience superior-inspiration perfect-focus indomitable sear-undead", "passive", "Срабатывает при проверке, уроне или на границе хода")
register("archery defense dueling fast-movement unarmored-defense unarmored-defense-barbarian unarmored-movement primal-champion slippery-mind disciplined-survivor draconic-resilience", "passive", "Итоговые характеристики подготовленного персонажа и надбавки к атакам")
register("monks-focus channel-divinity font-of-magic", "passive", "Общий запас применений для связанных приёмов")
register("aura-of-devotion aura-of-courage purity-of-spirit mindless-rage", "passive", "Защита от контроля с учётом действующих аур, ярости и вида существа")
register("blindsense feral-senses devils-sight", "passive", "Дальность, слух и освещение. Обнаружение местоположения отделено от видимости")
register("witch-sight", "passive", "Распознаёт истинный облик в пределах 30 футов в линии обзора и влияет на выбор цели")
register("stunning-strike", "passive", "После попадания в ближнем бою расходуется ци. При провале спасброска Телосложения оглушение длится до конца следующего хода монаха")
register("open-hand-technique", "passive", "При попадании Шквалом ударов монах выбирает сбивание с ног, отталкивание или запрет реакций")
register("deflect-attacks", "passive", "Отражение снарядов реакцией. При свободной руке возможен бросок за 1 ци на 20/60 футов. Для пользовательских ударов без признака снаряда доступно только снижение урона")
register("purity-of-body", "passive", "Иммунитет к яду и болезням")
register("divine-health", "passive", "Иммунитет к болезням, в том числе при магическом заражении")
register("natures-ward", "passive", "Иммунитет к яду и болезням. Защита от испуга и очарования феями и элементалями")
register("protection", "passive", "Помеха за реакцию при атаке по соседней цели. Требуются надетый щит и видимый нападающий")
register("foe-slayer", "passive", "Бонус Мудрости один раз в свой ход против избранного врага. Сначала к попаданию при достаточном бонусе, иначе к урону")
register("repelling-blast","passive","Отдельный толчок до 10 футов за каждое попадание с проверкой препятствий и угрозы союзникам")
register("cutting-words","passive","Острое словцо при атаке, проверке характеристики или броске урона с учётом слышимости, видимости, иммунитета и общей кости")
register("elemental-affinity","passive","Харизма к одному броску урона выбранной стихии. Сопротивление на час за очко чародейства при видимой угрозе")
register("potent-cantrip","passive","Половина урона заговора после успешного спасброска без дополнительных эффектов")
register("empowered-evocation","passive","Интеллект к одному броску урона за одно наложение заклинания волшебника школы Воплощения")
register("sculpt-spells","passive","Защита до 1 + уровня заклинания видимых союзников от спасбросков Воплощения, в том числе при отложенном взрыве")
register("chains-of-carceri", "active", "Без ячейки. Одна попытка на каждую цель из числа небожителей, исчадий и элементалей до продолжительного отдыха")
register("thief-of-five-fates", "active", "Порча за ячейку Договора один раз до продолжительного отдыха")
register("sign-of-ill-omen dreadful-word", "active", "Наложение проклятия или Смятение за ячейку Договора один раз до продолжительного отдыха")
register("bewitching-whispers mire-the-mind", "active", "Одно применение за ячейку Договора до продолжительного отдыха")
register("minions-of-chaos","active","Призыв элементаля с расходом ячейки Договора после полного чтения, один раз до продолжительного отдыха")
register("sculptor-of-flesh","active","Превращение один раз до продолжительного отдыха с ячейкой Договора")
register("find-familiar find-steed glyph-of-warding", "noncombat", "Нужны длительная подготовка и сведения о ранее созданном существе или знаке")
active("magic-jar", "special", 0, 13, { self: true, rounds: 14400 }, "Тело, сосуд, одержимость и рассеивание. Без проверки стоимости сосуда и добровольного переселения")
active("occupy", "special", 100, 30, { ability: "cha" })
register("archdruid beast-spells", "passive", "Компоненты заклинаний друида в обычном и зверином облике, Дикий облик без ограничения числа применений у Архидруида")
register("master-of-myriad-forms", "active", "Смена обличья без ячейки. Выбор и смена варианта, атака, концентрация и дыхание под водой")
for (const [key, range, radius, rounds] of [["minor-illusion", 30, 2.5, 10], ["silent-image", 60, 7.5, 100], ["major-image", 120, 10, 100], ["programmed-illusion", 120, 15, 50]]) {
    active(key, "special", range, 5, { radius, rounds, concentration: ["silent-image", "major-image"].includes(key) })
}
active("project-image", "special", 2640000, 5, { concentration: true, rounds: 14400 })
register("misty-visions", "active", "Безмолвный образ без расхода ячейки с перемещением за действие")
active("flame-tongue","zone",0,12,{self:true,slot:"bonus",kind:"light",radius:40,rounds:Infinity})
active("continual-flame", "zone", 5, 4, { ally: true, kind: "light", radius: 20, rounds: 14400 })
register("plant-growth","active","Обычные растения на снимке, исключения и четырёхкратная стоимость движения",{family:"special",range:150,score:9})
register("mass-suggestion suggestion", "excluded", "Содержание внушения и последствия определяет мастер")

export function describeSrdItem(item) {
    if (!item || !["spell", "feat"].includes(item.type) || item.system?.source?.rules === "2024") return null
    const source = item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId
    const uuid = source || (item.uuid?.startsWith("Compendium.") ? item.uuid : "")
    const id = uuid ? String(uuid).split(".").at(-1) : item._id || item.id
    const row = byId.get(id)
    if (!row || row.type !== item.type) return null
    // 2014 NPCs can still carry a pre-DocumentName spell UUID. Reject all
    // other packs and paths, even when the final embedded ID matches.
    if (uuid && row.uuid!==uuid && !(row.type==="spell" && uuid==="Compendium.dnd5e.spells."+row.id)) return null
    const rule = rules.get(row.key)
    return { ...row, status: rule?.status ?? "gap", reason: rule?.reason ?? "Боевое правило не реализовано" }
}

export function srdRule(key) {
    return rules.get(key) ?? grantSpellRule(key)
}

register("cunning-action step-of-the-wind escape-the-horde lands-stride feral-instinct thiefs-reflexes", "engine", "Тактика передвижения, инициатива и действия участника")
register("fast-hands", "partial", "Комплект целителя и Противоядие расходуют общие запасы. Ловкость рук и обезвреживание ловушек на карте ещё не разыгрываются")
register("slow-fall", "passive", "Реакция при падении уменьшает урон на пятикратный уровень монаха")
register("second-story-work","passive","Лазание без доплаты за фут и прибавка Ловкости к прыжкам с разбега")
register("supreme-sneak", "passive", "Преимущество на проверку Скрытности при перемещении не более половины скорости")
register("natures-veil", "passive", "Попытка спрятаться бонусным действием")
register("deft-explorer favored-enemy", "choice", "Выбор местности и вида врагов хранится на листе")
register("retaliation", "passive", "Ответная атака в пределах 5 футов")
register("mystic-arcanum signature-spells spell-mastery", "passive", "Системные способы наложения с отдельным запасом применений")
register("careful-spell heightened-spell","passive","Выбор союзников на ход наложения и одной цели для первого спасброска с помехой. Поддерживается отложенное срабатывание в области.")
register("quickened-spell","passive","Вариант за бонусное действие и две единицы чародейства только для заклинаний с наложением за действие")
register("distant-spell","passive","Удвоение дистанции или 30 футов вместо касания. Дистанция срабатывания реакции не меняется")
register("extended-spell","passive","Удвоенная длительность заклинания от минуты до предела в 24 часа, в том числе для обычных эффектов и длительного накладывания")
register("subtle-spell","passive","Нет вербального и соматического компонентов. Материальный компонент остаётся видимым. Учитываются реакции и звук самого эффекта")
register("twinned-spell","passive","Два разных допустимых существа, одна ячейка, цена по фактическому уровню с проверкой нескольких целей и общей концентрацией.")
register("empowered-spell","passive","Оплата одного переброса слабых костей при нанесении урона, в том числе для вторичного урона, реакций и в сочетании с другой метамагией")
register("giant-killer", "passive", "Реакция на попадание или промах видимого крупного противника в пределах 5 футов")
register("horde-breaker", "passive", "Одна дополнительная атака в свой ход по соседу исходной цели с проверкой дальности и расхода боеприпасов")
register("stand-against-the-tide", "passive", "После промаха в ближнем бою реакция заставляет врага повторить ту же атаку по своему союзнику")
register("hurl-through-hell", "passive", "После попадания цель исчезает до конца следующего хода колдуна, при возвращении урон 10к10 кроме исчадий")
active("dragon-wings","special",0,12,{self:true,slot:"bonus"})
active("fold-wings","special",0,0,{self:true,slot:"bonus"})
active("dismiss-phase","special",0,0,{self:true})
active("adjust-levitation","special",60,5)
register("natures-sanctuary tranquility", "passive", "Спасбросок перед атакой, выбор другой допустимой цели или потеря атаки")
register("indomitable-might reliable-talent peerless-skill dark-ones-own-luck stroke-of-luck", "passive", "Проверки характеристик, владения, замена результата и общие ресурсы умений")
register("persistent-rage", "engine", "Сохраняет Ярость после хода без атак и полученного урона до потери сознания или конца минуты")
register("ascendant-step","active","Левитация на себя без ячейки с последующим изменением высоты за перемещение")
register("otherworldly-leap","active","Прыжок на себя без ячейки с учётом Силы, разбега, места приземления и запаса перемещения")
active("quivering-palm", "special", 120, 100, { ability: "con" })
active("one-with-shadows", "buff", 0, 5, { self: true, rounds: Infinity })
active("divine-sense", "buff", 0, 3, { self: true, rounds: 1 })
active("pass-without-trace", "buff", 30, 3, { ally: true, count: 1000, rounds: 600, concentration: true })
active("detect-evil-and-good", "buff", 0, 3, { self: true, rounds: 100, concentration: true })
active("dispel-evil-and-good", "buff", 0, 8, { self: true, rounds: 10, concentration: true })
active("guidance", "buff", 5, 3, { ally: true, rounds: 10, concentration: true })
active("enhance-ability", "buff", 5, 6, { ally: true, rounds: 600, concentration: true })
active("mislead", "buff", 0, 8, { self: true, rounds: 600, concentration: true })
active("glibness", "buff", 0, 3, { self: true, rounds: 600 })
active("remove-curse", "special", 5, 8, { ally: true }, "Снимает гниль мумии, Наложение проклятия и разрывает настройку на Топор берсерка. Остальные проклятые предметы пока не учтены")
active("prismatic-spray", "special", 60, 34, { size: 60, shape: "cone", ability: "dex" })
active("prismatic-wall", "special", 60, 40, { rounds: 100, deferredSave:"con" })
active("delayed-blast-fireball", "special", 150, 35, { concentration: true, rounds: 10, ability: "dex", delayedArea:true }, "Перенос бусины не моделируется")
active("storm-of-vengeance", "special", 1000, 32, { concentration: true, rounds: 10,ability:"con",areaSave:true }, "Без гашения огней и особых эффектов ветра")
active("faithful-hound", "special", 30, 15, { rounds: 4800 })
active("dismiss-hound","special",0,0,{self:true})
active("revert-wild-shape","special",0,0,{self:true,slot:"bonus"})
active("change-animal-shapes","form",0,35,{ally:true,count:1000})
active("heat-metal", "special", 60, 12, { deferredSave:"con", repeat: true, concentration: true, rounds: 10 })
active("maze", "condition", 60, 28, { concentration: true, rounds: 100 })
active("precise-control","special",0,20,{self:true})
active("amulet-of-the-planes","special",0,25,{self:true})
for(const d of itemSummons) active(d.key,"summon",d.range,d.score,{rounds:d.rounds,concentration:!!d.concentration})
active("staff-of-the-python","summon",10,26)
active("ring-of-djinni-summoning","summon",120,40,{concentration:true,rounds:600})
active("plane-shift", "special", 5, 28, { ability: "cha" })
active("ray-of-enfeeblement", "special", 60, 10, { concentration: true, rounds: 10, repeatSave: "con" })
active("contagion", "special", 5, 16, { rounds: 100800,deferredSave:"con" })
active("confusion", "condition", 90, 13, { ability: "wis", repeatSave: "wis", concentration: true, rounds: 10, shape: "sphere", size: 10 })
active("compulsion", "condition", 30, 10, { count: 1000, ability: "wis", repeat: true, concentration: true, rounds: 10 })
active("calm-emotions", "special", 60, 8, { ally: true, count: 1000, concentration: true, rounds: 10 }, "Только подавление испуга и очарования союзников")
active("eyebite", "condition", 60, 15, { ability: "wis", repeat: true, concentration: true, rounds: 10 })
active("modify-memory", "condition", 30, 8, { ability: "wis", condition: "incapacitated", concentration: true, rounds: 10 })
active("telekinetic-ring","special",60,4,{self:true,repeat:true,rounds:100,concentration:true})
active("telekinesis", "special", 60, 14, { repeat: true, concentration: true, rounds: 100 }, "Поднятие и удержание существа, свободные и удерживаемые предметы и двери. Снятие надетых предметов и тонкие манипуляции инструментами ограничены")
register("goodberry","active","Десять ягод на 24 часа. Союзники рядом могут взять и съесть ягоду за действие. Ученик жизни учитывается при создании",{family:"special",range:0,score:1,self:true})
active("healers-kit", "equipment", 5, 16, { ally:true })
active("antitoxin", "equipment", 0, 6, { self:true, rounds:600 })
active("eat-berry", "heal", 0, 1, { self: true, dice: "1" })
active("alter-self", "buff", 0, 5, { self: true, concentration: true, rounds: 600 })
register("antipathy-sympathy", "noncombat", "Наложение занимает один час")
active("enthrall", "condition", 60, 5, { ability: "wis", count: 1000, rounds: 10 })
active("giant-insect","form",30,18,{ally:true,concentration:true,rounds:100,count:10})
active("dismiss-giant-insect","special",0,0,{ally:true})
register("animate-dead","active","Поднятие зомби из тел и скелетов из костей, приказ и продление контроля на сутки",
    {family:"summon",range:10,score:18,rounds:14400})
active("mage-hand","scene",30,15,{self:true,rounds:10},"Отдельные действия создания и управления. Обычные двери и перенос предметов до 10 фунтов. Содержимое ёмкостей не моделируется")
active("unseen-servant","scene",60,15,{self:true,rounds:600},"Приказ бонусным действием, двери и перенос до 30 фунтов по 15 футов за приказ. Нет отдельной цели для урона и длительных поручений")
active("thaumaturgy","scene",30,15,{self:true},"Двери, мгновенный звук, изменение яркости пламени и усиленный голос с сигналом подкреплению. Внешний вид глаз, мерцание, цвет огня и безвредная дрожь пола не разыгрываются")
for (const [key,range] of [["druidcraft",30],["prestidigitation",10]])
    active(key,"scene",range,15,{self:true},"Зажигание и тушение обычного пламени на карте и токенах, тихий звук. Прочие трюки не моделируются")
active("speak-with-plants", "special", 0, 7, { self: true, rounds: 100 }, "Одна команда растениям в 30 футах, включая освобождение от Опутывания. Последующие поручения не моделируются.")
register("overchannel","passive","Максимум урона заклинания волшебника 1–5 уровня. Повторное применение наносит нарастающий некротический урон заклинателю")
active("pact-of-the-chain", "special", 100, 7, {})
register("great-weapon-fighting empowered-strikes lifedrinker thirsting-blade two-weapon-fighting", "passive", "Кости урона, свойства и число ударов от экипировки")
active("pact-of-the-blade", "equipment", 0, 10, { self:true })
register("use-magic-device", "passive", "Обход требований класса к поддерживаемым предметам с сохранением настройки и зарядов. Без заклинательной характеристики применяется модификатор +0")
active("grappler", "equipment", 5, 9, {})
active("drink-potion","equipment",0,12,{self:true})
active("coat-venom","equipment",0,12,{self:true})
active("pearl-of-power","equipment",0,14,{self:true})
active("dust-of-disappearance","equipment",10,11,{self:true})
active("lantern-of-revealing hood-lantern","equipment",0,14,{self:true})
active("gem-of-seeing","equipment",120,21,{self:true})
active("ring-of-invisibility","equipment",0,12,{self:true})
active("end-ring-invisibility","equipment",0,0,{self:true,slot:"bonus"})
active("adjust-hood","equipment",0,5,{self:true})
active("boots-of-speed","equipment",0,16,{self:true})
active("wings-of-flying","equipment",0,16,{self:true})
active("shillelagh", "equipment", 0, 7, { self: true, slot: "bonus", rounds: 10 })
