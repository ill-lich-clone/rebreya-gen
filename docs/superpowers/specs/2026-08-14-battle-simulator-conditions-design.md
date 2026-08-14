# Battle Simulator P1: Conditions Design

## Goal

Model every base D&D 5e condition as gameplay state in the battle simulator. Conditions must affect both resolution and tactical choice: creatures select targets and movement based on the expected advantage, risk, and damage created by active conditions.

## Scope

The simulator recognizes these conditions: `blinded`, `charmed`, `deafened`, `exhaustion`, `frightened`, `grappled`, `incapacitated`, `invisible`, `paralyzed`, `petrified`, `poisoned`, `prone`, `restrained`, `stunned`, and `unconscious`.

The implementation covers condition application, immunity, source, duration, saving-throw expiry, cloning, debug serialization, Foundry import, UI disclosure, roll resolution, movement, and tactical scoring.

Conditions that Foundry data cannot describe with sufficient information remain visible but non-executable. The simulator must not invent a target, duration, save, or removal rule.

## Architecture

`CombatantModel.conditions` becomes a normalized list of condition instances rather than free-form strings. Each instance contains a canonical id, source combatant/action ids when known, remaining duration, optional end-of-turn save, and import warning metadata.

A single declarative condition-rule map owns the mechanical effects. Query helpers derive effective roll modes, movement limits, action availability, targeting restrictions, damage adjustments, and tactical value from the active instances. No caller mutates condition effects directly.

`conditionImmunities` remains separate static metadata. Applying an immune condition is a no-op with a debug warning. Existing `lifeState` continues to own death and stabilization; `unconscious` is synchronized with a living combatant at zero HP but never replaces `stable`, `unstable`, or `dead`.

## Mechanical Rules

| Condition | Modeled combat effect |
| --- | --- |
| Blinded | Attacks by the creature have disadvantage; attacks against it have advantage. |
| Charmed | Cannot target or damage the condition source; social advantages are outside combat simulation. |
| Deafened | State is retained and disclosed; hearing-only checks are not modeled because the simulator makes none. |
| Exhaustion | Six levels follow 2014 D&D 5e: ability-check disadvantage; speed halved; attack/save disadvantage; HP maximum halved; speed zero; death. |
| Frightened | Disadvantage on attacks while the source is visible; cannot voluntarily reduce distance to the source. |
| Grappled | Speed becomes zero. |
| Incapacitated | No actions, bonus actions, reactions, or concentration continuation. |
| Invisible | Attacks by the creature have advantage; attacks against it have disadvantage unless the attacker has an explicit visibility override. |
| Paralyzed | Incapacitated, speed zero, automatic failure on Strength/Dexterity saves, attacks against it have advantage, and hits from within 5 ft are critical. |
| Petrified | Incapacitated, unaware, speed zero, automatic failure on Strength/Dexterity saves, attacks against it have advantage, resistance to all damage, and immunity to poison/disease damage. |
| Poisoned | Disadvantage on attacks. Ability-check disadvantage is retained for disclosure; ability checks are not modeled. |
| Prone | Attacks by the creature have disadvantage; melee attacks from within 5 ft have advantage; other attacks against it have disadvantage; movement uses crawling speed. |
| Restrained | Speed zero; attacks by the creature have disadvantage; attacks against it have advantage; Dexterity saves have disadvantage. |
| Stunned | Incapacitated, speed zero, automatic failure on Strength/Dexterity saves, and attacks against it have advantage. |
| Unconscious | Incapacitated, prone, speed zero, automatic failure on Strength/Dexterity saves, attacks against it have advantage, and hits from within 5 ft are critical. |

Critical-hit expansion applies every dice-bearing damage part, including Divine Smite. Therefore target/action scoring explicitly values a reachable paralyzed or unconscious target for melee attackers, including spell-slot cost and existing rider availability.

## Lifecycle

Actions may apply a condition only when their imported payload explicitly declares its canonical id. A successful save blocks application. A condition with an end-of-turn save is checked at the affected creature's end turn; success removes it. Fixed durations decrement at the same boundary. Healing removes `unconscious` only when HP becomes positive. Death removes transient conditions; `petrified` and static imported conditions remain in the recorded result snapshot.

Effects with the same condition and source refresh rather than stack. Different sources are retained independently; removing one source leaves the other active.

## Tactical Behavior

Action scoring incorporates condition-adjusted hit chance, save outcome, critical damage, immunity, and target restrictions before ranking candidates. Movement scoring prohibits illegal approach under fear, prevents movement while grappled/restrained/stunned/paralyzed/unconscious/petrified, and evaluates crawl movement while prone.

The simulator favors reachable high-value disabled targets. A melee paladin with an available Divine Smite should prefer a paralyzed enemy over an otherwise comparable enemy because its hit is an automatic critical and doubles the smite dice. The decision log records the decisive condition and resulting expected-damage change.

## Foundry and UI

The adapter imports current Active Effects and activity condition payloads into normalized condition instances, preserving source, duration, and save information when present. It imports condition immunities independently from `traits.ci`.

The UI lists active conditions with their source, duration, and modeled effect summary. It labels a known but mechanically neutral state (currently Deafened) as tracked with no applicable combat rule. It labels incomplete imported payloads as unsupported and does not allow them to execute. Debug snapshots contain the normalized conditions, immunities, and expiration status.

## Error Handling

Unknown condition identifiers, malformed durations, unsupported removal triggers, and missing save DC/ability produce one deduplicated run warning. They do not alter actions, HP, life state, or targeting. A condition application against an immune creature logs the immunity and has no effect.

## Testing

Tests cover every canonical condition's observable combat effect, immunity, application save, expiry, same-source refresh, multi-source retention, clone/reset behavior, Foundry import, UI/debug disclosure, and unsupported payload refusal.

Tactical integration tests prove that: melee attacks prioritize paralyzed/unconscious targets; critical scoring includes Divine Smite dice; fear blocks approach to its source; and movement/action suppression is respected for incapacitated states. Existing P0 contracts for support status, life state, Dodge, AoE membership, action economy, and unsupported input remain green.

## Non-Goals

This phase does not add reactions, legendary/lair/mythic actions, map obstacles, line of sight, area triggers, or additional Haste rules. It does not simulate social, exploration, hearing, disease, or ability-check mechanics that the battle simulator does not otherwise perform.
