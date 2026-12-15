import {srdRule} from "../srd/rules.mjs"

// A status describes the rule family, never a promise that a particular
// actor has a legal target, attuned item or use remaining this turn.
const definitions=new Map()
function define(status,keys,limit=""){
    const value=Object.freeze({status,limit})
    for(const key of keys.trim().split(/\s+/)){
        if(definitions.has(key))throw new Error("Повтор правила происхождения "+key)
        definitions.set(key,value)
    }
}
export const effectStatus=key=>definitions.get(key)
export const statusTitles={combat:"В бою",partial:"Частично",sheet:"На листе",manual:"Решает мастер"}
const manualSpells=new Set(["shape-water","friends","gift-of-gab","beast-sense"])
export function spellStatus(id){
    // The adapter builds Hex as a native effect, outside the SRD catalogue.
    if(id==="hex")return {status:"combat",limit:""}
    const rule=srdRule(id==="tensers-floating-disk"?"floating-disk":id==="bigbys-hand"?"arcane-hand":id)
    if(manualSpells.has(id))return {status:"manual",limit:"Для результата нужны условия сцены и решение мастера."}
    if(!rule)return
    if(rule.status==="noncombat")return {status:"sheet",limit:rule.reason}
    if(rule.status==="partial")return {status:"partial",limit:rule.reason}
    if(rule.family || ["active","engine","passive"].includes(rule.status))return {status:"combat",limit:""}
    return {status:"manual",limit:rule.reason||"Нужен мастер."}
}

export function sheetFacts(p){
    const notes=[]
    if(p.customTraining)notes.push(p.customTraining+". Лицензия и время броска вручную. Этот предмет хранится как снаряжение.")
    if(p.masterTraining)notes.push("Доступны типы из пака Ребреи. Отдельной категории экзотического оружия в нём нет.")
    if(p.readOnlyLanguage)notes.push(p.readOnlyLanguage+". Разговор не изучен.")
    if(p.training)notes.push("Очки обучения +"+p.training)
    if(p.trainingMultiplier)notes.push("Прогресс обучения за день ×"+String(p.trainingMultiplier).replace(".",","))
    if(p.craftIncome)notes.push("Вклад в ремесло за день +"+p.craftIncome+" зм")
    if(p.modificationPoints)notes.push("Очки модификации "+(p.modificationPoints==="2pb"?"2 × БМ":"БМ"))
    if(p.compatibility||p.implantBonus)notes.push("Совместимость с имплантами +"+(p.compatibility||p.implantBonus))
    if(p.militaryImplant)notes.push("Допустим один военный имплант по правилу объединения")
    if(p.restHours)notes.push("Продолжительный отдых "+p.restHours+" ч")
    if(p.hands)notes.push("Число рук "+p.hands+". Действия дополнительными руками определяет мастер")
    if(p.climate)notes.push("Адаптация к "+(p.climate==="heat"?"жаре":"холоду"))
    if(p.attunementBonus)notes.push("Настройка на предметы +"+p.attunementBonus)
    if(p.mana)notes.push("При игре через ману прибавка с 1-го по 9-й круг "+p.mana.join(", ")+". Движок использует ячейки.")
    if(p.hitDieRolls)notes.push("Для повышения уровня доступен выбор лучшей из "+p.hitDieRolls+" костей. Броски сохраняются в классе.")
    if(p.hpPerLevel)notes.push("Хиты за уровень +"+p.hpPerLevel)
    if(p.hpBonus)notes.push("Хиты "+(p.hpBonus>0?"+":"")+p.hpBonus)
    if(p.walkBonus)notes.push("Скорость ходьбы +"+p.walkBonus+" фт.")
    if(p.acBonus)notes.push("Класс Доспеха +"+p.acBonus)
    if(p.craftType)notes.push("Точечное ремесло · "+p.name+". Удвоенный вклад при создании немагических предметов.")
    return notes
}

