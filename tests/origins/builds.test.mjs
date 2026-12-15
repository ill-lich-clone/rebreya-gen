import test from "node:test"
import assert from "node:assert/strict"

import {featByHeading,rebreyaFeats} from "../../scripts/origins/feats.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {trialEnvironment} from "../../tools/origin-trials.mjs"
import {buildExample,sourceGap} from "../../tools/origin-builds.mjs"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"

test("Из 400 действующих черт ровно две не могут быть получены через описанные в книге предпосылки",()=>{
    const missing=rebreyaFeats.filter(f=>f.status==="active" && sourceGap(f,rebreyaRaces))
    assert.deepEqual(missing.map(f=>f.ix),[2323,2695])
    assert.match(sourceGap(missing[0],rebreyaRaces),/черновик/i)
    assert.match(sourceGap(missing[1],rebreyaRaces),/дампир/i)
})
test("Примеры используют доступные решения сборщика, включая всю цепочку ауры и цвет луны",{skip:!existsSync(packDirectory)},async()=>{
    try{
        const env=await trialEnvironment()
        for(const ix of [36,342,1334,1965,2262,2306,2493,2759,2840]){
            const feat=featByHeading.get(ix)
            const opts=buildExample(env.options,feat)
            assert.ok(Object.values(opts.choices).includes(feat.id),feat.name)
            const {sheet}=await env.trial(opts,0)
            assert.ok(sheet.items.some(i=>i.flags?.["rebreya-gen"]?.origin?.featId===feat.id))
            if(ix===2262)for(const k of [2225,2230,2235,2250])
                assert.ok(Object.values(opts.choices).includes(featByHeading.get(k).id))
        }
    }finally{delete globalThis.CONFIG;delete globalThis.game}
})
