import {summoningItem} from "../srd/summon-item-sources.mjs"
import {findAvailableSpellSlotForAction} from "../combat-simulator.mjs"
import {callOptions} from "../srd/summoning.mjs"
import {profileFor} from "../srd/summon-catalog.mjs"

const elements=[["air","Воздух"],["earth","Земля"],["fire","Огонь"],["water","Вода"]]
const modes=[["raise","Поднять из тел и костей"],["renew","Продлить контроль"]]
export const cr=x=>x>0 && x<1?"1/"+Math.round(1/x):x
const options=(actor,action)=>callOptions(action.srd.key,
    (action.consumesSpellSlot && findAvailableSpellSlotForAction(actor,action)) || action.srd.level || action.spellLevel,
    action.srd.summonCount,action.srd.summonElement)
const selected=srd=>profileFor(srd.summonProfile)?.key ?? srd.summonProfile

export function changeSummon(actor,action,field,value) {
    if (!action?.srd || action.srd.fixedSummon || !action.executable || action.disabled) return false
    const srd=action.srd, key=srd.key
    const data=options(actor,action)
    if (field==="summonCount" && data?.groups.length) {
        if (value!=="" && !data.groups.some(t=>String(t.base)===value)) return false
        value=value===""?undefined:Number(value)
    } else if (field==="summonElement" && key==="conjure-elemental") {
        if (value && !elements.some(([id])=>id===value)) return false
    } else if (field==="summonProfile" && data) {
        if (value && !data.profiles.some(p=>p.key===value)) return false
        if (value===selected(srd)) return false
    } else if (field==="summonMode" && key==="animate-dead") {
        if (value && !modes.some(([id])=>id===value)) return false
    } else return false
    if ((value||undefined)===srd[field]) return false
    if (value) srd[field]=value
    else delete srd[field]
    if (srd.summonProfile && (field==="summonElement" || field==="summonCount") &&
        !options(actor,action).profiles.some(p=>p.key===selected(srd))) delete srd.summonProfile
    return true
}

function deviceHint(d,actor,action) {
    const {srd}=action
    if (d.figurine) {
        const n=srd.figurines??1
        const cost=action.costs?.[0]
        const left=actor.pools?.[cost?.key]??cost?.remaining
        const stock=Number.isFinite(left) ? "Осталось зарядов — "+left+". " : ""
        const who=d.pair ? (n===2 ? "Два льва" : "Один лев") : d.label
        const duration=d.hourly ? "за начатый час" : "на "+(d.rounds/600)+" ч"
        let detail=""
        if (d.pacifist) detail="Не атакует. ИИ не вызывает это существо для боя."
        if (d.defendOnly) detail="Кошмар сражается только для самозащиты. У доброго владельца 10% риска неподчинения. Переходы между планами не разыгрываются."
        if (d.hourly) detail="Для повторного использования нужно подобрать статуэтку."
        if (d.onyx) detail="Видит невидимых в пределах 60 футов."
        if (d.mental) detail="Получает мысленные приказы на том же плане."
        if (d.profile==="raven") detail="Доставку посланий симулятор не разыгрывает."
        if (d.hourly || d.defendOnly || d.pacifist || d.profile==="giant-goat") detail+=" Верховая езда не разыгрывается."
        return who+" · "+n+(n===1?" заряд ":" заряда ")+duration+". "+stock+"Действие и командное слово. "+
            "Для возврата нужны касание, действие и командное слово. "+detail.trim()
    }
    if (d.table) return "Вид зверя определяет к8. Он действует в ваш ход. На приказ одному зверю нужно бонусное действие."
    if (d.horn) {
        const amount=d.horn+"к4+"+d.horn
        const lacks={sim:"простым оружием",med:"средними доспехами",mar:"воинским оружием"}
        return srd.trained ? amount+" берсерков на час. В тишине рог не действует." :
            "Нет владения "+lacks[d.requires]+". "+amount+" берсерков нападут на вас. ИИ не использует этот рог."
    }
    const kind={earth:"Земляной",water:"Водяной",fire:"Огненный",air:"Воздушный"}[d.profile?.split("-")[0]]
    return kind+" элементаль. Нужна концентрация. "+(d.gem ? "Камень расходуется." :
        d.ground ? "Нужны командное слово и контакт с землёй." : "Нужно командное слово.")
}

export function summonOptions(actor,action,i,j,scene,escape) {
    if (!action?.srd || i==null || j==null || !actor || !action.executable || action.disabled) return ""
    const {srd}=action, {key}=srd
    const device=summoningItem(key)
    if (device) return '<p class="ttg-sim-detail-note">'+escape(deviceHint(device,actor,action))+'</p>'
    if (srd.fixedSummon) return '<p class="ttg-sim-detail-note">'+(srd.summonElement==="air"?
        "Только воздушный элементаль. Нужен куб воздуха со стороной 10 футов.":
        "Только огненный элементаль. Нужен куб огня со стороной 10 футов.")+'</p>'
    if (key==="animate-objects") return '<p class="ttg-sim-detail-note">'+(scene?
        "Нужны немагические предметы сцены или брошенные вещи. Приказ расходует бонусное действие.":
        "Бой без карты предполагает доступные крошечные предметы. Приказ расходует бонусное действие.")+'</p>'
    const data=options(actor,action)
    if (!data && key!=="animate-dead") return ""
    const controls=[]
    function select(field,title,automatic,rows) {
        const current=field==="summonProfile"?selected(srd):srd[field]
        const option=([value,label])=>'<option value="'+value+'"'+(value===current?" selected":"")+'>'+escape(label)+'</option>'
        const missing=current!=null && !rows.some(([v])=>v===current)?'<option selected disabled>Недоступно</option>':""
        controls.push('<label>'+title+'<select data-index="'+i+'" data-action-index="'+j+'" data-summon="'+field+'">'+
            missing+option(["",automatic])+rows.map(option).join("")+'</select></label>')
    }
    if (key==="animate-dead") select("summonMode","Восставший труп","Автоматически",modes)
    if (key==="conjure-elemental") select("summonElement","Стихия","Из доступных на сцене",elements)
    if (data?.groups.length) select("summonCount","Число существ","Случайно",data.groups.map(
        t=>[t.base,t.count+" × ПО до "+cr(t.limit)]))
    if (data) {
        const index=globalThis.game?.packs?.get?.("dnd5e.monsters")?.index
        const rows=data.profiles.map(p=>[p.key,(index?.get?.(p.id)?.name || p.name)+" · ПО "+cr(p.cr)+
            (p.waterOnly?" · вода":"")+(!p.canFight?" · без атаки":"")])
        select("summonProfile","Существо","Случайно",rows)
    }
    return '<div class="ttg-summon-options">'+controls.join("")+'</div>'
}
