import {weapon} from "./equipment.mjs"

export const activity=(_id,mode="melee",name)=>({_id,name,activation:{type:"action"},type:"attack",
    range:{units:"self",override:false},attack:{type:{value:mode,classification:"weapon"}},
    damage:{includeBase:true,parts:[]}})
export function gear(props,values={},dice="1d6",extra={}){
    const ranged=props.includes("lchFirearmAmmunition")
    const id=ranged?"ptest":"mtest"
    const hit=activity(ranged?"lchFirearmAtk001":"lchMeleeAttack01",ranged?"firearm":"melee","Атака")
    const [number,denomination]=dice.split("d").map(Number)
    const doc=weapon(id,dice,props,{type:{value:ranged?"martialR":"martialM",baseItem:id},
        actionType:undefined,damage:{base:{number,denomination,types:["piercing"],bonus:""}},
        range:ranged?{value:20,long:60,units:"ft"}:{reach:5,units:"ft"},
        activities:{[hit._id]:hit,...extra}})
    doc.flags={"rebreya-main":{sourceType:"gear",managed:true,gearId:id,lichWeaponPropertyValues:values}}
    return doc
}
