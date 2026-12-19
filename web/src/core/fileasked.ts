import { isHiddenPath } from "../../../core/fileprops.ts"

export const fileAsked = (path: string) => `path=${encodeURIComponent(path)}${isHiddenPath(path) ? "&hidden=1" : ""}`
export const saveTo = (path: string) => (isHiddenPath(path) ? { path, hidden: true } : { path })
