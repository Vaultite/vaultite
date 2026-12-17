import { forwardRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react"
import { FileImage, type LucideProps } from "lucide-react"
import type { IconImages } from "../../../core/imageicons.ts"
import { onLook } from "@/core/appearance"
import { useStoreWith } from "@/core/data"
import type { IconType } from "@/core/icons"
import { fileAt, pictures } from "@/core/fileindex"
import { rawUrl } from "@/core/rawurl"
import { isDark } from "@/lib/utils"

function useSource(path?: string) {
  return useStoreWith((store) => {
    if (!store || !path) return
    const file = fileAt(store.files.others, path)
    return file && rawUrl(path, { v: file.mtime })
  })
}

type Options = { surface?: "light" | "dark"; fallback?: ReactNode }
type PictureProps = Omit<LucideProps, "ref"> & Options & { paths: IconImages }

export const Picture = forwardRef<SVGSVGElement, PictureProps>(function Picture({
  paths, surface, fallback, size = 24, color: _c, strokeWidth: _s, absoluteStrokeWidth: _a, ...rest
}, ref) {
  const dark = useSyncExternalStore(onLook, isDark)
  const lightSrc = useSource(paths.light), darkSrc = useSource(paths.dark)
  const onDark = surface ? surface === "dark" : dark
  const [first, second] = onDark && paths.dark ? [darkSrc, lightSrc] : [lightSrc, darkSrc]
  const [failed, setFailed] = useState<string>()
  const [shown, setShown] = useState<string>()
  if (failed && failed !== first) setFailed(undefined)
  const next = first && first !== failed ? first : second
  const sources = shown && shown !== next ? [shown, next] : [next]
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...rest}>
      {!shown && (fallback ?? <FileImage />)}
      {sources.map((src) => src && (
        <image key={src} href={src} width="24" height="24" visibility={src === shown ? "visible" : "hidden"}
          onLoad={() => setShown(src)} onError={() => { if (src === first) setFailed(src) }} />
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
  return <Picture paths={paths} surface={surface} fallback={Previous ? <Previous strokeWidth={props.strokeWidth} /> : fallback} {...props} />
}
