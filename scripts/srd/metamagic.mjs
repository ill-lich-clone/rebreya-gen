import { srdRule } from "./rules.mjs"
import { areaSaves } from "./save-choice.mjs"
import { rollsDamage } from "./spell-damage.mjs"

// These affect a creature exclusively and can only target one at the
// selected level. Upcasts with more targets are checked by priceTwinnedSpell.
const singleCreature=new Set((
    "polymorph hold-person dominate-person hideous-laughter phantasmal-killer dominate-beast irresistible-dance command "+
    "maze dominate-monster charm-person animal-friendship flesh-to-stone hold-monster bestow-curse banishment modify-memory "+
    "blindness-deafness invisibility foresight enhance-ability longstrider mage-armor barkskin protection-from-poison "+
    "guidance stoneskin death-ward true-seeing mind-blank freedom-of-movement resistance heroism sanctuary darkvision "+
    "protection-from-energy protection-from-evil-and-good fly gaseous-form spider-climb jump power-word-stun power-word-kill "+
    "acid-arrow guiding-bolt shocking-grasp eldritch-blast ray-of-frost inflict-wounds chill-touch contagion ray-of-enfeeblement "+
    "revivify warding-bond spare-the-dying lesser-restoration greater-restoration regenerate healing-word heal cure-wounds finger-of-death "+
    "vicious-mockery poison-spray befuddlement sacred-flame blight harm haste greater-invisibility shield-of-faith"
).split(" "))

export function addMetamagic(actor,grants,known,pool,Action) {
    if (!pool) return
    const sources=new Map()
    for (const {item,custom} of grants) {
        if (item.type==="spell" && !custom) sources.set(item.id || item._id,item.system)
    }
    const added=[]
    for (const action of actor.actions) {
        const data=action.srd
        if (!data?.key || data.follow || data.metamagic || !action.tags.includes("spell")) continue
        const sys=sources.get(action.sourceId)
        if (!sys && (!data.device || !action.tags.includes("magicItem"))) continue
        const key=data.key
        const rule=srdRule(key)
        if (!rule) continue
        const units=sys?.range?.units
        const self=rule.self || units==="self" || data.wearerOnly || action.areaOrigin==="self" ||
            ["misty-step","shield","produce-flame","compulsion","thunderwave"].includes(key)
        const level=data.level || action.spellLevel
        const single=!self && action.targetCount===1 && !action.isAoE && singleCreature.has(key) &&
            !(key==="eldritch-blast" && actor.level>=5)
        const touch=units==="touch" || (!units && action.range===5)
        const duration=action.effect?.durationRounds ?? rule.rounds ??
            ({regenerate:600,"false-life":600,aid:4800})[key]
        const option=(meta,eligible,cost,changes={})=>{
            if (!eligible || !known.has(meta)) return
            const choice={...action,...changes,id:action.id+"-"+meta,costs:[...action.costs,{...pool,cost}],
                srd:{...data,metamagic:meta,...(meta==="distant-spell" && {baseRange:action.range}),
                    vocal:data.vocal && meta!=="subtle-spell",somatic:data.somatic && meta!=="subtle-spell"}}
            added.push(Action && Action!==Object ? new Action(choice) : choice)
        }
        option("quickened-spell",action.actionSlot==="action" && !(data.castTurns>1),2,{actionSlot:"bonus"})
        option("heightened-spell",rule.ability || rule.repeatSave || rule.deferredSave,3)
        option("careful-spell",areaSaves(rule,key),1)
        option("empowered-spell",rollsDamage(rule,key),1)
        // Distant Spell never moves a reaction trigger. Only Feather Fall can
        // include additional, more distant creatures after a nearby fall.
        option("distant-spell",!self && !["counterspell","hellish-rebuke"].includes(key) && (touch || action.range>=5),1,
            {range:touch ? 30 : action.range*2})
        option("extended-spell",duration>=10 && duration<=14400,1,action.effect ?
            {effect:{...action.effect,durationRounds:Math.min(14400,duration*2),remainingRounds:Math.min(14400,duration*2)}} : {})
        option("subtle-spell",data.vocal || data.somatic,1)
        option("twinned-spell",single,Math.max(1,level),action.type==="effect" ? {targetCount:2} : {})
    }
    actor.actions.push(...added)
}