define("combat",`
ability-check absorb acid-spit acrobat adrenaline aggressive agile-movement aim alert amorphous anatomy archer
archery armor-defense armor-speed armor-speed-bonus ash-blind ash-sense ash-shield astral-spark aura-of-protection
axe-master backswing barbs bardic-inspiration battle-cry battle-medicine black-moon blade-master blind-beyond
blood-limit bonus-limit bonus-spell-limit border-step bountiful-luck branch-infection brave brawler breath
brute-weapon bulky-weapon cancel-crit carapace cat-disengage chain chain-master chameleon channel-divinity charge
charger choke chromatic-infusion chromatic-reaction chromatic-ward close-defense combat-hardening command-beast
commander conscious-dying contact-damage convince cornered countercharm courage covering-fire crawl crime-leader
critical-dice critical-shot crossbow-expert cunning-action danger-sense daunting-roar death-advantage deception
defensive-stance defer-concentration deflect-missiles demon-form demoralize dive divine-health divine-sense
divine-smite draconic-cry dragon-fear dual-wielder dueling dwarven-fortitude dwarven-resilience earth-walk
element-blood element-burst element-spit elemental-adept elven-accuracy embedded-arm empathy escape evasion
expanded-source expertise-die extended-hit extra-attack extra-slot fade-away faith-defense fast-reload fear-master
feline-agility fey-ancestry field-command fighter-resolve fire-retaliation fire-stream flame-trail flank-expert
flash-of-genius flat-skill force-strike forceful-presence fury-small gem-flight gladiator gnome-cunning
goliath-endurance goliath-hit goring-rush great-weapon-bonus great-weapon-floor greater-song grovel gruumsh
gunslinger halfling-nimbleness hammer-master hammering-horns hamstring healing-hands healing-machine hex-master
hidden-step hinder historic-help hit-die-floor holy-path human-determination hungry-jaws hunter-mark
hunter-mark-plus hunter-master illusion-save immutable improved-divine-smite infection-control initiative
initiative-advantage inspiration-plus inspire-prep interactions interception iron-will jack-of-all-trades jump
keen-smell ki ki-empowered-strikes lay-on-hands lethal life-offering living-command long-limbed long-range
luck-points lucky lucky-footwork lunge mage-slayer magic-resistance magical-guidance martial-arts mask-of-wild
mass-threat medium-armor memory mental-discipline metallic-breath mirthful-leaps mobile monk-defense monk-movement
multishot nanomachines natural-attack natural-mastery naturally-stealthy nephilim-aspects nimble-escape nine-lives
no-sleep orc-fury order-attack overcome-fear overheat pack-tactics parry passive past-life perform poison-skin
polearm-master power-attack precise-critical precision-die propaganda provoke push-voice quick-search quick-thrust
quick-ward rabbit-hop rampage reactive-shove readied reb-endurance reb-second-wind reckless-attack
recover-exhaustion recover-flight red-moon reduce-cover relentless-endurance reliable-talent respiration respite
revelation rise-safe rogue-weapon roll-away round-up safe-attack savage-attacker savage-attacks save-advantage
saving-face scanner scatter school-dc second-chance sentinel shell shield-cover shield-master shield-save shifting
shoot-prone shove sidearm skill-advantage skulker slow-fall sneak-attack sneak-plus solidarity spell-attack
spell-sniper spider-grip stabilize-heal steady-athlete steal stealth-move steel-heart stone-camouflage
stone-endurance stone-form stone-guard stone-history strength-advantage strength-intimidation strong-frame
strong-magic strong-shove sunlight supporting-cry surprise-attack sweep sweet-lie sweet-words swift-action tame
tandem-help taunt telekinesis telekinetic-push telekinetic-reprisal teleport terrain-speed thrown-style timberwalk
tireless titan tracker true-sight two-weapon-fighting uncanny-dodge universal-shield untrained-check
vengeful-assault versatile versatile-group vigilant-guardian vine-precision war-caster war-song water-fear weak-spot
whirlwind white-moon wild-brawler wings-guard
`)

define("sheet","arcane-recovery",
    "Восстановление заклинаний происходит во время отдыха.")
define("sheet","curse-carving",
    "Проклятия наносят при ремесле. Снимок сохраняет установленное снаряжение.")
define("sheet","dark-alchemy",
    "Сбор ингредиентов в городе проходит между боями.")
define("sheet","quick-attune",
    "Срок настройки и групповую настройку учитывают во время отдыха.")
define("sheet","recover-dice",
    "Пополнение Костей Хитов и дополнительное лечение относятся к отдыху.")
define("sheet","rest-medic",
    "Перевязка и расход Костей Хитов выполняются на коротком отдыхе.")
define("sheet","artificer-training",
    "Компетентность в двух инструментах. Изготовление вещей проходит вне боя.")
define("sheet","rituals",
    "Выбранные ритуалы доступны в книге. Время ритуала выходит за рамки боя.")

define("manual","legend",
    "Объём сведений о противнике определяет мастер.")
define("manual","silver-speech",
    "Нужны содержание фразы и срок знакомства слушателей.")

define("partial","adventurous",
    "Учитывается работа с картографическими инструментами. Для разведки и следов нужны данные путешествия.")
define("partial","analyze",
    "Проверяется сравнение КД. Сведения из биографии определяет мастер.")
define("partial","banner advanced-banner",
    "Учитываются положение и ауры. Разрушение или захват знамени вручную.")
