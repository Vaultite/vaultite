export const RENAMED = new Map([["view:conversations", "view:companion-log"], ["companion:conversations", "companion:log"]])
export const renamed = (id: string) => RENAMED.get(id) ?? id
export const withRenamedIds = (json: string) => [...RENAMED].reduce((s, [from, to]) => s.replaceAll(`"${from}"`, `"${to}"`), json)
