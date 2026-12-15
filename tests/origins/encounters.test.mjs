import test from "node:test"
import assert from "node:assert/strict"

import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {originMeetings,goblinMeetings} from "../../tools/origin-encounters.mjs"

const check=existsSync(packDirectory)?test:test.skip

check("Смешанная четвёрка проходит дверь к элементалям и повторяет исход после загрузки",async()=>{
    const [row]=await originMeetings("rock/0/door")
    assert.deepEqual(row.issues,[])
    assert.ok(row.openings>0)
    assert.equal(row.origins.length,4)
    assert.equal(row.feats,2)
    assert.equal(row.replayed,true)
    assert.ok(row.foes.includes("Fire Elemental"))
})

check("Пять новых прегенов на карте гоблинов дают одинаковый результат в симуляторе и обработчике воркера",async()=>{
    const rows=await goblinMeetings([1,5],[5])
    assert.equal(rows.length,2)
    for(const row of rows){
        assert.equal(row.origins.length,5)
        assert.equal(row.enemies,5)
        assert.ok(row.dealt>0)
        assert.ok(row.rounds>=1 && row.rounds<=10)
        assert.equal(row.replayed,true)
    }
    assert.ok(rows.some(r=>r.activations.length))
})
