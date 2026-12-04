import "./people.ts"
import { plugin } from "./self.ts"
import { agents, failedAt, key } from "./state.ts"
import { who } from "./args.ts"

plugin.around("companion", async (call, next) => {
  try {
    return await next()
  } catch (e) {
    const name = who(call.params)
    if (!(call.who.client ?? "").startsWith("app") && agents.has(key(name))) failedAt(name)
    throw e
  }
})
