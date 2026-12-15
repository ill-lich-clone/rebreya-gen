import {originById} from "../scripts/origins/selection.mjs"
import {originReference} from "../scripts/origins/registry.mjs"
import { captureScene,createSceneRuntime } from "../scripts/scene/scene.mjs"
import { attachWorld } from "../scripts/combat/scene-combat.mjs"
import { attach } from "../scripts/srd/core.mjs"

const flags=values=>({"rebreya-gen":values})
const region=(id,x,values,levels=[])=>({id,levels,flags:flags(values),
    shapes:[{type:"rectangle",x:x*100,y:500,width:100,height:100}]})

function terrain(key) {
    if (key==="speak-with-plants" || key==="plant-growth") return {
        regions:[{id:"grove",shapes:[{type:"rectangle",x:400,y:0,width:1100,height:1400}],
            behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["plants"]}}]}]
    }
    if (key==="wall-of-stone") return {flags:flags({material:"stone"})}
    if (key==="gate") return {
        levels:[{id:"a",flags:flags({plane:"material"})},{id:"b",flags:flags({plane:"astral"})}],
        regions:[region("in",3,{gate:{destination:"out"}},["a"]),region("out",12,{},["b"])]
    }
    if (["passwall","stone-shape","meld-into-stone","demiplane"].includes(key)) return {
        walls:[{id:"stone",c:[300,0,300,1400],move:20,light:20,sight:20,flags:flags({material:"stone",thickness:key==="meld-into-stone"?10:3})}]
    }
    if (key==="tree-stride") return {
        regions:[region("start",2,{tree:{species:"oak",width:10}}),region("near",12,{tree:{species:"oak",width:10}}),
            region("far",23,{tree:{species:"oak",width:10}})],
        walls:[{id:"divide",c:[500,0,500,1400],move:20,sight:20}]
    }
    if (key==="transport-via-plants") return {
        regions:[region("near",2,{tree:{species:"oak",width:10}}),region("far",12,{tree:{species:"oak",width:10,known:true}})],
        walls:[{id:"divide",c:[500,0,500,1400],move:20,sight:20}]
    }
    if (["mage-hand","thaumaturgy","unseen-servant"].includes(key)) return {
        walls:[{id:"door",c:[600,0,600,1400],move:20,sight:20,light:20,door:1,ds:0}]
    }
    if (["prestidigitation","druidcraft"].includes(key)) return {
        lights:[{id:"flame",x:350,y:550,config:{bright:5,dim:15,animation:{type:"torch"}}}]
    }
    return {regions:[{id:"lake",flags:flags({water:{depth:30,...(key==="water-breathing" && {surface:10})}}),
        shapes:[{type:"rectangle",x:400,y:0,width:1100,height:1100}],
        behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["liquid","plants"]}}]}]}
}

// No resource payment or activation here. Establish only the needed precondition.
export function scenario(ctx) {
    const {key,actor,state,ally,target}=ctx
    const flame=["druidcraft","prestidigitation"].includes(key)
    const dark=flame || ctx.action?.srd?.dimOnly || ["light","continual-flame","daylight","dancing-lights"].includes(key)
    state.scene=captureScene({id:"spell-check",width:2600,height:1400,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:!dark,bright:true}},...terrain(key),
        tiles:key==="animate-objects" || ctx.action?.srd?.key==="telekinetic-ring" ? [{id:"loose",x:900,y:800,width:100,height:100,
            flags:flags({object:{weight:15}})}] : []})
    if (state.scene.objects?.length) state.srdObjects=structuredClone(state.scene.objects)
    state.world=createSceneRuntime(state.scene)
    actor.position={x:2,y:5}
    actor.currentHP=Math.max(1,Math.floor(actor.maxHP/4))
    actor.refuge={sceneId:"spell-check",x:17,y:5}
    actor.senses.darkvision=60
    if (flame) ally.senses.darkvision=60
    actor.AC=12
    if (key==="arcane-hand") actor.currentHP=actor.maxHP // Healthy caster tests the damaging command.
    if (key==="mending") {
        // A humanoid cannot be repaired. Give the ally one real hit die and
        // the specific construct exception, leaving the caster untouched.
        const race=originById.get("dndsu-214")
        const part=race.features.find(p=>p.id==="healing-machine")
        const entry={...part.effects[0],owner:"machine",ref:originReference(part,0,race),taken:1}
        ally.srd.kind=race.type
        ally.srd.origins={id:race.id,source:"dndsu",rules:{[entry.key]:[entry]}}
        ally.pools["hd:d8"]=1
    }
    if (key==="contagion") target.saveBonuses.con=-10
    if (key==="sleep") target.currentHP=10 // 5d8 is 15 on the fixed roll.
    if (["tree-stride","transport-via-plants","mage-hand","thaumaturgy","unseen-servant"].includes(key)) target.position.x=15
    if (key==="gate") {
        actor.position.levelId="a"
        target.position={x:15,y:5,levelId:"b"}
    }
    if (key==="control-water" || key==="plant-growth") target.position.x=10
    if (key==="earthquake") {
        target.position.x=24
        target.saveBonuses.dex=-8
    }
    if (key==="speak-with-plants") ally.position.x=5
    if (key==="shapechange") {
        target.position.x=8
        ally.position.x=7
    }
    if (key==="giant-insect") {
        ally.srd.species="centipede"
        ally.srd.kind="beast"
    }
    if (["animal-friendship","dominate-beast"].includes(key)) {
        target.srd.kind="beast"
        target.srd.intelligence=2
    }
    if (key==="detect-evil-and-good" || key==="dispel-evil-and-good") target.srd.kind="fiend"
    if (key==="revivify" || key==="animate-dead") {
        ally.dead=true
        ally.currentHP=0
        ally.lifeState="dead"
        ally.deathRound=1
    }
    if (key==="spare-the-dying") {
        ally.currentHP=0
        ally.lifeState="unstable"
    }
    if (key==="lesser-restoration") ally.conditions.push({id:"poisoned"})
    if (key==="greater-restoration") ally.conditions.push({id:"exhaustion",level:2})
    if (key==="calm-emotions") ally.conditions.push({id:"frightened"})
    for(const c of state.combatants) {
        c.engaged=true
        attachWorld(state,c)
    }
    state.world.setTokens(state.combatants)
    // A previous observation beyond the wall, distinct from the token's
    // current location and closer to the middle tree than to the last one.
    if (key==="tree-stride") actor.memory.set(target.id,{id:target.id,position:{x:14,y:5},size:{width:1,height:1}})
    if (key==="remove-curse" || key==="dispel-magic") {
        const action={id:"curse",name:"Проклятие",tags:["spell"],spellLevel:3,srd:{key:"bestow-curse"}}
        attach({...ctx,action,actor:target},key==="remove-curse"?ally:target,{remaining:10})
    }
    if (key==="create-or-destroy-water") {
        const action={id:"fog",tags:["spell"],srd:{key:"fog-cloud"}}
        attach({...ctx,action,actor:target},target,{zone:{kind:"fog",radius:20,position:{x:6,y:5}}})
    }
}
