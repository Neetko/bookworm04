import { useEffect, useState, type FormEvent } from "react"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import LinkExtension from "@tiptap/extension-link"
import Placeholder from "@tiptap/extension-placeholder"
import { Bold, Italic, Link as LinkIcon, List, ListOrdered, Unlink } from "lucide-react"
import { Dialog } from "../../components/dialog"
import ui from "../../components/bookworm-ui.module.css"
import styles from "./catalog.module.css"

type RichTextEditorProps = {
  value: string
  onChange: (html: string, text: string) => void
  label: string
  placeholder?: string
  disabled?: boolean
}

export function RichTextEditor({
  value,
  onChange,
  label,
  placeholder = "Write something…",
  disabled = false,
}: RichTextEditorProps) {
  const [linkForm, setLinkForm] = useState<{ url: string; from: number; to: number } | null>(null)
  const [linkError, setLinkError] = useState("")
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false, codeBlock: false, link: false }),
      LinkExtension.configure({ openOnClick: false, autolink: true, linkOnPaste: true }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    immediatelyRender: false,
    editable: !disabled,
    editorProps: { attributes: { "aria-label": label } },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getHTML(), currentEditor.getText())
    },
  })

  useEffect(() => {
    if (!editor) return
    editor.setEditable(!disabled)
  }, [disabled, editor])

  useEffect(() => {
    if (!editor || editor.getHTML() === value) return
    editor.commands.setContent(value || "", { emitUpdate: false })
  }, [editor, value])

  if (!editor) return null

  function setLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || !linkForm) return
    const url = linkForm.url.trim()
    const command = editor.chain().setTextSelection({ from: linkForm.from, to: linkForm.to })
    const updated = url ? command.setLink({ href: url }).run() : command.unsetLink().run()
    if (updated) setLinkForm(null)
    else setLinkError("Enter a valid link URL.")
  }

  return <div className={styles.richEditor} aria-disabled={disabled}>
    <div className={styles.richToolbar} role="toolbar" aria-label={`${label} formatting`}>
      <button type="button" data-active={editor.isActive("bold")} aria-label="Bold" title="Bold" onClick={() => editor.chain().focus().toggleBold().run()} disabled={disabled}><Bold size={16} /></button>
      <button type="button" data-active={editor.isActive("italic")} aria-label="Italic" title="Italic" onClick={() => editor.chain().focus().toggleItalic().run()} disabled={disabled}><Italic size={16} /></button>
      <button type="button" data-active={editor.isActive("bulletList")} aria-label="Bulleted list" title="Bulleted list" onClick={() => editor.chain().focus().toggleBulletList().run()} disabled={disabled}><List size={16} /></button>
      <button type="button" data-active={editor.isActive("orderedList")} aria-label="Numbered list" title="Numbered list" onClick={() => editor.chain().focus().toggleOrderedList().run()} disabled={disabled}><ListOrdered size={16} /></button>
      <button type="button" data-active={editor.isActive("link")} aria-label="Add link" title="Add link" onClick={() => {
        const { from, to } = editor.state.selection
        setLinkError("")
        setLinkForm({ url: String(editor.getAttributes("link").href ?? ""), from, to })
      }} disabled={disabled}><LinkIcon size={16} /></button>
      <button type="button" aria-label="Remove link" title="Remove link" onClick={() => editor.chain().focus().unsetLink().run()} disabled={disabled}><Unlink size={16} /></button>
    </div>
    <div className={styles.richSurface} onClick={() => { if (!disabled) editor.chain().focus().run() }}>
      <EditorContent editor={editor} />
    </div>
    <Dialog open={Boolean(linkForm)} onDismiss={() => setLinkForm(null)} title="Edit link">
      <form className={ui.form} onSubmit={setLink}>
        <label>URL<input className={ui.field} value={linkForm?.url ?? ""} autoFocus onChange={(event) => {
          const url = event.target.value
          setLinkForm((form) => form && { ...form, url })
          setLinkError("")
        }} /></label>
        {linkError && <p className={ui.error} role="alert">{linkError}</p>}
        <div className={ui.footer}><button type="button" className={`${ui.button} ${ui.outline}`} onClick={() => setLinkForm(null)}>Cancel</button><button type="submit" className={ui.button}>Apply link</button></div>
      </form>
    </Dialog>
  </div>
}
