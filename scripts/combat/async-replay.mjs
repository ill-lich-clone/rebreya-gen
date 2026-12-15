import { EncounterSimulator } from "../combat-simulator.mjs"
import { validResult } from "./run-result.mjs"

// Replays share no mutable state with the series. Superseded requests resolve
// to null so a late answer cannot overwrite the current form or replay window.
export function requestReplay(controller,index,series,url) {
    const input={...controller.input,options:{...controller.input.options,showDebugRun:true}}
    return new Promise((resolve,reject)=>{
        let worker,timer,closed=false
        function clear() {
            clearTimeout(timer)
            if (!worker) return
            worker.onmessage=worker.onerror=worker.onmessageerror=null
            worker.terminate()
            worker=null
        }
        function finish(result,error) {
            if (closed) return
            closed=true
            clear()
            controller.cancelReplay=null
            if (error) reject(error)
            else resolve(result)
        }
        controller.cancelReplay=()=>finish(null)
        function local() {
            if (closed) return
            clear()
            let steps
            function next() {
                if (closed) return
                try {
                    const start=performance.now()
                    steps??=new EncounterSimulator(input).steps(index)
                    do {
                        const part=steps.next()
                        if (part.done) return finish(part.value)
                    } while(performance.now()-start<8)
                    timer=setTimeout(next,0)
                } catch(error) { finish(null,error) }
            }
            timer=setTimeout(next,0)
        }

        if (controller.fallback || !controller.workerCount || !controller.finished) return local()
        try {
            const source=worker=controller.workerFactory(url)
            source.onmessage=({data})=>{
                if (source!==worker || data?.series!==series || data.index!==index) return
                const r=data.result
                if (data.type!=="result" || !validResult(r,input.options.maxRounds,controller.expected) ||
                    !Array.isArray(r.events) || !r.events.length || !Array.isArray(r.debugLog)) return local()
                finish(r)
            }
            source.onerror=source.onmessageerror=event=>{
                event.preventDefault?.()
                if (source===worker) local()
            }
            timer=setTimeout(local,30000)
            source.postMessage({type:"init",series,input})
            source.postMessage({type:"run",series,index,end:index+1})
        } catch { local() }
    })
}
