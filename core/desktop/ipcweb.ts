import { z } from "zod"

const checkedByHandler = <T>() => z.custom<T>()

/** Where a web page is (its address), what it's called and what it can do now. */
export type WebPageState = { url: string; title: string; back: boolean; forward: boolean; loading: boolean
  /** Why the page didn't load ("ERR_NAME_NOT_RESOLVED"), until the next load. */
  error?: string
  /** It's playing sound: from its first sound till its media pauses, through quiet scenes; its sound is muted; the app
   *  paused its media (`pause`, till `play` or another page). */
  playing?: boolean; muted?: boolean; paused?: boolean
  /** It's in its player, a window of its own (still its tab's). */
  player?: boolean
  /** Its site's zoom, when it isn't 100% (1.25: 125%). */
  zoom?: number
  /** `error` is a certificate it may go on past (`allow-cert`); its renderer kept crashing (a reload starts it again);
   *  it holds typed, unsent input. Older builds don't say. */
  unsafe?: boolean; crashed?: boolean; typed?: boolean
  /** Its page has painted since it was made (older builds don't say). */
  painted?: boolean
  /** The colour at the top of the page, as #rrggbb, when the page bar can match it. */
  barColor?: string
  canvas?: string
  /** The address it was opened with (or last sent to), while only redirects and the page itself have moved it on since:
   *  moved to another container, it starts there again (a sign-in's first pages set cookies its last ones need). */
  opened?: string
  /** The identity provider's site that flow went to sign in with (google.com): another site's sign-in it reached. */
  signIn?: string }
export type WebRect = { x: number; y: number; width: number; height: number; radius?: number }
/** A download in the browser (electron/downloads.ts): bytes so far of `total` (0: unknown). */
export type WebDownload = {
  id: number; name: string; path: string; url: string; profile: string
  state: "progressing" | "paused" | "completed" | "cancelled" | "interrupted"
  received: number; total: number; at: number; done?: number; resumable?: boolean; agent?: boolean; gone?: boolean
}
export type WebPageInfo = WebPageState & { id: number; profile: string; shown: boolean
  /** The id of the tab it's for ("": none, a glance). Older builds don't say. */
  tab?: string; card?: boolean }
export type WebSite = { site: string
  /** Signed in (its login cookie says so), and who as when the site says. Older builds don't say `signed`. */
  signed?: boolean; account?: string
  /** Other accounts signed in beside `account` (Google's), its picture (a data URL). Older builds don't say. */
  more?: string[]; avatar?: string
  /** Other sites the same login signs in to (YouTube and google.<country> with Google), shown as one row. */
  with?: string[]
  /** When a page of it was last visited in these logins (ms). */
  last?: number
  /** No page of it was opened in these logins: its cookies came with other sites' pages (trackers). */
  other?: boolean }
/** A session of Claude Code on the web (electron/cloud.ts, which says what each is): `updated` in ms, `url` its page,
 *  `profile` the logins it was read with, `account` its organization's id; older builds say only these. */
export type CloudSession = { id: string; title: string; state: "running" | "waiting" | "idle"; updated: number; url: string; profile: string; account?: string
  summary?: string; outcome?: "done" | "input" | "review"; unread?: boolean; created?: number
  repos?: { repo: string; branch?: string }[]; origin?: "web" | "cli" | "phone"; remote?: boolean
  pr?: { number: number; url: string; state: "open" | "draft" | "merged" | "closed" } }
/** A claude.ai organization whose sessions are read: its name (a personal one's: its login's email), and the logins
 *  (profiles) it's in. */
export type CloudAccount = { id: string; label: string; profiles: string[] }
/** `signedIn`: a profile named is signed in to claude.ai (from its cookies: nothing asked); the rest once read. `base`:
 *  claude.ai's address (a test's stand-in has its own; older builds don't say). */
export type CloudState = { signedIn: boolean; accounts: CloudAccount[]; sessions: CloudSession[]; base?: string }
type GoAction = "back" | "forward" | "reload" | "hard-reload" | "devtools" | "back-address" | "forward-address" | "stop" | "load" | "focus" | "mute"
  | "unmute" | "pip" | "zoom-in" | "zoom-out" | "zoom-reset" | "print" | "history" | "go-to" | "allow-cert" | "source" | "duplicate" | "pause" | "play"
type PointerAt = { type: "mouseMove" | "mouseDown" | "mouseUp" | "mouseLeave" | "mouseWheel"; x: number; y: number
  button?: "left" | "middle" | "right"; clickCount?: number; dx?: number; dy?: number; keys?: ("alt" | "control" | "meta" | "shift")[] }

