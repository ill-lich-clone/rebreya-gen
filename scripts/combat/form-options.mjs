import {beastForm,beastOptions,eligibleForm,giantType,insectLimit,validFormTarget,memberForm} from "../srd/beast-forms.mjs"
import {profileFor} from "../srd/summon-catalog.mjs"
import {formLabel} from "../srd/forms.mjs"
import {cr} from "./summon-options.mjs"

function allowed(key,actor,p) {
    if (!actor || p?.kind!=="beast") return false
    if (key==="giant-insect") return giantType(p.key)
    // For Polymorph the legal CR depends on the actual recipient.
    return key==="polymorph" || key==="true-polymorph" || eligibleForm(key,actor,p)
}

const idOf=t=>t.tokenId || t.id || t.baseId
const groupMember=(actor,t)=>t.team===actor.team && !t.dead && t.srd?.willing!==false && idOf(t)
export function changeForm(actor,action,field,value,member,party=[]) {
    const srd=action.srd, key=srd.key
    if (key==="animal-shapes" && field==="formSelf") {
        if (value!=="" && value!=="yes" || Boolean(srd.formSelf)===Boolean(value)) return false
        if (value) srd.formSelf=true
        else delete srd.formSelf
        return true
    }
    if (key==="polymorph" && field==="formTarget") {
        if ((srd.formTarget??"")===value || value && !validFormTarget(value)) return false
        if (!value) delete srd.formTarget
        else srd.formTarget=value
        return true
    }
    if (!beastForm(key) || field!=="formProfile") return false
    const profile=profileFor(value)
    if (value && !allowed(key,actor,profile)) return false
    if (member!=null) {
        if (key!=="animal-shapes" || !member || !party.some(t=>groupMember(actor,t)===member)) return false
        const map=srd.formProfiles ?? {}
        if (!value ? !Object.hasOwn(map,member) : profileFor(map[member])===profile) return false
        if (value) srd.formProfiles={...map,[member]:profile.key}
        else {
            delete map[member]
            if (!Object.keys(map).length) delete srd.formProfiles
        }
        return true
    }
    if (!value ? !srd.formProfile : profileFor(srd.formProfile)===profile) return false
    if (value) srd.formProfile=profile.key
    else delete srd.formProfile
    return true
}

function memberOptions(actor,party,srd,i,j,escape,options) {
    const attrs=' data-index="'+i+'" data-action-index="'+j+'"'
    const list="ttg-beasts-"+i+"-"+j
    const fields=[]
    for (const t of party) {
        const id=groupMember(actor,t)
        if (!id || t===actor && !srd.formSelf) continue
        const selected=profileFor(memberForm(srd,t))?.key ?? ""
        fields.push('<label>'+escape(t.name)+'<input type="text" list="'+list+'" data-spell-choice="formProfile"'+attrs+
            ' data-member="'+escape(id)+'" placeholder="Общий выбор" value="'+selected+'"></label>')
    }
    return '<label>Превращать себя<select data-spell-choice="formSelf"'+attrs+'><option value="">Нет</option>'+
        '<option value="yes"'+(srd.formSelf?' selected':'')+'>Да</option></select></label>'+
        (fields.length ? '<details><summary>Отдельные облики</summary><datalist id="'+list+'">'+options+
            '</datalist>'+fields.join("")+'</details>' : "")
}

export function formOptions(actor,action,i,j,escape,party=[]) {
    const {key,formProfile}=action.srd
    const current=profileFor(formProfile)
    const index=globalThis.game?.packs?.get?.("dnd5e.monsters")?.index
    const options=beastOptions.filter(p=>allowed(key,actor,p)).map(p=>{
        const label=(index?.get?.(p.id)?.name || formLabel(p))+
            (key==="giant-insect" ? " · до "+insectLimit[p.key.slice(6)] : "")+" · ПО "+cr(p.cr)+(p.fly?" · полёт":"")+
            (p.swim?(p.waterOnly?" · вода":" · плавание"):"")+(!p.canFight?" · без атаки":"")
        return '<option value="'+p.key+'"'+(current===p?" selected":"")+'>'+escape(label)+'</option>'
    })
    const missing=formProfile && !allowed(key,actor,current)?'<option selected disabled>Недоступно</option>':""
    const side=key==="polymorph" ? '<label>Цель превращения<select data-spell-choice="formTarget" data-index="'+
        i+'" data-action-index="'+j+'"><option value="">Автоматически</option>'+
        '<option value="ally"'+(action.srd.formTarget==="ally"?" selected":"")+'>Союзник или вы</option>'+
        '<option value="enemy"'+(action.srd.formTarget==="enemy"?" selected":"")+'>Противник</option></select></label>' : ""
    const choices=options.join("")
    const group=key==="animal-shapes" ? memberOptions(actor,party,action.srd,i,j,escape,choices) : ""
    return '<div class="ttg-summon-options">'+side+'<label>'+(key==="giant-insect"?"Вид на сцене":"Облик зверя")+'<select data-spell-choice="formProfile" data-index="'+
        i+'" data-action-index="'+j+'">'+missing+'<option value="">Автоматически</option>'+choices+'</select></label>'+group+'</div>'
}
