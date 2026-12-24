/**
 * A small subset of Markdown, for the short help texts kept in the locale files.
 *
 * Blocks:  "### Heading", "- list item" (consecutive items form one list), and
 *          paragraphs (other lines; a blank line or a new block ends one).
 * Inline:  **bold**, *italic*, `code`.
 *
 * `parseMarkdown` returns plain data, rendered with Vue's `h()` (see ChartHelp):
 * no HTML string is built, so a text can never inject markup.
 *   [{ type: 'heading' | 'paragraph', inline: [...] } | { type: 'list', items: [[...]] }]
 *   inline: [{ text, bold?, italic?, code? }]
 */

const INLINE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/

export function parseInline(text) {
  return String(text ?? '').split(INLINE).filter(Boolean).map(part => {
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return { text: part.slice(2, -2), bold: true }
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return { text: part.slice(1, -1), italic: true }
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return { text: part.slice(1, -1), code: true }
    return { text: part }
  })
}

export function parseMarkdown(source) {
  const blocks = []
  let paragraph = null
  let list = null
  const close = () => { paragraph = null; list = null }
  for (const raw of String(source ?? '').split('\n')) {
    const line = raw.trim()
    if (!line) { close(); continue }
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    if (heading) {
      close()
      blocks.push({ type: 'heading', inline: parseInline(heading[1]) })
      continue
    }
    const item = line.match(/^[-*]\s+(.*)$/)
    if (item) {
      paragraph = null
      if (!list) { list = { type: 'list', items: [] }; blocks.push(list) }
      list.items.push(parseInline(item[1]))
      continue
    }
    list = null
    if (!paragraph) { paragraph = { type: 'paragraph', inline: [] }; blocks.push(paragraph) } else paragraph.inline.push({ text: ' ' })
    paragraph.inline.push(...parseInline(line))
  }
  return blocks
}
