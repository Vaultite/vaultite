import { Fragment, type ReactNode } from "react"

export function WithParts({ text, parts }: { text: string; parts: Record<string, ReactNode> }) {
  return <>{text.split(/\{(\w+)\}/).map((piece, i) => <Fragment key={i}>{i % 2 ? parts[piece] ?? `{${piece}}` : piece}</Fragment>)}</>
}
