import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react"
import { z } from "zod"
import { ArrowDown, ArrowUp, FileText, Mic, Plus } from "lucide-react"
import { activeFile, type FieldKeys, isMac, offeredCommand, runCommandById, useCommandKeys, useDictation, useGiveKeys, usePluginSettings } from "@vaultite"
import { sendMoment } from "../live"
import { unsent } from "../overlaykit"
import { placeName } from "./words"

const TALK = new Map([["control_option", "⌃⌥"], ["fn", "fn"], ["right_option", "Right ⌥"], ["right_command", "Right ⌘"]])
const Keys = z.array(z.string()).catch(["control_option"])

function useMicTip() {
  const [settings] = usePluginSettings("companion")
  const talk = Keys.parse(settings?.keys).flatMap((k) => TALK.get(k) ?? [])[0]
  const keys = useCommandKeys("dictation:start")
  return [`Dictate${keys ? ` ${keys}` : ""}`, isMac && talk ? `Talk: hold ${talk}` : ""].filter(Boolean).join(" · ")
}

function usePhoneKeys(field: RefObject<HTMLTextAreaElement | null>, send: () => void, on: boolean) {
  const now = useRef(send)
  useLayoutEffect(() => { now.current = send })
  const keys = useMemo<FieldKeys>(() => ({ label: "Ask", owns: (el) => el === field.current, keys: () => [{ name: "send", label: "Send", run: () => now.current() }] }), [field])
  useGiveKeys(on ? keys : null)
}

function Attach({ attached, setAttached }: { attached: string | null; setAttached: (p: string | null) => void }) {
  const open = activeFile()?.path, note = open?.endsWith(".md") ? open : null
  const tip = attached ? "Don't attach the note" : note ? `Attach ${placeName(note)}` : "Open a note to attach it"
  return (
    <button type="button" className="lg-fbtn" onClick={() => setAttached(attached ? null : note)} disabled={!note && !attached} data-attached={attached ? "" : undefined}
      aria-label={attached ? "Don't attach the note" : "Attach the open note"} data-tip={tip}>
      <Plus strokeWidth={2} />
    </button>
  )
}

export function Composer({ name, onSent, onLast, latest, fit }: { name: string; onSent: (text: string, path?: string) => void; onLast: () => void
  latest?: () => void; fit: string }) {
  const [text, setText] = useState(""), [attached, setAttached] = useState<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const dictating = useDictation((d) => !!d && !!field.current && !!d.target.owns?.(field.current))
  const tip = useMicTip(), dictates = !!offeredCommand("dictation:start")
  useLayoutEffect(() => { const f = field.current; if (f) { f.style.height = "auto"; f.style.height = `${f.scrollHeight}px` } }, [text])
  const send = () => {
    const said = text.trim()
    if (!said) return
    if (!sendMoment(attached ? { kind: "ask", agent: name, text: said, path: attached } : { kind: "ask", agent: name, text: said })) return unsent()
    setText("")
    onSent(said, attached ?? undefined)
    setAttached(null)
  }
  usePhoneKeys(field, send, fit === "phone")
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() }
    else if (e.key === "ArrowUp" && !text) { e.preventDefault(); onLast() }
  }
  return (
    <div className="lg-foot" data-log-composer>
      <div className="lg-column relative">
        {latest && <button type="button" className="lg-latest" onClick={latest} data-latest><ArrowDown strokeWidth={2.25} />Latest</button>}
        {attached && <div className="lg-attached" data-attached><FileText strokeWidth={2} />With {placeName(attached)}</div>}
        <div className="lg-field" data-ask-line>
          <Attach attached={attached} setAttached={setAttached} />
          <textarea ref={field} value={text} rows={1} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} enterKeyHint="send" placeholder={`Ask ${name}`} aria-label={`Ask ${name}`} />
          {dictates && <button type="button" className="lg-fbtn" onClick={() => { field.current?.focus(); runCommandById("dictation:start") }} data-on={dictating || undefined} aria-label="Dictate" data-tip={tip} data-mic><Mic strokeWidth={2} /></button>}
          {text.trim() && <button type="button" className="lg-fbtn lg-send" onClick={send} aria-label="Send" data-send><ArrowUp strokeWidth={2.5} /></button>}
        </div>
      </div>
    </div>
  )
}
