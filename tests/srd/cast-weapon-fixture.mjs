import {check,item} from "./magic-weapon-fixture.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"
import {main} from "./reaction-fixture.mjs"

export {check}
export async function held(key="staff-of-power",{owner="wizard",patch={},change,viaMain=false,extras=[]}={}) {
    const doc=await item(key,patch)
    if (viaMain) main(doc)
    const hero={id:"user",name:"H",type:"character",items:[doc,...extras,{id:"class",type:"class",system:{identifier:owner,levels:5}}],
        system:{details:{level:5},attributes:{prof:3,hp:{value:90,max:90},ac:{calc:"default"},spellcasting:"int"},
            abilities:{str:{value:14,mod:2},dex:{value:14,mod:2},int:{value:16,mod:3}}}}
    change?.(doc,hero)
    const source=JSON.stringify(hero)
    const actor=imported(hero)
    const actions=actor.actions.filter(a=>a.sourceId===doc.id)
    const spells=actions.filter(a=>a.srd?.device && a.executable && !a.disabled)
    const attacks=actions.filter(a=>a.type==="attack" && !a.disabled)
    const attack=attacks.find(a=>!a.tags.includes("ranged"))
    return {...trial(actor),hero,doc,source,actions,spells,attacks,attack,pool:"uses:"+doc.id}
}
