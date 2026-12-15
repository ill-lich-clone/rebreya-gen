import {validHandSelection,handProp,handModes} from "../srd/hand-source.mjs"
import {diseases,validDisease} from "../srd/contagion.mjs"
import {alterations,validAlteration} from "../srd/alter-self.mjs"
import {validSizeChoice} from "../srd/size-change.mjs"
import {summoningItem} from "../srd/summon-item-sources.mjs"
import {changeForm,formOptions} from "./form-options.mjs"
import {beastForm} from "../srd/beast-forms.mjs"
import {validPassword} from "../srd/faithful-hound.mjs"
import {enhancements,validEnhancement} from "../srd/enhance-ability.mjs"

function option(action) {
    if (!action?.executable || action.disabled) return
    if (action.srd?.key==="adjust-hood") return "hoodUp"
    if (action.srd?.key==="contagion") return "disease"
    if (action.srd?.key==="arcane-hand") return "handMode"
    if (action.srd?.key==="alter-self" && !action.srd.follow) return "alterMode"
    if (action.srd?.key==="enlarge-reduce") return "sizeMode"
    if (beastForm(action.srd?.key)) return "formProfile"
    if (summoningItem(action.srd?.key)?.preparation) return "readyForSummoning"
    if (action.srd?.key==="enhance-ability") return "ability"
    if (action.srd?.key==="faithful-hound") return "houndPassword"
}

function changeHand(action,value,objects) {
    const {srd}=action, index=value.indexOf("|")
    const mode=index<0 ? value || undefined : value.slice(0,index)
    const detail=index<0 ? undefined : value.slice(index+1)
    if (index>=0 && (!detail || !["fist","push"].includes(mode))) return false
    const data={handMode:mode,handDirection:mode==="push" ? detail : undefined,objectId:mode==="fist" ? detail : undefined}
    if (!validHandSelection(data,objects) || Object.entries(data).every(([k,v])=>srd[k]===v)) return false
    for(const [k,v] of Object.entries(data)) {
        if (v) srd[k]=v
        else delete srd[k]
    }
    return true
}

function handOptions({handMode,handDirection,objectId},objects) {
    const selected=(handMode ?? "")+(handDirection?"|"+handDirection:objectId?"|"+objectId:"")
    const values=[["","Автоматически"],...Object.entries(handModes)]
    for(const [dir,title] of Object.entries({n:"север",ne:"северо-восток",e:"восток",se:"юго-восток",s:"юг",sw:"юго-запад",w:"запад",nw:"северо-запад"}))
        values.push(["push|"+dir,handModes.push+" · "+title])
    for(const o of objects??[]) if (handProp(o)) values.push(["fist|"+o.id,handModes.fist+" · "+(o.name || o.id)])
    return {selected,values}
}

export function changeSpellChoice(action,field,value,actor,member,party,objects) {
    if (!field || typeof value!=="string") return false
    const type=option(action)
    if (type==="formProfile") return changeForm(actor,action,field,value,member,party)
    if (field!==type) return false
    if (type==="handMode") return changeHand(action,value,objects)
    if (type==="sizeMode") {
        const {srd}=action, index=value.indexOf("|")
        const sizeMode=index<0 ? value || undefined : value.slice(0,index)
        const objectId=index<0 ? undefined : value.slice(index+1)
        if (!validSizeChoice({sizeMode,objectId,metamagic:srd.metamagic}) ||
            objectId && !objects?.some(o=>o.id===objectId) ||
            sizeMode===srd.sizeMode && objectId===srd.objectId) return false
        if (sizeMode) srd.sizeMode=sizeMode
        else delete srd.sizeMode
        if (objectId) srd.objectId=objectId
        else delete srd.objectId
        return true
    }
    if (type==="readyForSummoning" || type==="hoodUp") {
        if (value!=="" && value!=="yes" || Boolean(action.srd[field])===Boolean(value)) return false
        action.srd[field]=value==="yes"
        return true
    }
    const valid=field==="disease" ? validDisease : field==="ability" ? validEnhancement : field==="alterMode" ? validAlteration : validPassword
    if (value && !valid(value) || (action.srd[field]??"")===value) return false
    if (value) action.srd[field]=value
    else delete action.srd[field]
    return true
}

