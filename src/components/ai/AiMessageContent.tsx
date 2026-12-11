import { Fragment } from 'react'

/** Renderiza negrita (**texto**) y código/fórmulas en línea (`x^2`) sin librerías pesadas. */
function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-surface-strong px-1.5 py-0.5 font-mono text-[11px] text-accent-strong"
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    return <Fragment key={i}>{tok}</Fragment>
  })
}

type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'p'; text: string }

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []

  let ulItems: string[] = []
  let olItems: string[] = []
  let pLines: string[] = []

  const flushListsAndParagraph = (): void => {
    if (pLines.length > 0) {
      blocks.push({ kind: 'p', text: pLines.join(' ') })
      pLines = []
    }
    if (ulItems.length > 0) {
      blocks.push({ kind: 'ul', items: ulItems })
      ulItems = []
    }
    if (olItems.length > 0) {
      blocks.push({ kind: 'ol', items: olItems })
      olItems = []
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushListsAndParagraph()
      continue
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/)
    if (headingMatch) {
      flushListsAndParagraph()
      blocks.push({ kind: 'heading', text: headingMatch[1].replace(/\*\*/g, '').trim() })
      continue
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/)
    if (ulMatch) {
      if (pLines.length > 0 || olItems.length > 0) flushListsAndParagraph()
      ulItems.push(ulMatch[1].trim())
      continue
    }

    const olMatch = line.match(/^\d+[.)]\s+(.+)$/)
    if (olMatch) {
      if (pLines.length > 0 || ulItems.length > 0) flushListsAndParagraph()
      olItems.push(olMatch[1].trim())
      continue
    }

    if (ulItems.length > 0 || olItems.length > 0) flushListsAndParagraph()
    pLines.push(line)
  }

  flushListsAndParagraph()
  return blocks
}

export default function AiMessageContent({ content }: { content: string }): React.JSX.Element {
  const blocks = parseBlocks(content)
  return (
    <div className="space-y-2 text-xs leading-relaxed text-ink/90 sm:text-[13px]">
      {blocks.map((b, i) => {
        if (b.kind === 'heading') {
          return (
            <h4 key={i} className="pt-1 text-xs font-bold text-accent-strong sm:text-[13px]">
              {b.text}
            </h4>
          )
        }
        if (b.kind === 'ul') {
          return (
            <ul key={i} className="list-disc space-y-1 pl-4">
              {b.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </ul>
          )
        }
        if (b.kind === 'ol') {
          return (
            <ol key={i} className="list-decimal space-y-1 pl-4">
              {b.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </ol>
          )
        }
        return <p key={i}>{renderInline(b.text)}</p>
      })}
    </div>
  )
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inlineToHtml(s: string): string {
  return escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<b>$1</b>')
}

/** Convierte una respuesta del asistente al formato HTML limpio compatible con NoteEditor. */
// eslint-disable-next-line react-refresh/only-export-components
export function aiResponseToNoteFormat(raw: string): { plain: string; html: string } {
  const blocks = parseBlocks(raw)
  const htmlParts: string[] = []
  const plainParts: string[] = []

  for (const b of blocks) {
    if (b.kind === 'heading') {
      htmlParts.push(`<h2>${escapeHtml(b.text)}</h2>`)
      plainParts.push(b.text)
    } else if (b.kind === 'ul') {
      htmlParts.push(`<ul>${b.items.map((i) => `<li>${inlineToHtml(i)}</li>`).join('')}</ul>`)
      plainParts.push(b.items.map((i) => `• ${i.replace(/\*\*/g, '')}`).join('\n'))
    } else if (b.kind === 'ol') {
      htmlParts.push(`<ol>${b.items.map((i) => `<li>${inlineToHtml(i)}</li>`).join('')}</ol>`)
      plainParts.push(b.items.map((i, idx) => `${idx + 1}. ${i.replace(/\*\*/g, '')}`).join('\n'))
    } else {
      htmlParts.push(`<p>${inlineToHtml(b.text)}</p>`)
      plainParts.push(b.text.replace(/\*\*/g, ''))
    }
  }

  return {
    plain: plainParts.join('\n\n').trim(),
    html: htmlParts.join('')
  }
}
