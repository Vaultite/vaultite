import { FiltersEngine, Request } from "@ghostery/adblocker"
import { check } from "../lib.ts"
import { withoutMisread } from "../../../electron/browser/adblock-rules.ts"

const MISREAD = String.raw`
/^https:\/\/[0-9a-z]{6,12}\.(?:com|de|in)(?:\/[a-z]{2,10}){1,3}(?:\?id=\d+)?$/$script,xhr,3p,match-case,from=~edu|~gov,to=com|de|in,ipaddress=/^64\.120\.116\.15[34]$/
/^https:\/\/[0-9a-z]{6,12}\.(?:com|de|in)(?:\/[a-z]{2,10}){1,3}(?:\?id=\d+)?$/$script,3p,match-case,header=etag:/^W\/"[0-9a-z]+-[0-9a-zA-Z]+(?:\/[0-9a-zA-Z]+)?"$/,from=~edu|~gov,to=com|de|in
/^https:\/\/[-a-z]{8,}\.com\/[f-j][-0-9A-Z_a-z]{2,}\/[0-9A-Za-z][-\/0-9A-Z_a-z]{115,132}$/$script,xhr,3p,match-case,to=com,method=get,header=X-Request-ID:/^[0-9a-f]{32}$/
/^https?:\/\/[^\/]+\/_fd$/$xhr,1p,strict1p,header=X-Request-Id:/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
||link.theplatform.com/s/*/media*=rotten_tomatoes_video$xhr,removeparam=/^((?!SMIL|formats).)*$/`.trim().split("\n")
const KEPT = String.raw`
/^https:\/\/[a-z]{7}\.com\/\d{7}\.js$/$script,3p,to=com
/^https:\/\/ads\.example\.net\/\d+$/
/\/pay\$ad=\d+$/
/ads/banner.js$script
||doubleclick.net^$third-party
@@||example.org/ads/banner.js$script
example.com##.ad
example.com##+js(rpnt, script, /\$a=1;$b,c$/, x)`.trim().split("\n")

const all = [...MISREAD, ...KEPT].join("\n")
check("shields: rules whose options Ghostery can't find are dropped, every other line is kept", withoutMisread(all) === KEPT.join("\n"), withoutMisread(all))

const blocks = (list: string) => {
  const engine = FiltersEngine.parse(list)
  return (url: string) => engine.match(Request.fromRawDetails({ url, type: "script", sourceUrl: "https://example.com/" })).match
}
const ORDINARY = ["https://example.com/index.js", "https://example.com/model.js", "https://alice.workers.dev/assets/app.js", "https://cdn.example.de/a.js"]
const ADS = ["https://ad.doubleclick.net/tag.js", "https://example.com/ads/banner.js", "https://ads.example.net/123", "https://example.com/pay$ad=1"]
const raw = blocks(all), ours = blocks(withoutMisread(all))
check("shields: Ghostery still misreads them (once it doesn't, adblock-rules.ts can go)", ORDINARY.some(raw))
check("shields: ordinary addresses with \"de\" in them load", !ORDINARY.some(ours), ORDINARY.filter(ours))
check("shields: ads are still blocked", ADS.every(ours), ADS.filter((u) => !ours(u)))
