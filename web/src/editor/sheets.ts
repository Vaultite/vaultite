import { StyleModule } from "style-mod"

const firstWithRules = new Map<string, StyleModule>()
function oneForSameRules(m: StyleModule) {
  const rules = m.getRules(), first = firstWithRules.get(rules)
  if (!first) firstWithRules.set(rules, m)
  return first ?? m
}

const mountEachObject = StyleModule.mount
StyleModule.mount = (root, modules, options) => mountEachObject(root, [modules].flat().map(oneForSameRules), options)
