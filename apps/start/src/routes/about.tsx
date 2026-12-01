import { createFileRoute, Link } from "@tanstack/react-router"
import { BookOpen, Star, TrendingUp, Users } from "lucide-react"
import ui from "../components/bookworm-ui.module.css"
import styles from "./about.module.css"

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Bookworm | Bookworm" },
      {
        name: "description",
        content: "Discover titles, track reading, discuss books, and find your reading community on Bookworm.",
      },
    ],
  }),
  component: AboutPage,
})

const features = [
  {
    Icon: BookOpen,
    title: "Find your next title",
    description:
      "Browse the local catalog by title, author, or genre. Signed-in readers can also search external sources and suggest missing titles for the maintained catalog.",
  },
  {
    Icon: TrendingUp,
    title: "Keep a useful reading record",
    description:
      "Record page or listening progress, add diary notes, and organize titles into current, finished, and custom reading lists.",
  },
  {
    Icon: Star,
    title: "Discuss what you finish",
    description:
      "Read public reviews and discussions before signing in. Marking a title as read unlocks rating, review, and discussion contributions.",
  },
  {
    Icon: Users,
    title: "Build a reading community",
    description:
      "Join or create book and writers’ clubs with open, approval-based, or invitation-only membership. Clubs can coordinate reading plans or share member writing.",
  },
] as const

function AboutPage() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Reading is better with context</p>
          <h1>About Bookworm</h1>
          <p className={styles.lead}>
            Bookworm brings discovery, reading progress, thoughtful discussion, and clubs into one place—without
            hiding the catalog from people who just want to look around.
          </p>
        </div>

        <div className={styles.grid}>
          {features.map(({ Icon, title, description }) => (
            <section className={styles.card} key={title}>
              <Icon size={40} aria-hidden="true" />
              <h2>{title}</h2>
              <p>{description}</p>
            </section>
          ))}
        </div>

        <section className={styles.closing}>
          <h2>Try the complete path</h2>
          <p>
            Start with the public catalog, open a title to see its reading context, then visit Community to compare
            book clubs and writers’ groups. Create an account only when you are ready to save progress or contribute.
          </p>
          <div className={styles.actions}>
            <Link className={ui.button} to="/search-titles" search={{ q: "", title: "", author: "", genres: "", includeExternal: false }}>Browse titles</Link>
            <Link className={`${ui.button} ${ui.outline}`} to="/community" search={{ q: "", t: "", genres: "" }}>Explore clubs</Link>
          </div>
        </section>
      </main>
    </div>
  )
}
