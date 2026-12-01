import { GENRES, type Genre } from "./catalog"
import styles from "../../components/bookworm-ui.module.css"

export function GenreOptions({ name, legend, selected, defaults, onToggle, disabled }: {
  name: string
  legend: string
  selected?: Genre[]
  defaults?: Genre[]
  onToggle?: (genre: Genre) => void
  disabled?: boolean
}) {
  return <fieldset className={styles.genreOptions} disabled={disabled}>
    <legend className={styles.visuallyHidden}>{legend}</legend>
    {GENRES.map((genre) => <label className={styles.genre} data-genre={genre} key={genre}>
      <input type="checkbox" name={name} value={genre} checked={selected?.includes(genre)} defaultChecked={defaults?.includes(genre)} onChange={onToggle ? () => onToggle(genre) : undefined} />
      <span>{genre}</span>
    </label>)}
  </fieldset>
}

export function GenreDots({ genres }: { genres: readonly string[] }) {
  const canon = GENRES.filter((genre) => genres.includes(genre))
  if (!canon.length) return null
  return <div className={styles.genreDots} role="img" aria-label={`Genres: ${canon.join(", ")}`}>
    {canon.map((genre) => <span key={genre} className={styles.genreDot} data-genre={genre} />)}
  </div>
}
