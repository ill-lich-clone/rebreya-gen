import { EncounterSimulator } from "../combat-simulator.mjs"

let sim, series
self.onmessage = ({data}) => {
    if (data.type === "init") {
        series = data.series
        sim = new EncounterSimulator(data.input)
        return
    }
    if (data.series !== series || data.type !== "run") return
    for (let index=data.index; index<data.end; index++) {
        const result = sim.runOnce(index)
        self.postMessage({type:"result",series,index,result})
    }
}
