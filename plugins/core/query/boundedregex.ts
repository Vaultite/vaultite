import vm from "node:vm"
import { z } from "zod"
import { codeOf } from "../../../core/values.ts"
import { ExprError, type RegexRunner } from "./expr.ts"

const LIMIT_MS = 50

export function timeLimited(): RegexRunner | null {
  let context: vm.Context
  try { context = vm.createContext({}) } catch { return null }
  const tooSlow = new WeakSet<RegExp>()
  const said = (re: RegExp) => new ExprError(`the regular expression ${re} takes too long to match: make it simpler`)
  function run<T>(script: vm.Script, answer: z.ZodType<T>, re: RegExp, text: string, to = ""): T {
    if (tooSlow.has(re)) throw said(re)
    Object.assign(context, { re, text, to })
    try { return answer.parse(script.runInContext(context, { timeout: LIMIT_MS })) } catch (e) {
      if (codeOf(e) !== "ERR_SCRIPT_EXECUTION_TIMEOUT") throw e
      tooSlow.add(re)
      throw said(re)
    }
  }
  const TEST = new vm.Script("re.lastIndex = 0, re.test(text)"), REPLACE = new vm.Script("text.replace(re, to)"), SPLIT = new vm.Script("Array.from(text.split(re))")
  const Parts = z.custom<ArrayLike<string>>().transform((parts) => z.array(z.string()).parse(Array.from(parts)))
  return {
    test: (re, text) => run(TEST, z.boolean(), re, text),
    replace: (re, text, to) => run(REPLACE, z.string(), re, text, to),
    split: (re, text) => run(SPLIT, Parts, re, text),
  }
}
