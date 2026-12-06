import { z } from "zod"

/** A Mac app, by its bundle id. */
export type AppInfo = { bundle: string; name: string; path?: string; pid?: number
  /** A running app's windows on this Space, by number (the main one first). */
  windows?: { wid: number; title: string }[] }
/** Why an app's window couldn't be shown: no Accessibility permission, no such app, no window came, the helper failed,
 *  the window is on another desktop (Space), the app is Vaultite itself. */
export type AppProblem = "trust" | "missing" | "window" | "helper" | "reopen" | "space" | "self"
type Shown = { ok: boolean; why?: AppProblem; wid?: number; title?: string }
const rect = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number(), radius: z.number().optional() })

/** Answers are the Swift helper's, typed, not checked. */
export const APPS = {
  /** Apps running (with a Dock icon) and installed. */
  "apps:list": { args: z.tuple([]), result: z.custom<{ running: AppInfo[]; installed: AppInfo[] }>() },
  /** Whether this app may move other apps' windows (Accessibility); `prompt` asks macOS to ask. */
  "apps:trusted": { args: z.tuple([z.boolean().optional()]), result: z.custom<{ trusted: boolean }>() },
  /** An app's window over `rect` (opening the app if needed), or out of sight (null): `wid` if it's still there, else
   *  one not in a tab (0: any). Answers the window it shows, once it's there; `here` false: on another desktop. */
  "apps:show": { args: z.tuple([z.string(), z.number(), rect.nullable()]), result: z.custom<Shown & { here?: boolean }>() },
  /** A web address opened in the app (a browser: in the window it last used, or a new one), answering that window for
   *  a tab to show (`view:app/<bundle>:<wid>`). Older builds don't have it. */
  "apps:open": { args: z.tuple([z.string(), z.string()]), result: z.custom<Shown>() },
  /** Its tab closed: the window goes back where it was (one the app made for the tab is closed, unless `keep`). */
  "apps:release": { args: z.tuple([z.number(), z.boolean().optional()]), result: z.void() },
  /** Close the window as its close button does (the app may ask first); the tab no longer holds it. Older builds don't
   *  have it. */
  "apps:close": { args: z.tuple([z.number()]), result: z.custom<{ ok: boolean }>() },
  /** Apps' icons as PNG data URLs, by bundle id ("" for none). Older builds don't have it. */
  "apps:icons": { args: z.tuple([z.array(z.string())]), result: z.custom<{ icons: Record<string, string> }>() },
  /** The app in front, with the keyboard, that window first; `go` even on another desktop (macOS goes there; the app's
   *  `bundle` when no tab holds the window). */
  "apps:focus": { args: z.tuple([z.number(), z.boolean().optional(), z.string().optional()]), result: z.unknown() },
  /** Let the pointer through the window to the app behind (over a tab) or not. */
  "apps:through": { args: z.tuple([z.boolean()]), result: z.unknown() },
}
/** Close this vault's window and open it again (App windows turned on since it opened). Older builds don't have it. */
export const APPS_REOPEN = {
  "apps:reopen": { args: z.tuple([]), result: z.void() },
}
