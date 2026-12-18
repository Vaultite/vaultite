import { forwardRef, useCallback, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react"
import { FileImage, type LucideProps } from "lucide-react"
import type { IconImages } from "../../../core/imageicons.ts"
import { onLook } from "@/core/appearance"
import { useStoreWith } from "@/core/data"
import type { IconType } from "@/core/icons"
import { fileAt, pictures } from "@/core/fileindex"
import { rawUrl } from "@/core/rawurl"
import { cn, isDark } from "@/lib/utils"

function useSource(path?: string) {
  return useStoreWith((store) => {
    if (!store || !path) return
    const file = fileAt(store.files.others, path)
    return file && rawUrl(path, { v: file.mtime })
  })
}

function decode(image: SVGImageElement & { decode?(): Promise<void> }) {
  if (image.decode) return image.decode()
  const probe = new Image()
  probe.src = image.href.baseVal
  return probe.decode()
}

function useDecoded(first?: string, second?: string) {
  const [failed, setFailed] = useState<{ first?: string; second?: string; backup?: string }>()
  const [shown, setShown] = useState<string>()
  const same = failed && failed.first === first && failed.second === second
  if (failed && !same) setFailed(undefined)
  const next = same ? failed.backup : first ?? second
  if (!next && shown) setShown(undefined)
  const pending = useCallback((image: SVGImageElement | null) => {
    if (!image || !next) return
    let current = true
    decode(image).then(
      () => { if (current) setShown(next) },
      () => { if (current) setFailed({ first, second, backup: next !== second ? second : undefined }) },
    )
    return () => { current = false }
  }, [first, second, next])
  const sources = shown && shown !== next ? [shown, next] : [next]
  return { sources, shown, pending, unavailable: !next }
}

type Options = { surface?: "light" | "dark"; fallback?: ReactNode }
type PictureProps = Omit<LucideProps, "ref"> & Options & { paths: IconImages; previous?: ReactNode }

export const Picture = forwardRef<SVGSVGElement, PictureProps>(function Picture({
  paths, surface, fallback, previous, className, size = 24, color: _c, strokeWidth: _s, absoluteStrokeWidth: _a, ...rest
}, ref) {
  const dark = useSyncExternalStore(onLook, isDark)
  const lightSrc = useSource(paths.light), darkSrc = useSource(paths.dark)
  const onDark = surface ? surface === "dark" : dark
  const [first, second] = onDark && paths.dark ? [darkSrc, lightSrc] : [lightSrc, darkSrc]
  const { sources, shown, pending, unavailable } = useDecoded(first, second)
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      className={cn(className, !unavailable && !shown && !previous && "skeleton")} {...rest}>
      {unavailable ? fallback ?? <FileImage /> : !shown && previous}
      {sources.map((src) => src && (
        <image key={src} href={src} width="24" height="24" visibility={src === shown ? "visible" : "hidden"}
          ref={src === shown ? undefined : pending} />
      ))}
    </svg>
  )
})

/** Keep the last icon while the next loads, following the applied theme unless given a fixed surface. */
export function IconSlot({ icon: Icon, surface, fallback, ...props }: ComponentProps<IconType> & Options & { icon: IconType }) {
  const paths = pictures.get(Icon)
  const [Previous, setPrevious] = useState<IconType | undefined>(() => paths ? undefined : Icon)
  if (!paths) {
    if (Previous !== Icon) setPrevious(() => Icon)
    return <Icon {...props} />
  }
  return <Picture paths={paths} surface={surface} fallback={fallback} previous={Previous && <Previous strokeWidth={props.strokeWidth} />} {...props} />
}
