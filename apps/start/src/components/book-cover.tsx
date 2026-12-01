import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react"
import { BookOpen } from "lucide-react"
import { coverCredit } from "./cover-credit"
import styles from "./book-cover.module.css"

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet" | "title"> & {
  src: string | null | undefined
  /** Book title, used to label the placeholder when there is no cover or it fails to load. */
  title: string
}

function responsiveSources(raw: string) {
  try {
    const url = new URL(raw)
    if (url.protocol !== "https:") return undefined
    if (url.hostname === "covers.openlibrary.org" && /-[SML]\.jpg$/.test(url.pathname)) {
      const base = url.pathname.replace(/-[SML]\.jpg$/, "")
      const query = url.search
      return [`${url.origin}${base}-S.jpg${query} 96w`, `${url.origin}${base}-M.jpg${query} 180w`, `${url.origin}${base}-L.jpg${query} 500w`].join(", ")
    }
    if (url.hostname === "books.google.com" && url.pathname === "/books/content" && url.searchParams.has("id")) {
      const candidate = (zoom: number, width: number) => { const next = new URL(url); next.searchParams.set("zoom", String(zoom)); return `${next.toString()} ${width}w` }
      return [candidate(1, 128), candidate(2, 256), candidate(3, 512)].join(", ")
    }
  } catch {
    return undefined
  }
  return undefined
}

/** Shown only when a title has no genuine cover (or its link fails): a plain placeholder, never an invented cover. */
export function CoverFallback({ title, className, width, alt }: { title: string; className?: string; width?: number | string; alt?: string }) {
  const roomy = Number(width ?? 0) >= 120
  return <span className={`${styles.fallback} ${className ?? ""}`} {...(alt ? { role: "img", "aria-label": `${alt} (no cover available)` } : { "aria-hidden": true })} title={roomy ? undefined : `${title}: no cover available`}>
    <BookOpen size={roomy ? 40 : 18} aria-hidden="true" />
    {roomy && <span className={styles.label}>No cover available</span>}
  </span>
}

export function BookCover({ src, title, alt = "", sizes, referrerPolicy = "no-referrer", className, onError, ...props }: Props) {
  const [failed, setFailed] = useState(false)
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => { setFailed(false) }, [src])
  // An image that failed before hydration never fires onError on the client.
  useEffect(() => {
    const element = image.current
    if (element?.complete && element.naturalWidth === 0) setFailed(true)
  }, [src])
  if (!src || failed) return <CoverFallback title={title} className={className} width={props.width} alt={alt} />
  return <img
    {...props}
    ref={image}
    className={className}
    src={src}
    srcSet={responsiveSources(src)}
    sizes={sizes ?? `${props.width ?? 180}px`}
    alt={alt}
    referrerPolicy={referrerPolicy}
    onError={(event) => { setFailed(true); onError?.(event) }}
  />
}

export function CoverCredit({ src }: { src: string | null | undefined }) {
  const credit = coverCredit(src)
  if (!credit) return null
  return <p className={styles.credit}>Cover from <a href={credit.href} target="_blank" rel="noreferrer">{credit.label}</a></p>
}
