import {feature as f,rule as r,choice,variant,flexible} from "../fields.mjs"
import {langs,sight} from "./shared.mjs"

const metals=[
    ["brass","Латунный","fire","line"],["bronze","Бронзовый","lightning","line"],
    ["copper","Медный","acid","line"],["gold","Золотой","fire"],["silver","Серебряный","cold"]]
const chromatics=[
    ["black","Чёрный","acid","line"],["blue","Синий","lightning","line"],["green","Зелёный","poison"],
    ["red","Красный","fire"],["white","Белый","cold"]]
const gems=[
    ["amethyst","Аметистовый","force"],["crystal","Кристаллический","radiant"],["emerald","Изумрудный","psychic"],
    ["sapphire","Сапфировый","thunder"],["topaz","Топазный","necrotic"]]
const all=[...chromatics,...metals]
function ancestry(colors,mode) {
    const modern=colors!==all
    return choice("color","Драконье наследие",colors.map(([id,name,damage,pattern="cone"])=>{
        const shape=modern?(colors===chromatics?"line":"cone"):pattern
        const save=!modern && ["cold","poison"].includes(damage) ? "con" : "dex"
        return f(id,name,{...(modern || mode==="phb" ? {resist:[damage]}:{}),
            effects:[{key:"breath",damage,shape,save,ability:"con",range:shape==="line"?30:15,
                slot:modern?"attack":"action",uses:modern?"pb":1,recovery:modern?"lr":"sr",modern}],
            ...(mode==="chromatic"?{features:[r("chromatic-ward","Цветная защита",{damage,uses:1,recovery:"lr"},{at:5})]}:{})})
    }))
}
export const dragonborn={...langs("draconic"),choices:[variant([
    f("phb","Драконорождённый · PH14",{asi:{str:2,cha:1},choices:[ancestry(all,"phb")]}),
    f("draconblood","Драконокровный · EGW",{...sight,asi:{int:2,cha:1},choices:[ancestry(all)],
        features:[r("forceful-presence","Довлеющее присутствие",{uses:1,recovery:"sr",skills:["itm","per"]})]}),
    f("ravenite","Равенит · EGW",{...sight,asi:{str:2,con:1},choices:[ancestry(all)],
        features:[r("vengeful-assault","Мстительное нападение",{uses:1,recovery:"sr"})]}),
    f("metallic","Металлический · FTD",{choices:[flexible(),ancestry(metals)],
        features:[r("metallic-breath","Металлическое дыхание",{uses:1,recovery:"lr",slot:"attack"},{at:5})]}),
    f("gem","Самоцветный · FTD",{choices:[flexible(),ancestry(gems)],features:[f("mind","Псионический разум"),
        r("gem-flight","Самоцветный полёт",{uses:1,recovery:"lr"},{at:5})]}),
    f("chromatic","Цветной · FTD",{choices:[flexible(),ancestry(chromatics,"chromatic")]})
])]}
