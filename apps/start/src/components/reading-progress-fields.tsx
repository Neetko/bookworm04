import styles from "./bookworm-ui.module.css"

type Mode = "pages" | "audiobook"

export function ReadingProgressFields({ mode, current, total, onModeChange, onCurrentChange, onTotalChange }: {
  mode: Mode
  current: number
  total: number
  onModeChange: (mode: Mode) => void
  onCurrentChange: (value: number) => void
  onTotalChange: (value: number) => void
}) {
  const pages = mode === "pages"
  const bounded = Math.min(Math.max(total, 1), Math.max(current, 0))
  const unit = pages ? "pages" : "min"
  return <fieldset className={styles.progressFields}>
    <legend>Reading progress</legend>
    <div className={styles.progressActions} role="group" aria-label="Reading format">
      <button className={`${styles.button} ${pages ? "" : styles.outline}`} type="button" aria-pressed={pages} onClick={() => onModeChange("pages")}>Pages</button>
      <button className={`${styles.button} ${pages ? styles.outline : ""}`} type="button" aria-pressed={!pages} onClick={() => onModeChange("audiobook")}>Audiobook</button>
    </div>
    <div className={styles.progressNumbers}>
      <label>{pages ? "Current page" : "Minutes listened"}<input className={styles.field} type="number" min="0" max={total || undefined} value={current} onChange={(event) => onCurrentChange(Number(event.target.value))} required /></label>
      <label>{pages ? "Total pages" : "Total minutes"}<input className={styles.field} type="number" min="1" max="1000000" value={total} onChange={(event) => onTotalChange(Number(event.target.value))} required /></label>
    </div>
    <label>Progress <span className={styles.progressValue}>{total > 0 ? Math.round(100 * bounded / total) : 0}%</span>
      <input className={styles.slider} type="range" min="0" max={Math.max(total, 1)} value={bounded} onChange={(event) => onCurrentChange(Number(event.target.value))} />
    </label>
    <div className={styles.progressActions}>
      <button className={`${styles.button} ${styles.outline}`} type="button" onClick={() => onCurrentChange(Math.max(0, bounded - 10))}>−10 {unit}</button>
      <button className={`${styles.button} ${styles.outline}`} type="button" disabled={total < 1} onClick={() => onCurrentChange(Math.min(total, bounded + 10))}>+10 {unit}</button>
      <button className={`${styles.button} ${styles.outline}`} type="button" disabled={total < 1} onClick={() => onCurrentChange(total)}>Finished</button>
    </div>
  </fieldset>
}
