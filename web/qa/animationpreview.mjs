// node web/qa/animationpreview.mjs <base url>, writes: animations off, Natural and Snappy previews play, not with reduced motion (components/SettingPictures.tsx core/animation.ts)
import { apiAt, qa, until } from "./lib/qa.mjs"
import { app } from "./lib/app.mjs"
const { args: [B], browser, check, watch, done } = await qa(import.meta.url, { motion: true })
const api = apiAt(B)
const saved = await api("GET", "config/appearance")
await api("PUT", "config/appearance", { ...saved, theme: "light", animation: "off" })

async function hover(reducedMotion, option) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion })
  const page = watch(await ctx.newPage(), { label: reducedMotion }), ui = app(page)
  await page.goto(`${B}#settings`)
  await page.locator('[data-settings-nav="appearance"]').click()
  await page.locator('[data-settings-row="animation"]:visible').first().waitFor(); await ui.idle()
  await page.locator(`[data-settings-row="animation"] [data-option="${option}"]`).hover()
  const pick = page.locator(`[data-preview-pick="${option}"]`)
  await pick.waitFor({ timeout: 5000 })
  const playing = () => pick.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)
  const appStill = await page.evaluate(() => { const motion = getComputedStyle(document.documentElement).getPropertyValue("--motion").trim(); return { ok: parseFloat(motion) === 0, motion } })
  return { ctx, playing, appStill }
}

for (const option of ["natural", "snappy"]) {
  const { ctx, playing, appStill } = await hover("no-preference", option)
  check(`animations off: hovering ${option} plays its preview`, !!(await until(async () => (await playing()) > 0, 3000)), await playing())
  check("...and the app itself is kept still (its motion lengths are 0)", appStill.ok, appStill)
  await ctx.close()
}
{
  const { ctx, playing } = await hover("reduce", "natural")
  check("reduced motion: the preview shows but doesn't play", (await playing()) === 0, await playing())
  await ctx.close()
}

await api("PUT", "config/appearance", saved)
await done()