define("partial","barricade",
    "Нужны подготовленные материалы и свободное место. Модель строит одну секцию.")
define("partial","burn-body",
    "Учитывается выбранное сожжение в этом бою. Восстановление после него вне симуляции.")
define("partial","chef",
    "Перед боем можно указать заготовленные угощения. Питание на отдыхе вне боя.")
define("partial","command criminal-benefits",
    "Действуют выбранные правила проверок. Влияние должности и связи оценивает мастер.")
define("partial","dungeon",
    "Специальные проверки и отмеченные ловушки. Карта не создаёт отсутствующие ловушки.")
define("partial","element-master",
    "Работают критические эффекты стихий. По таблице безумия решает мастер.")
define("partial","expert-alchemy",
    "Классовая Сл для поддерживаемых расходников. Варка и сбор вне симуляции.")
define("partial","fey-gift",
    "В бою используется Помощь для атаки. Помощь при работе вне боя вручную.")
define("partial","firearm-master firearm-training",
    "Нужны распознанное оружие и боезапас. Подготовку оружия проводят до боя.")
define("partial","gem-eyes",
    "Применяются свойства выбранной пары. Чтение эмоций отыгрывает мастер.")
define("partial","gem-spell",
    "Для боя укажите заранее заряженные камни. Изготовление и повторное наполнение вне боя.")
define("partial","giant-legacy",
    "Для метания считается доступным подходящий камень. Запасы камней сцена не хранит.")
define("partial","hide-components",
    "Скрытие проверяется для одного компонента заклинания.")
define("partial","improvise",
    "Укажите одно оружие или запас до 20 боеприпасов. Заточка проводится до боя.")
define("partial","infusions",
    "Нужен подходящий предмет. Для гомункула учтены приказы и атаки, передача касания и ремонт вручную.")
define("partial","invocation",
    "Список ограничен воззваниями установленного SRD 2014 и реализованными эффектами.")
define("partial","joint-spells",
    "Оба мага должны знать одинаковое заклинание с ячейкой. Особые ритуалы, призывы и метамагия в пару не входят.")
define("partial","metamagic metamagic-option",
    "Доступны варианты метамагии PHB 2014 для совместимых заклинаний.")
define("partial","mounted-combat mounted-assist mount-size",
    "Для взаимодействия с ездовым существом нужна связь токенов. Общие хиты включаются явно.")
define("partial","oath oath-channel oath-feature",
    "Учитываются боевые догматы. Соблюдение клятвы вне боя оценивает мастер.")
define("partial","cleric-domain domain-spells",
    "Доступен домен Жизни установленного SRD 2014.")
define("partial","paid-turrets drone turret-master turrets",
    "Число готовых устройств задаётся до боя. Сборка за золото вне боя.")
define("partial","perceptive",
    "Действует в слабом освещении при сохранных зрении и слухе. Подсказка о пропущенном за мастером.")
define("partial","poisoner quick-poison rare-poison",
    "Нужна готовая распознанная доза. Создание яда проводится до боя.")
define("partial","quick-dose",
    "Смена времени использования работает для поддерживаемых расходников с данными Main.")
define("partial","scout-drone",
    "Требуется связанный конструкт на сцене. Создание токена в мире не производится.")
define("partial","sea-talk",
    "Жесты позволяют понимать существ с собственной скоростью плавания. Содержание разговора определяет мастер.")
define("partial","special-ammo",
    "Специальные выстрелы используют подготовленный колчан. Для всплеска дикой магии нужен мастер.")
define("partial","summon-master",
    "Приказы и возвращение применяются к существам движка призывов.")
define("partial","telepathy",
    "Учитываются дальность и дар чтения мыслей. Содержание мыслей определяет мастер.")
define("partial","trunk",
    "Хобот участвует в боевых захватах. Манипуляции предметами вне боя определяет мастер.")
define("partial","vocabulary",
    "При разговоре сравнивается Интеллект. Импорт без полного значения использует модификатор.")
define("partial","wild-shape",
    "Формы доступны из боевого каталога зверей SRD 2014.")
define("partial","archive-spell",
    "Бонус к работе с архивом требует времени на исследование до боя.")
define("partial","chemistry tool-dabbler",
    "Бонус учитывается при проверке с отмеченной задачей или инструментом.")
define("partial","aristocratic-charm etiquette religious-social social-history",
    "Результат зависит от вида проверки и собеседника. Сюжетные решения остаются за мастером.")
define("partial","initiative-swap",
    "Смена порядка применяется только с включённой инициативой.")
define("partial","book-check calm-mind",
    "Нужна проверка с указанным контекстом задачи.")