export const WEB = {
  /** Show tab `tab`'s page over `rect`, or hidden (null): the one it has, else a new one at `url`. No tab (a glance):
   *  a new one, ended when released. Shown again: `focused` when it had the keyboard as it was hidden. */
  "web:open": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<WebRect | null>(), checkedByHandler<string>().optional(), checkedByHandler<string>().optional()]), result: z.custom<{ id: number; state: WebPageState; focused?: boolean }>() },
  /** Move it over `rect`, or hide it (null). Shown again: `focused` when it had the keyboard as it was hidden (builds
   *  from before answer nothing). */
  "web:place": { args: z.tuple([checkedByHandler<number>(), checkedByHandler<WebRect | null>()]), result: z.custom<{ focused?: boolean; shown?: boolean; bounds?: WebRect } | undefined>() },
  /** Its tab went to the background (a tab or workspace switch): hidden, kept for the tab's next `open`. */
  "web:release": { args: z.tuple([checkedByHandler<number>()]), result: z.unknown() },
  /** Tab `tab` closed, left this window or stopped showing a web page: its page ends. `moved`: it went on in another of
   *  this vault's windows, which takes the page, live, as it shows it (older builds end it). */
  "web:close": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<boolean>().optional()]), result: z.unknown() },
  /** `back-address`, `forward-address`: where Back or Forward would go. `history`: `{ at, entries: [{ i, url, title }] }`,
   *  `go-to` entry `url` (its i). `allow-cert`, `duplicate`, `pause`, `play`. `zoom-*`: answers `{ host, zoom }`. */
  "web:go": { args: z.tuple([checkedByHandler<number>(), checkedByHandler<GoAction>(), checkedByHandler<string>().optional()]), result: z.unknown() },
  /** Find `text` in the page, answered by `found` events: `next` goes on from the match it's at (`forward` false: back),
   *  else it's a new search; "" stops. Older builds don't have it. */
  "web:find": { args: z.tuple([checkedByHandler<number>(), checkedByHandler<string>(), checkedByHandler<{ next?: boolean; forward?: boolean; matchCase?: boolean }>().optional()]), result: z.unknown() },
  /** Into its player, a window of its own its main video fills (`fullScreen`: full screen on a Space of its own), or back in its tab
   *  (`on` false). Older builds don't have it. */
  "web:player": { args: z.tuple([checkedByHandler<number>(), checkedByHandler<boolean>(), checkedByHandler<boolean>().optional()]), result: z.unknown() },
  /** Its HTML as rendered now, and where it is. */
  "web:html": { args: z.tuple([checkedByHandler<number>()]), result: z.custom<{ url: string; title: string; html: string }>() },
  /** A picture of it as it's shown now (JPEG; null when it isn't shown). Older builds don't have it. */
  "web:shot": { args: z.tuple([checkedByHandler<number>()]), result: z.custom<Uint8Array | null>() },
  /** Tab `tab`'s last picture of `url` in `profile` (JPEG, its size in CSS px), shown in its place while its page comes
   *  back (a relaunch, a closed tab reopened); null while its page is there. Older builds don't have it. */
  "web:frame": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<string>(), checkedByHandler<string>()]), result: z.custom<{ data: Uint8Array; width: number; height: number } | null>() },
  /** A page in a card of the window's own page: the ticket its <webview>'s `partition` carries, good once and for 10 s. */
  "web:card": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<string>(), checkedByHandler<string>()]), result: z.string() },
  "web:card-page": { args: z.tuple([checkedByHandler<string>()]), result: z.custom<{ id: number; state: WebPageState }>() },
  "web:card-picture": { args: z.tuple([checkedByHandler<number>(), checkedByHandler<string>()]), result: z.custom<Uint8Array | null>() },
  "web:card-close": { args: z.tuple([checkedByHandler<number>(), checkedByHandler<string>()]), result: z.custom<Uint8Array | null>() },
  /** The titles tabs' pages last had, by address: a tab not loaded yet keeps its name. Older builds don't have it. */
  "web:titles": { args: z.tuple([]), result: z.custom<Record<string, string>>() },
  /** An address (http, https, mailto) in the system browser. */
  "web:external": { args: z.tuple([checkedByHandler<string>()]), result: z.unknown() },
  /** The app's shortcuts with ⌘, ⌃ or ⌥ (`modifiedSteps`): pressed in a page, they come back as `key` events. */
  "web:keys": { args: z.tuple([checkedByHandler<string[]>()]), result: z.unknown() },
  /** Show a downloaded file in Finder. */
  "web:reveal": { args: z.tuple([checkedByHandler<string>()]), result: z.unknown() },
  /** This Mac's downloads, newest first (electron/downloads.ts). Older builds don't have it. */
  "web:downloads": { args: z.tuple([]), result: z.custom<WebDownload[]>() },
  /** Do something to download `id` (cancel, pause, resume, retry, open, show, forget), or to them all (`null`: clear,
   *  folder). Answers whether it could. */
  "web:download": { args: z.tuple([checkedByHandler<number | null>(), checkedByHandler<string>()]), result: z.boolean() },
  /** This window's pages: on screen in a tab (`shown`) or their tab's in the background. */
  "web:list": { args: z.tuple([]), result: z.custom<WebPageInfo[]>() },
  /** The sites a profile keeps cookies for, signed-in ones first, then the latest visited, with the account where the
   *  app knows how to ask. */
  "web:sites": { args: z.tuple([checkedByHandler<string>()]), result: z.custom<WebSite[]>() },
  /** Who's signed in to a site in each of these profiles (null: nobody, never used, locked, or no way to ask), each
   *  answering within moments. */
  "web:who": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<string[]>()]), result: z.custom<Record<string, { account: string; more?: string[] } | null>>() },
  /** Sign out of a site in a profile: its cookies and storage go, its open pages reload. */
  "web:forget": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<string>()]), result: z.unknown() },
  /** Move a login (its sites' cookies) to another profile, or copy it (`copy`): not ok when the site there names nobody
   *  after (it keeps its login elsewhere), then left as it was. Older builds don't have it. */
  "web:move": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<string>(), checkedByHandler<string[]>(), checkedByHandler<boolean>()]), result: z.custom<{ ok: boolean; account?: string }>() },
  /** A login (its sites' cookies) sealed for another Mac's app, by its key, for its profile `to`: only that app opens it
   *  (Machines; the servers pass it on). Older builds don't have it. */
  "web:seal": { args: z.tuple([checkedByHandler<string>(), checkedByHandler<string[]>(), checkedByHandler<string>(), checkedByHandler<string>()]), result: z.string() },
  /** Claude Code on the web's sessions in the profiles named, read with their logins once `read` (the user's yes), told
   *  from now on as `cloud` events, news as `session` ones. Older builds take nothing and answer the sessions. */
  "web:cloud": { args: z.tuple([checkedByHandler<{ profiles: string[]; read: boolean; hidden: string[] }>()]), result: z.custom<CloudState | CloudSession[]>() },
  /** A cloud session archived, back from the archive, or renamed (`value`: its new title) on claude.ai. Older builds
   *  don't have it. */
  "web:cloud-act": { args: z.tuple([checkedByHandler<"archive" | "unarchive" | "rename">(), checkedByHandler<string>(), checkedByHandler<string | { account: string }>().optional()]), result: z.custom<{ ok: boolean }>() },
  /** The window over its pages while something covers one (null: under them): "app" takes the pointer (a menu, a drag),
   *  "through" leaves what lands on a page to it (beside a toast, the mini player), passed on with `pointer`. */
  "web:raise": { args: z.tuple([checkedByHandler<"app" | "through" | null>()]), result: z.unknown() },
  /** The app's background (#rrggbb): what a new page shows till its first page comes in. Older builds don't have it. */
  "web:look": { args: z.tuple([checkedByHandler<string>()]), result: z.unknown() },
  /** The pointer over page `id` while the window lets it through: where in the page (CSS pixels), what it did, the keys
   *  held. */
  "web:pointer": { args: z.tuple([checkedByHandler<number>(), checkedByHandler<PointerAt>()]), result: z.unknown() },
  /** Something of the window's was focused: the keyboard comes to the window from a page that has it (its id), if one
   *  does (else null). */
  "web:take": { args: z.tuple([]), result: z.custom<number | null>() },
  /** Icons (data URLs) by key: a site's by its host without "www.", a page's own by host and first path segment
   *  ("google.com/maps", only where it differs from its site's); "" for none yet. Older builds don't have it. */
  "web:icons": { args: z.tuple([checkedByHandler<string[]>()]), result: z.custom<Record<string, string>>() },
  /** Ask a feature of the browser engine (electron/browser/: blocking, extensions, history...) by its name. Older
   *  builds don't have it. */
  "web:engine": { args: z.tuple([checkedByHandler<string>()]).rest(z.unknown()), result: z.unknown() },
}
