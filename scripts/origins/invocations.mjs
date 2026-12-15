import {grantPactSpells} from "../heroes/spells.mjs"

const titles={
    "agonizing-blast": "Мучительный взрыв",
    "armor-of-shadows": "Доспех теней",
    "ascendant-step": "Восходящий шаг",
    "beast-speech": "Животная речь",
    "beguiling-influence": "Обманчивое влияние",
    "bewitching-whispers": "Завораживающий шёпот",
    "book-of-ancient-secrets": "Книга древних секретов",
    "chains-of-carceri": "Цепи карцери",
    "devils-sight": "Дьявольский взгляд",
    "dreadful-word": "Ужасающее слово",
    "eldritch-sight": "Таинственный взгляд",
    "eldritch-spear": "Мистическое копьё",
    "eyes-of-the-rune-keeper": "Глаза хранителя рун",
    "fiendish-vigor": "Мощь исчадия",
    "gaze-of-two-minds": "Взор двух умов",
    "lifedrinker": "Пьющий жизнь",
    "mask-of-many-faces": "Маска многих лиц",
    "master-of-myriad-forms": "Мастер бесчисленных обликов",
    "minions-of-chaos": "Слуги хаоса",
    "mire-the-mind": "Трясина разума",
    "misty-visions": "Туманные видения",
    "one-with-shadows": "Один среди теней",
    "otherworldly-leap": "Потусторонний прыжок",
    "repelling-blast": "Отталкивающий заряд",
    "sculptor-of-flesh": "Скульптор плоти",
    "sign-of-ill-omen": "Знак дурного предзнаменования",
    "thief-of-five-fates": "Вор пяти судеб",
    "thirsting-blade": "Жаждущий клинок",
    "visions-of-distant-realms": "Видения далёких королевств",
    "voice-of-the-chain-master": "Глас цепного мастера",
    "whispers-of-the-grave": "Могильный шёпот",
    "witch-sight": "Ведьмачий взор"
}
// Foundry lists "Warlock 2" on every starting invocation. Only an actual
// prerequisite blocks Eldritch Adept for another class.
const basic=new Set(["armor-of-shadows","beast-speech","beguiling-influence","devils-sight","eldritch-sight",
    "eyes-of-the-rune-keeper","fiendish-vigor","gaze-of-two-minds","mask-of-many-faces","misty-visions","thief-of-five-fates"])

export function studyInvocations(ctx,has,eligible){
    const grants=ctx.state?.feats?.filter(e=>e.ix===2183)
    if(!grants?.length)return
    const pool=ctx.catalog.invocations
    const warlock=ctx.classId==="warlock"
    for(const entry of grants){
        const options=pool.filter(i=>{
            const id=i.system.identifier
            return titles[id] && !has(id) && (basic.has(id) || warlock && eligible(i,entry.level,has,ctx.blastAt))
        })
        if(!options.length){
            ctx.origin.notes.add("Таинственный адепт · нет новых доступных воззваний")
            continue
        }
        const id=ctx.pick(entry.key+"-invocation","Таинственное воззвание · ур. "+entry.level,
            options.map(i=>({id:i.system.identifier,label:titles[i.system.identifier]})))
        entry.decisions.invocation=id
        const item=ctx.add(options.find(i=>i.system.identifier===id))
        item.name=titles[id]
        ;(item.flags["rebreya-gen"]??={}).learnedInvocation=entry.key
        if(warlock || id==="fiendish-vigor")grantPactSpells(ctx,item,entry.level)
        else if(id==="thief-of-five-fates")ctx.origin.notes.add("Вор пяти судеб · требуется ячейка Магии договора")
    }
}