define("partial","flight glide air-jump wall-jump",
    "Движение в пределах одного уровня сцены. Вертикальный переход между картами не моделируется.")
define("partial","root-magic",
    "Перед боем выполняется одна проверка за подготовку. При наличии второго мешочка он достанется доступному союзнику.")
define("partial","hunter-explorer hunter-base",
    "Учитываются боевые дары и выбранные навыки. Путешествие между гексами вне боя.")
define("partial","grudge renounce",
    "Для расового варианта нужна распознанная раса или тип цели.")
define("partial","summon-boost",
    "Усиливаются подконтрольные существа из поддержанных групп призывов.")
define("partial","rank-checks pursue-rank",
    "Ранг должен быть известен из данных персонажа.")
define("partial","reptile-regeneration",
    "Проверяются доступные боевые случаи. Восстановление частей тела вне боя.")
define("partial","curse-eater",
    "Нужны активные проклятия на листе или установленные улучшения Main.")
define("partial","grappler grapple-bonus grapple-size",
    "Для захватов учитываются размеры и свободные конечности. Произвольные манипуляции вручную.")
define("partial","quick-prepare",
    "Замена берётся из доступного списка подготовки класса.")
define("partial","sculpt-time",
    "Работает при импорте черты Main. Предыдущие черты скульптора в документе ещё не описаны.")
define("partial","dhampir-strike",
    "Только готовый лист Ребреи с меткой дампира. Для усиления укуса нужен предмет клыков. Судьбу снаряжения при смене облика решает мастер.")
define("partial","artisan-edge",
    "Укажите одно рукопашное оружие или до 20 боеприпасов после двух часов подготовки. Бонус +1 только к урону.")
define("partial","fishing",
    "Укажите освоенное оружие. Под водой оно снимает штраф, при попадании даёт Толчок раз в минуту. Поиск пищи требует подходящей местности.")
define("partial","planar-guide",
    "Учитывается Выживание при навигации на известном плане.")
define("partial","merchant lawyer politician",
    "Проверки требуют указать ситуацию. Должность, законы и цену устанавливает мастер.")
define("partial","astronomy",
    "Для проверок Истории и Природы нужно астрономическое явление. Навигация вне боя.")
define("partial","star-sign",
    "Действует в выбранную неделю. Один к4 на проваленную проверку или спасбросок, число применений равно БМ.")
define("partial","brewer",
    "Преимущество на проверки Мудрости и Харизмы. Совместная варка с напарником вне боя.")
define("partial","ink",
    "Укажите готовые татуировки на персонаже. Раз в ход ИИ тратит одну на атаку, проверку или 10 футов перемещения.")
define("partial","spell-tattoo",
    "Для применения требуется готовая татуировка. Формулы берутся из SRD 2014. Копирование, оплата и нанесение проходят вне боя.")
define("partial","gourmet",
    "С 4-го уровня укажите, кто съел особое блюдо. При выборе союзника его получает один участник группы. Восстановление костей хитов на отдыхе вне боя.")

// Text is generated from the chosen parts only. An option on a different
// branch must not affect the label on a saved item or preview.
export function explainParts(parts,removed,level=20,describeSpell=spellStatus){
    const rows=new Map()
    function add(status,limit=""){
        let values=rows.get(status)
        if(!values)rows.set(status,values=new Set())
        if(limit)values.add(limit)
    }
    for(const p of parts){
        const before=rows.size
        for(const e of p.effects??[]){
            if(removed?.has(e.key))continue
            const meta=effectStatus(e.key)
            add(meta?.status??"manual",meta?.limit??"Нет обработчика в симуляторе.")
        }
        if(describeSpell)for(const g of p.spells??[]){
            if(g.at>level)continue
            const meta=describeSpell(g.id)
            add(meta?.status??"manual",meta?.limit??"Неизвестное заклинание.")
        }
        if(p.note)add("manual",p.note)
        for(const message of sheetFacts(p))add("sheet",message)
        if(!before && !rows.size && !p.choices?.length && !p.features?.length)add("sheet")
    }
    return [...rows].map(([status,values])=>({status,limits:[...values]}))
}
const escape=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
export function describeParts(parts,origin,level,report){
    const name=[...new Set(parts.map(p=>p.name).filter(Boolean))].join(" · ")
    const lines=explainParts(parts,origin.removed,level,origin.separateSpells?null:spellStatus)
    if(!lines.length)lines.push({status:"sheet",limits:[]})
    const text=[]
    for(const {status,limits} of lines){
        const label=statusTitles[status]
        text.push("<p><strong>"+label+"</strong>"+(limits.length?" · "+escape(limits.join(" ")):"")+"</p>")
        if(report)report.push({status,name,limits})
    }
    return text.join("")
}
