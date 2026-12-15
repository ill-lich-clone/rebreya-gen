// Catalog fragments are data. They never receive a document, combatant or RNG.
export const feature = (id,name,fields={}) => ({id,name,...fields})
export const rule = (key,name,parameters={},fields={}) =>
    feature(key,name,{effects:[{key,...parameters}],...fields})
export const choice = (id,name,options,at=1) => ({id,name,options,at})
export const variant = options => choice("variant","Вариант",options)
export const spell = (id,ability,at=1,uses=0,fields={}) =>
    ({id,ability,at,uses,...(uses ? {recovery:"lr"} : {}),...fields})
export const natural = (id,name,die,type,fields={}) =>
    rule("natural-attack",name,{die,type,...fields},{id})
export const flexible = () => choice("scores","Повышение характеристик",[
    feature("two","Две разные характеристики (+2 и +1)",{flex:[2,1]}),
    feature("three","Три разные характеристики (+1 к каждой)",{flex:[1,1,1]})
])
export const sizeChoice = () => choice("size","Размер",[
    feature("med","Средний",{size:"med"}),feature("sm","Маленький",{size:"sm"})
])
export const mental = ["int","wis","cha"]
export const skillChoice = (count=1,pool) => ({count,pool})
export const freeFeat = () => choice("gift","Черта происхождения",[
    feature("tough","Крепкий",{hpPerLevel:2}),
    rule("alert","Бдительный",{bonus:5,preventSurprise:true}),
    rule("mobile","Подвижный",{bonus:10}),
    rule("grappler","Борец",{},{requires:{abilities:{str:13}}})
])
