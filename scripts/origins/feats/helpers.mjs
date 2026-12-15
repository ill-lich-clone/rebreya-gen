import {choice, feature, skillChoice} from "../fields.mjs"
export const kinds={dragon:"Драконы",aberration:"Аберрации",beast:"Звери",celestial:"Небожители",construct:"Конструкты",
    elemental:"Элементали",fey:"Феи",fiend:"Исчадия",giant:"Великаны",humanoid:"Гуманоиды",monstrosity:"Монстры",
    ooze:"Слизи",plant:"Растения",undead:"Нежить"}
export const emblems=[["inspire","Вдохновение"],["speed","Скорость"],["dread","Устрашение"]]
export const one={uses:1,recovery:"lr"}
export const pb={uses:"pb",recovery:"lr"}
export const effect=(key,params={})=>({effects:[{key,...params}]})
export const skills=(...skills)=>({skills})
export const trained=(skill,fields={})=>({...skills(skill),...fields})
export const choose=(count=1,...skills)=>({skillChoice:skillChoice(count,skills.length?skills:undefined)})
export const alternatives=(id,name,rows)=>({choices:[choice(id,name,rows.map(([key,title,rules])=>feature(key,title,rules)))]})
export const abilityCheck=(key,skills,extra={})=>effect(key,{skills,...extra})
export const natural=(die,type,fields={})=>effect("natural-attack",{die,type,...fields})
export const assume=(note)=>({note})
export const elementChoices=(id,name,types,extra)=>alternatives(id,name,types.map(([id,label])=>[id,label,extra(id)]))
export const elements=[["fire","Огонь"],["cold","Холод"],["acid","Кислота"],["lightning","Электричество"],["thunder","Звук"]]
