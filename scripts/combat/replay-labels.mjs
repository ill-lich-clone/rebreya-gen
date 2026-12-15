const events={
    possess:"Одержимость",curse:"Проклятие",destroyItem:"Предмет уничтожен",restoreSlot:"Восстановлена ячейка",
    deathSave:"Спасбросок от смерти",deathFailure:"Урон при 0 хитов",aging:"Старение",restoreAge:"Старение устранено",
    heal:"Лечение",template:"Область",counter:"Прерывание",light:"Свет",sound:"Звук",voice:"Чудотворство",flame:"Чудотворство",release:"Освобождение",zones:"Область",hide:"Засада",
    reveal:"Раскрыт",death:"Гибель",strengthDrain:"Вытягивание силы",start:"Начало",turn:"Ход",move:"Перемещение",door:"Дверь",damage:"Урон",
    suppressSummon:"Преграда магии · исчезновение",restoreSummon:"Возвращение призванного",
    join:"Вступление",action:"Действие",alert:"Сигнал",hound:"Верный пёс",bark:"Лай верного пса",finish:"Итог",summon:"Призыв",summonOrder:"Приказ",renew:"Продление контроля",shatterStaff:"Посох уничтожен",mundaneRing:"Кольцо утратило магию",dismiss:"Исчезновение",
    transform:"Смена облика",hostile:"Потеря контроля",shield:"Щит",stand:"Встаёт",dodge:"Уклонение",dash:"Рывок",
    disengage:"Отход",aggressive:"Агрессивность",shot:"Выстрел",dropItem:"Предмет выпал",pickUpItem:"Поднимает предмет",
    detect:"Обнаружение",recognize:"Истинный облик",noticeDoor:"Обнаружен проход",check:"Проверка",casting:"Накладывает заклинание",
    direction:"Направление движения",escape:"Освобождение",webFire:"Горит паутина",ignite:"Возгорание",ward:"Защита",
    disbelieve:"Иллюзия распознана",investigate:"Исследование",switchSenses:"Смена точки обзора",moveObject:"Перемещение предмета",
    planarTravel:"Переход между планами",prismaticLayer:"Слой преграды",spellPosition:"Позиция заклинания",
    itemReaction:"Реакция предмета",wallDamage:"Урон стене",objectDamage:"Урон предмету",wonder:"Эффект жезла"
}
const results={party:"Победа группы",enemy:"Поражение",timeout:"Лимит",noContact:"Нет контакта"}
const abilities={str:"Сила",dex:"Ловкость",con:"Телосложение",int:"Интеллект",wis:"Мудрость",cha:"Харизма"}
const kinds={undead:"нежить",fiend:"исчадие",celestial:"небожитель",fey:"фея",aberration:"аберрация",elemental:"элементаль",
    beast:"зверь",construct:"конструкт",dragon:"дракон",giant:"великан",humanoid:"гуманоид",monstrosity:"монстр",
    ooze:"слизь",plant:"растение"}
export function ammunitionLabel(token,kind) {
    const stocks=token?.ammunition
    if (!stocks) return ""
    const label=s=>s.label+" "+s.remaining+"/"+s.initial
    return kind && stocks[kind] ? label(stocks[kind]) : Object.values(stocks).map(label).join(" · ")
}
function details(event,actor) {
    switch(event.type) {
        case "summonOrder": return (event.bonus?"Бонусное действие":"Голосом или мысленно")+" · × "+event.count
        case "summon": return event.count ? [event.sourceName,event.members?.length>1 ?
            event.members.map(m=>m.name+" × "+m.count).join(", ") : "× "+event.count+(event.count<event.planned?" из "+event.planned:""),
            "инициатива "+event.initiative,"с раунда "+event.firstTurnRound].join(" · ") : ""
        case "shot": return ammunitionLabel(actor,event.stock)
        case "stand": return event.cost+" фт."
        case "shield": return "КД "+event.ac
        case "flame": return event.mode==="bright" ? "Яркое пламя" : event.mode==="dim" ? "Тусклое пламя" : "Исходная яркость"
        case "sound": return event.feet+" фут."
        case "light": return event.open ? "Зажжён" : "Погашен"
        case "door": return event.open ? "Открыта" : "Закрыта"
        case "finish": return event.winnerReason==="bothSidesOut" ? "Обе стороны выбыли" : results[event.winner]
        case "wallDamage": return event.total+" · "+(event.hp>0 ? "ОЗ "+event.hp : "участок разрушен")
        case "spellPosition": return event.mode && event.point ?
            (event.suppressed?"Подавлено · ":"")+"("+event.point.x+", "+event.point.y+") · ОЗ "+event.hp : ""
        case "objectDamage": return "ОЗ "+event.hp
        case "detect": return event.sanctity ? (event.sanctity==="consecrated" ? "освящённое место" : "осквернённое место") :
            kinds[event.kind] || "существо"
        case "recognize": return event.species || kinds[event.kind]
        case "transform": return event.form
        case "switchSenses": return event.throughImage ? "через иллюзию" : "своими глазами"
        case "casting": return event.delayed ? "отложено" : event.progress
        case "hide": return event.stealth
        case "deathFailure": return "+"+event.added+" · провалов "+event.failures+"/3"
        case "deathSave": {
            const bonus=event.bonus ? (event.bonus>0?" + ":" − ")+Math.abs(event.bonus) : ""
            const die="к20 "+event.roll+bonus
            if(event.revived) return die+" · восстановлен 1 хит"
            const outcome=event.stabilized ? " · стабилизация" : event.failures>=3 ? " · гибель" : ""
            return die+(event.success?" · успех":" · провал")+" · успехов "+event.successes+
                "/3 · провалов "+event.failures+"/3"+outcome
        }
        case "check": return [abilities[event.ability],event.total,"Сл "+event.dc,event.success ? "успех" : "провал"].join(" · ")
        case "escape": return event.success ? "успех" : "провал"
        case "restoreSlot": return (event.pact?"Магии договора · ":"")+event.level+"-го уровня"
        case "aging":
        case "restoreAge": return event.years+" лет"
        case "strengthDrain": return "−"+event.loss+" · Сила "+event.strength
        case "damage": return [event.critical && "критическое попадание",event.immune && "иммунитет",
            event.countedDamage!=null && "при 0 хитов · зачтено "+event.countedDamage].filter(Boolean).join(" · ")
    }
}
export function frameLabel(event) {
    const actor=event.tokens?.find(c=>c.id===event.actorId)
    // A detection event reports a kind or a place, never the private identity of a target.
    const target=event.type!=="detect" && event.targetId && event.targetId!==actor?.id ?
        event.tokens?.find(c=>c.id===event.targetId) : null
    const type=event.type==="shot" && event.stock==="thrown" ? "Бросок" : events[event.type] ?? event.type
    const name=event.type==="summon" && event.members?.length>1 ? null : actor?.name
    return [event.round,type,name,event.name??event.action,target?.name,event.amount,event.reason,details(event,actor)]
        .filter(v=>v!=null && v!=="").join(" · ")
}
