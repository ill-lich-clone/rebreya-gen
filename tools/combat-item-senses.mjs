import assert from "node:assert/strict"
import {trial,opponent} from "./combat-origin-context.mjs"
import {checkMode} from "../scripts/srd/checks.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {startEncounter,travelStep} from "../scripts/combat/scene-combat.mjs"
import {aquaticRespiration} from "../scripts/scene/water.mjs"

export const sensoryGear=new Set(["boots-of-elvenkind","cloak-of-the-bat","eyes-of-the-eagle",
    "cloak-of-elvenkind","cloak-of-the-manta-ray"])

function footsteps(c,on) {
    const {target,actor,state,sim,roller,roundStats}=c
    const scene=captureScene({id:"night",width:900,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
        levels:[{id:"base",elevation:{bottom:0,top:50}}],environment:{globalLight:{enabled:false}}})
    actor.position={x:2,y:2,levelId:"base",elevation:0}
    target.position={x:5,y:2,levelId:"base",elevation:0}
    startEncounter(sim,state,scene)
    assert.ok(!target.engaged)
    assert.ok(travelStep(sim,state,actor,{x:3,y:2,elevation:0,levelId:"base",cost:5},roller,roundStats,()=>30))
    assert.equal(!!target.engaged,!on)
    assert.equal(actor.movementSpent,5)
    assert.equal(!!checkMode(c,actor,"dex",{skill:"ste",activity:"hide"}).advantage,on)
}

function raised(c,manta) {
    const {actor,sim,target,state}=c
    if (manta) {
        assert.equal(actor.movement.swim || 0,60)
        assert.ok(aquaticRespiration(actor))
    } else {
        assert.equal(sim.perception(target,actor,state.options),5)
        assert.ok(checkMode(c,actor,"dex",{skill:"ste",activity:"hide"}).advantage)
    }
}

export function checkSenses(doc,carrier) {
    const key=doc.system.identifier
    const manta=key==="cloak-of-the-manta-ray",boots=key==="boots-of-elvenkind"
    const variants=[null,{quantity:0},{equipped:false},{identified:false},{magicAvailable:false}]
    if (!boots && !manta) variants.push({attuned:false})
    for(const patch of variants) {
        const actor=carrier(doc,{attuned:!boots && !manta,...patch})
        const c=trial(actor,boots?[Object.assign(opponent("foe",7,2),{start:true})]:[])
        const {sim,state,target}=c
        if (boots) {
            footsteps(c,!patch)
            continue
        }
        c.start()
        if (key==="eyes-of-the-eagle") {
            actor.passivePerception=12
            assert.equal(sim.perception(actor,target,state.options),patch?12:17)
            actor.conditions.push({id:"blinded"})
            assert.equal(sim.perception(actor,target,state.options),12)
        } else if (key==="cloak-of-the-bat") {
            assert.equal(!!checkMode(c,actor,"dex",{skill:"ste"}).advantage,!patch)
            assert.ok(!checkMode(c,actor,"dex",{skill:"acr"}).advantage)
        } else {
            const hood=actor.actions.find(a=>a.srd?.key==="adjust-hood")
            assert.equal(!!hood,!patch)
            assert.ok(!aquaticRespiration(actor) && !checkMode(c,actor,"dex",{skill:"ste",activity:"hide"}).advantage)
            if (!hood) continue
            const pools=structuredClone(actor.pools)
            assert.ok(c.cast(hood))
            assert.equal(actor.actionSlotsRemaining,0)
            assert.ok(!actor.bonusSpent && !actor.concentration)
            assert.deepEqual(actor.pools,pools)
            raised(c,manta)
        }
    }
    return manta?"movement":"effect"
}
