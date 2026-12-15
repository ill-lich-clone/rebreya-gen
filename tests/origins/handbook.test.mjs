import test from "node:test"
import assert from "node:assert/strict"

import {featByHeading} from "../../scripts/origins/feats.mjs"
import {describeParts} from "../../scripts/origins/coverage.mjs"

test("Внебоевые преимущества остаются на листе и не обещают бесплатного применения в бою",()=>{
    for(const [ix,part] of [[623,/настройк/],[733,/Костей Хитов/],[337,/перевязка/i],[1242,/ингредиент/],
        [740,/ремесл/],[2170,/инструмент/],[2046,/отдыха/],[1796,/ритуал/]]){
        const p=featByHeading.get(ix)
        const chosen=[p,...(p.choices??[]).map(c=>c.options[0])]
        const html=describeParts(chosen,{},15)
        assert.match(html,/На листе/,p.name)
        assert.match(html,part,p.name)
    }
})
test("Объём сведений о существах и скрытый смысл речи не подменяются бонусом к боевому броску",()=>{
    for(const ix of [604,248]){
        const report=[]
        const html=describeParts([featByHeading.get(ix)],{},20,report)
        assert.match(html,/Решает мастер/)
        assert.deepEqual(report.map(r=>r.status),["manual"])
    }
})

test("Активные черты с решением мастера называют конкретное условие, без общей заглушки",()=>{
    for(const v of featByHeading.values())if(v.status==="active")
        assert.doesNotMatch(v.note??"",/Условие применения проверяет мастер/,v.name)
    assert.match(featByHeading.get(48).note,/ритуал/i)
    assert.match(featByHeading.get(2133).note,/свитк/i)
})
