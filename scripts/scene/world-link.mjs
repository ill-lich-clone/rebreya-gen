// Run-local links stay outside structured snapshots and worker payloads.
const worlds=new WeakMap()
export const linkWorld=(actor,world)=>worlds.set(actor,world)
export const worldFor=actor=>worlds.get(actor)
