import { Fragment, type ReactNode } from "react"
import { useCurrentLanguage } from "@/core/i18n"

export function Localized({ children }: { children: ReactNode }) {
  const lang = useCurrentLanguage()
  return <Fragment key={lang}>{children}</Fragment>
}
