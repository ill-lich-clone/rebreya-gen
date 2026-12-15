import {effect} from "./core.mjs"
import {strengthScore,loseStrength} from "./giant-strength.mjs"
import {kill} from "./instant-death.mjs"

export function drainStrength(ctx,target) {
    const before=strengthScore(target)
    const loss=Math.min(before,ctx.roller.die(4))
    if (loss>=before && effect(target,"death-ward")) {
        kill(ctx,target) // Consumes the ward, negating the lethal effect.
        return
    }
    loseStrength(target,ctx.state,loss)
    const strength=strengthScore(target)
    ctx.sim.emit(ctx.state,"strengthDrain",ctx.actor,{targetId:target.id,loss,strength})
    if (strength<=0) kill(ctx,target)
}