export function spellOptions(action,i,j,escapeAttribute,actor,party,objects) {
    if (action.srd?.key==="boots-of-speed")
        return '<div class="ttg-summon-options">Удвоенная скорость ходьбы, провоцированные атаки по владельцу с помехой. До 100 раундов суммарно. Повторный щелчок выключает эффект.</div>'
    if (action.srd?.key==="wings-of-flying")
        return '<div class="ttg-summon-options">Командное слово даёт полёт 60 футов на час. Повторное слово убирает крылья. В тишине команда недоступна.</div>'
    if (action.srd?.dose?.kind==="climbing")
        return '<div class="ttg-summon-options">На час скорость лазания равна скорости ходьбы. При лазании проверки Силы (Атлетика) с преимуществом.</div>'
    const field=option(action)
    if (!field || i==null || j==null) return ""
    if (field==="formProfile") return formOptions(actor,action,i,j,escapeAttribute,party)
    if (field==="handMode") {
        const {selected,values}=handOptions(action.srd,objects)
        const choices=values.map(([value,label])=>'<option value="'+escapeAttribute(value)+'"'+
            (value===selected?' selected':'')+'>'+escapeAttribute(label)+'</option>')
        return '<div class="ttg-summon-options"><label>Команда длани<select data-spell-choice="handMode" data-index="'+
            i+'" data-action-index="'+j+'">'+choices.join("")+'</select></label></div>'
    }
    if (field==="sizeMode") {
        const {sizeMode,objectId,metamagic}=action.srd
        const selected=(sizeMode??"")+(objectId?"|"+objectId:"")
        const values=[["","Автоматически"],["reduce","Уменьшить противника"]]
        if (metamagic!=="heightened-spell") {
            values.push(["enlarge","Увеличить союзника или себя"],["self-enlarge","Увеличить себя"],["self-reduce","Уменьшить себя"])
            for (const o of objects??[]) if (o.id) {
                const name=o.name || o.id
                values.push(["enlarge|"+o.id,"Увеличить предмет · "+name],["reduce|"+o.id,"Уменьшить предмет · "+name])
            }
        }
        const choices=values.map(([value,label])=>'<option value="'+escapeAttribute(value)+'"'+
            (value===selected?' selected':'')+'>'+escapeAttribute(label)+'</option>')
        return '<div class="ttg-summon-options"><label>Изменение размера<select data-spell-choice="sizeMode" data-index="'+
            i+'" data-action-index="'+j+'">'+choices.join("")+'</select></label></div>'
    }
    if (field==="readyForSummoning" || field==="hoodUp") {
        const label=field==="hoodUp" ? "Капюшон поднят до боя" : summoningItem(action.srd.key).preparation
        return '<div class="ttg-summon-options"><label>'+escapeAttribute(label)+
            '<select data-spell-choice="'+field+'" data-index="'+i+'" data-action-index="'+j+'">'+
            '<option value="">Нет</option><option value="yes"'+(action.srd[field]?' selected':'')+
            '>Да</option></select></label></div>'
    }
    if (field==="houndPassword") {
        return '<div class="ttg-summon-options"><label>Пароль верного пса<input type="text" maxlength="64" '+
            'placeholder="Известен союзникам" data-spell-choice="houndPassword" data-index="'+i+'" data-action-index="'+j+
            '" value="'+escapeAttribute(action.srd.houndPassword)+'"></label></div>'
    }
    const selected=action.srd[field]
    const alter=field==="alterMode"
    const label=field==="disease" ? "Болезнь" : alter?"Смена обличья":"Улучшение характеристики"
    const options=Object.entries(field==="disease" ? diseases : alter ? alterations : enhancements).map(([value,label])=>
        '<option value="'+value+'"'+(value===selected?' selected':'')+'>'+label+'</option>')
    return '<div class="ttg-summon-options"><label>'+label+'<select data-spell-choice="'+field+'" data-index="'+
        i+'" data-action-index="'+j+'"><option value="">Автоматически</option>'+options.join("")+'</select></label></div>'
}
