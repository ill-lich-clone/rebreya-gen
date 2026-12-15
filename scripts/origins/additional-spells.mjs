// Additional 2014 grants are built locally. The document source is a rules page,
// never a fabricated compendium UUID. Ranges and templates are in feet.
const definitions={
    "absorb-elements":[401,"Поглощение стихий",1,"abj",0,"s",{reaction:true,round:true}],
    "dissonant-whispers":[56,"Диссонирующий шёпот",1,"enc",60,"v",{save:"wis",damage:[3,6,"psychic"],scale:1}],
    "word-of-radiance":[455,"Слово сияния",0,"evo",5,"vm",{save:"con",damage:[1,6,"radiant"],scale:1,onSave:"none"}],
    "dust-devil":[406,"Пылевой вихрь",2,"con",60,"vsm",{focus:1,save:"str"}],
    "shape-water":[414,"Формование воды",0,"trs",30,"vs",{manual:true}],
    "gust":[415,"Шквал",0,"trs",30,"vs",{save:"str",push:5}],
    "ray-of-sickness":[147,"Луч болезни",1,"nec",60,"vs",{attack:true,damage:[2,8,"poison"],scale:1,condition:"poisoned",secondary:"con"}],
    "crown-of-madness":[134,"Корона безумия",2,"enc",120,"vs",{save:"wis",focus:1,condition:"charmed",humanoid:true}],
    "searing-smite":[224,"Палящая кара",1,"evo",0,"v",{bonus:true,focus:1}],
    "branding-smite":[131,"Клеймящая кара",2,"evo",0,"v",{bonus:true,focus:1}],
    "armor-of-agathys":[59,"Доспех Агатиса",1,"abj",0,"vsm",{hour:true}],
    friends:[71,"Дружба",0,"enc",0,"sm",{focus:1,manual:true}],
    "wall-of-water":[376,"Водяная стена",3,"evo",60,"vsm",{focus:10,area:["wall",30,1]}],
    hex:[312,"Сглаз",1,"enc",90,"vsm",{bonus:true,focus:60}],
    "blade-ward":[101,"Защита от оружия",0,"abj",0,"vs",{round:true}],
    "cause-fear":[462,"Вызов страха",1,"nec",60,"v",{save:"wis",focus:1,condition:"frightened"}],
    "aganazzars-scorcher":[397,"Пекло Аганаззара",2,"evo",30,"vsm",{save:"dex",area:["line",30,5],damage:[3,8,"fire"],scale:1}],
    earthbind:[413,"Узы земли",2,"trs",300,"v",{save:"str",focus:1}],
    "maximilians-earthen-grasp":[383,"Земляная хватка Максимилиана",2,"trs",30,"vsm",
        {focus:1,save:"str",onSave:"none",damage:[2,6,"bludgeoning"],condition:"restrained"}],
    "tidal-wave":[403,"Приливная волна",3,"con",120,"vsm",{area:["line",30,10],save:"dex",damage:[4,8,"bludgeoning"],condition:"prone"}],
    "warding-wind":[381,"Защитный ветер",2,"evo",0,"v",{focus:10,area:["radius",10]}],
    "wither-and-bloom":[3948,"Увядание и цветение",2,"nec",60,"vsm",{area:["sphere",10],save:"con",damage:[2,6,"necrotic"],scale:1}],
    "mind-spike":[469,"Пронзание разума",2,"div",60,"s",{focus:60,save:"wis",damage:[3,8,"psychic"],scale:1}],
    "tashas-mind-whip":[3053,"Психическая плеть Таши",2,"enc",90,"v",{round:true,save:"int",damage:[3,6,"psychic"]}],
    "gift-of-gab":[1922,"Подарок болтуна",2,"enc",0,"vsm",{reaction:true,manual:true}],
    "aura-of-vitality":[3,"Аура живучести",3,"evo",0,"v",{focus:1,area:["radius",30]}],
    "aura-of-life":[4,"Аура жизни",4,"abj",0,"v",{focus:10,area:["radius",30]}],
    "aura-of-purity":[5,"Аура очищения",4,"abj",0,"v",{focus:10,area:["radius",30]}],
    "beast-sense":[76,"Животные чувства",2,"div","touch","s",{focus:60,manual:true,ritual:true}],
    "conjure-barrage":[268,"Призыв заграждения",3,"con",0,"vsm",{save:"dex",area:["cone",60],damage:[3,8,"piercing"]}],
    "elemental-weapon":[339,"Стихийное оружие",3,"trs","touch","vs",{focus:60,object:true}],
    "compelled-duel":[37,"Вызов на дуэль",1,"enc",30,"v",{bonus:true,focus:1,save:"wis"}]
}
export const extraSpellRule=id=>Object.hasOwn(definitions,id)?definitions[id][6]:undefined

