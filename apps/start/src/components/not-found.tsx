import { Link } from "@tanstack/react-router"
import { normalizeCatalogSearch } from "../features/titles/catalog"
import ui from "./bookworm-ui.module.css"
import styles from "./not-found.module.css"

export function NotFoundPage() {
  return <main className={styles.page}>
    <h1>This page is not on the shelf</h1>
    <p>The link may be outdated, or the page may have moved.</p>
    <div className={styles.links}>
      <Link className={ui.button} to="/search-titles" search={normalizeCatalogSearch({})}>Search titles</Link>
      <Link className={`${ui.button} ${ui.outline}`} to="/">Return home</Link>
    </div>
  </main>
}
