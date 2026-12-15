import { validResult, expectedParticipants } from "./run-result.mjs"
import { requestReplay } from "./async-replay.mjs"
import { EncounterSimulator,clampInteger } from "../combat-simulator.mjs"

let nextId=0
const moduleWorker = url=>new Worker(url,{type:"module"})
export function workerLimit() {
    return Math.max(1,Math.min(8,(globalThis.navigator?.hardwareConcurrency || 4)-1))
}

export class SeriesController {
    constructor({simulator,iterations=simulator.options.iterations,workerCount="auto",chunkSize=simulator.options.chunkSize,
        workerFactory=moduleWorker,onProgress,onComplete,progressSummary=true}={}) {
        const {scene,options,combatants}=simulator
        this.id=++nextId
        this.seed=options.seed || globalThis.crypto?.randomUUID?.() || String(Date.now())+"-"+this.id
        this.input=structuredClone({scene,combatants,options:{...options,seed:this.seed,showDebugRun:false}})
        // Preserve the original choice for replays only. No per-choice log
        // computations are needed while collecting statistics.
        this.runInput=options.showDecisionReasons
            ? {...this.input,options:{...this.input.options,showDecisionReasons:false}} : this.input
        this.simulator=new EncounterSimulator(this.runInput)
        this.expected=expectedParticipants(this.simulator)
        this.progressSummary=progressSummary
        this.iterations=clampInteger(iterations,1,100000,100)
        this.stats=this.simulator.createStats(this.iterations)
        this.chunkSize=clampInteger(chunkSize,1,1000,20)
        const max=workerFactory===moduleWorker ? workerLimit() : 8
        this.workerCount=Math.min(this.iterations,workerCount==="auto"?max:clampInteger(workerCount,0,max,0))
        Object.assign(this,{workerFactory,onProgress,onComplete})
        this.received=new Uint8Array(this.iterations)
        this.workers=new Set()
        this.next=0
        this.lastUpdate=-Infinity
        this.fallback=false
        this.cancelled=false
        this.finished=false
        this.maxLocalMs=0
    }
    get completed() { return this.stats.totals.completed }

    start() {
        if (this.promise) return this.promise
        this.promise=new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject})
        if (this.cancelled) this.finish()
        else if (this.workerCount===0) this.local()
        else {
            try {
                for (let i=0;i<this.workerCount && this.next<this.iterations;i++) {
                    const worker=this.workerFactory(new URL("./worker.mjs",import.meta.url))
                    this.workers.add(worker)
                    worker.onmessage=({data})=>this.receive(worker,data)
                    worker.onerror=worker.onmessageerror=event=>{
                        event.preventDefault?.()
                        if(this.workers.has(worker)) this.recover(event.message)
                    }
                    worker.postMessage({type:"init",series:this.id,input:this.runInput})
                    this.dispatch(worker)
                }
            } catch(error) { this.recover(error.message) }
        }
        return this.promise
    }

    dispatch(worker) {
        const index=this.next
        if(index>=this.iterations) return
        const size=Math.min(this.chunkSize,Math.ceil((this.iterations-index)/this.workerCount))
        const end=this.next=index+size
        worker.range={index,end,pending:size}
        this.watch(worker)
        worker.postMessage({type:"run",series:this.id,index,end})
    }
    watch(worker) {
        clearTimeout(worker.timer)
        worker.timer=setTimeout(()=>this.recover("Нет ответа от потока расчёта"),30000)
    }
    receive(worker,data) {
        if(this.finished || !this.workers.has(worker) || data?.series!==this.id || data.type!=="result") return
        const {index,result}=data
        const range=worker.range
        if(!Number.isInteger(index) || index<range.index || index>=range.end || this.received[index]) return
        if (!validResult(result,this.input.options.maxRounds,this.expected))
            return this.recover("Исполнитель вернул неполный результат")
        try { this.record(result,index) }
        catch(error) { return this.finish(error) }
        if(this.finished) return
        try {
            if(--range.pending===0) {
                clearTimeout(worker.timer)
                this.dispatch(worker)
            } else this.watch(worker)
        } catch(error) { this.recover(error.message) }
    }
    record(result,index) {
        this.stats.add(result,index)
        this.received[index]=1
        const now=performance.now()
        const last=this.completed===this.iterations
        let progress
        if(this.onProgress && (last || now-this.lastUpdate>150)) {
            this.lastUpdate=now
            progress=this.progress(this.progressSummary)
            this.onProgress(progress)
        }
        if(last) this.finish(null,progress?.summary)
    }
    progress(full=true,summary) {
        return {completed:this.completed,total:this.iterations,percent:this.completed/this.iterations*100,
            ...(full ? {summary:summary??this.stats.summary()}:{}),seed:this.seed,cancelled:this.cancelled,fallback:this.fallback,
            workers:this.fallback?0:this.workerCount,reason:this.reason}
    }
    stop() {
        clearTimeout(this.timer)
        this.current=null
        for(const worker of this.workers) {
            clearTimeout(worker.timer)
            worker.onmessage=worker.onerror=worker.onmessageerror=null
            worker.terminate()
        }
        this.workers.clear()
    }
    recover(reason) {
        if(this.finished || this.fallback) return
        this.fallback=true
        this.reason=reason
        this.stop()
        this.next=0
        this.local()
    }
    local() {
        if (this.finished) return
        this.timer=setTimeout(()=>{
            const start=performance.now(),end=this.completed+this.chunkSize
            try {
                while(!this.finished && this.next<this.iterations && this.completed<end) {
                    const index=this.next
                    if(this.received[index]) {this.next++; continue}
                    this.current??=this.simulator.steps(index)
                    const step=this.current.next()
                    if(step.done) {
                        this.current=null
                        this.next++
                        if (!validResult(step.value,this.input.options.maxRounds,this.expected))
                            throw new Error("Неполный результат локального боя")
                        this.record(step.value,index)
                    }
                    if(performance.now()-start>=10) break
                }
                this.maxLocalMs=Math.max(this.maxLocalMs,performance.now()-start)
                if (!this.finished && this.next>=this.iterations)
                    throw new Error("Число принятых боёв не совпало с размером серии.")
                if(!this.finished) this.local()
            } catch(error) { this.finish(error) }
        },0)
    }
    cancel() {
        this.cancelReplay?.()
        if (this.finished) return
        this.cancelled=true
        if (this.promise) this.finish()
    }
    finish(error,summary) {
        if(this.finished) return
        this.finished=true
        this.stop()
        if(error) return this.reject(error)
        try {
            if (this.completed) {
                const partial=this.completed!==this.iterations
                this.firstRun=partial ? this.received.indexOf(1)+1 : 1
                this.lastRun=partial ? this.received.lastIndexOf(1)+1 : this.iterations
            }
            const p=this.progress(true,summary)
            this.onComplete?.(p)
            this.resolve(p)
        } catch(err) { this.reject(err) }
    }
    replayIndex(which) {
        const index=typeof which==="number"?which:this.stats[which]
        if(!Number.isInteger(index) || !this.received[index]) throw new RangeError("Нет такого завершённого прогона.")
        return index
    }
    async replayAsync(which="typical") {
        const index=this.replayIndex(which)
        this.cancelReplay?.()
        return requestReplay(this,index,++nextId,new URL("./worker.mjs",import.meta.url))
    }
    replay(which="typical") {
        const index=this.replayIndex(which)
        const sim=new EncounterSimulator({...this.input,options:{...this.input.options,showDebugRun:true}})
        return sim.runOnce(index)
    }
}