export const additionalSchool=id=>Object.hasOwn(definitions,id)?definitions[id][3]:undefined
export function additionalSpell(id){
    if(!Object.hasOwn(definitions,id))return
    const [number,name,level,school,range,components,rule]=definitions[id]
    const source=String(number).padStart(4,"0")
    const _id="genSpellData"+source
    const activityId="genSpellCast"+source
    const a={_id:activityId,type:rule.attack?"attack":rule.save?"save":"utility",name:"Наложить",
        activation:{override:false},range:{override:false},target:{override:false},duration:{override:false},
        consumption:{spellSlot:level>0,targets:[]},effects:[]}
    if(rule.attack)a.attack={ability:"spellcasting",bonus:"",type:{value:"ranged",classification:"spell"}}
    if(rule.save)a.save={ability:[rule.save],dc:{calculation:"spellcasting",formula:""}}
    if(rule.damage){
        const [count,die,type]=rule.damage
        const part={number:count,denomination:die,types:[type],bonus:"",scaling:{mode:"whole",number:rule.scale??0}}
        a.damage={parts:[part],...rule.save && {onSave:rule.onSave??"half"}}
    }
    const properties=Array.from(components,c=>({v:"vocal",s:"somatic",m:"material"})[c])
    if(rule.focus)properties.push("concentration")
    if(rule.ritual)properties.push("ritual")
    const duration=rule.hour || rule.focus===60?{value:"1",units:"hour"}:
        rule.focus?{value:String(rule.focus),units:"minute"}:rule.round?{value:"1",units:"round"}:{units:"inst"}
    const [shape,size,width]=rule.area??[]
    const target=shape?{template:{units:"ft",type:shape,size:String(size),width:width?String(width):""},affects:{type:""}}:
        {template:{},affects:{type:rule.object?"object":range?"creature":"self",count:"1"}}
    const url="https://dnd.su/spells/"+number+"-"+id+"/"
    return {_id,type:"spell",name,img:"icons/svg/book.svg",effects:[],
        flags:{"rebreya-gen":{url,catalogId:"origin-spell-"+id}},
        system:{identifier:id,level,school,source:{book:"DnD.su",rules:"2014"},target,properties,duration,
            description:{value:'<p><a href="'+url+'">Правила · DnD.su 2014</a></p>'},
            activation:{type:rule.bonus?"bonus":rule.reaction?"reaction":"action",value:1},
            range:range==="touch"?{units:"touch"}:range?{value:String(range),units:"ft"}:{units:"self"},
            uses:{max:"",spent:0,recovery:[]},activities:{[activityId]:a}}}
}

// Grant documents use their own stable catalog IDs. They never claim an SRD pack UUID.
const extraRules=new Map()
function combat(id,extra={}){
    const [number,name,level,,range,,r]=definitions[id]
    const [shape,size,width]=r.area??[]
    const [n,die,damage]=r.damage??[]
    const family=r.attack?"attack":n?"save":"grant"
    extraRules.set(id,Object.freeze({id:"genSpellData"+String(number).padStart(4,"0"),type:"spell",name,level,
        family,range:range==="touch"?5:range||0,slot:r.bonus?"bonus":"action",ability:r.save,
        damage,dice:n?n+"d"+die:undefined,scale:r.scale??0,shape,size,width,
        score:n?n*(die+1)/2:8,concentration:!!r.focus,rounds:r.hour?600:r.focus?r.focus*10:1,
        status:"active",reason:"Заклинание происхождения",...extra}))
}
for(const id of ["dissonant-whispers","ray-of-sickness","aganazzars-scorcher","tidal-wave","mind-spike","tashas-mind-whip",
    "conjure-barrage","wither-and-bloom","gust"])combat(id)
combat("maximilians-earthen-grasp",{repeat:true})
combat("earthbind",{score:14})
combat("word-of-radiance",{count:20})
combat("dust-devil",{family:"zone",score:10,kind:"sphere",radius:5,dice:"1d8",damage:"bludgeoning",when:"end",scale:1})
combat("cause-fear",{family:"condition",condition:"frightened",repeatSave:"wis"})
export const grantSpellRule=key=>extraRules.get(key)
export function grantedSpell(item){
    if(item.type!=="spell" || item.system?.source?.rules!=="2014")return
    const key=item.system.identifier,rule=extraRules.get(key)
    const flag=item.flags?.["rebreya-gen"]
    if(!rule || flag?.catalogId!=="origin-spell-"+key || flag.origin && flag.origin.grant!==key ||
        item._stats?.compendiumSource || item.flags?.core?.sourceId)return
    const acts=item.system?.activities
    const all=acts?.contents??(acts instanceof Map?[...acts.values()]:Object.values(acts??{}))
    if(!all.some(a=>!a.disabled && a.type!=="forward"))return
    return {key,id:rule.id,type:rule.type,level:rule.level,status:rule.status,reason:rule.reason}
}

for(const id of ["searing-smite","branding-smite","armor-of-agathys","blade-ward"])
    combat(id,{self:true,score:id==="blade-ward"?4:id==="armor-of-agathys"?9:12})
combat("elemental-weapon",{ally:true,score:10})

for(const id of ["aura-of-purity","aura-of-life","aura-of-vitality"])
    combat(id,{self:true,shape:undefined,size:0,range:30,repeat:id==="aura-of-vitality",score:12})

combat("compelled-duel",{family:"condition",score:8})
combat("crown-of-madness",{family:"condition",condition:"charmed",repeatSave:"wis",score:16})

combat("warding-wind",{self:true,shape:undefined,size:0,score:10})

combat("wall-of-water",{shape:undefined,size:0,score:9})
