import type { Note } from '../shared/types'

const LEGACY_CHARS_RE = /[#\-*•_`]/
const RE_HEADING = /^#{1,6}\s+/
const RE_BULLET = /^\s*[-*•]\s+/
const RE_BOLD_AST = /\*\*(.*?)\*\*/g
const RE_BOLD_UND = /__(.*?)__/g
const RE_ITALIC = /(?<!\*)\*([^*\n]+)\*(?!\*)/g
const RE_CODE = /`([^`]+)`/g

/** Limpia restos de sintaxis Markdown antigua para mostrar texto limpio en resúmenes y títulos. */
function cleanLegacyLine(line: string): string {
  if (!LEGACY_CHARS_RE.test(line)) return line.trim()
  return line
    .replace(RE_HEADING, '')
    .replace(RE_BULLET, '')
    .replace(RE_BOLD_AST, '$1')
    .replace(RE_BOLD_UND, '$1')
    .replace(RE_ITALIC, '$1')
    .replace(RE_CODE, '$1')
    .trim()
}

export interface NoteDisplay {
  heading: string
  preview: string
  isUntitled: boolean
}

const noteDisplayCache = new WeakMap<
  Pick<Note, 'title' | 'content'>,
  { title: string; content: string; result: NoteDisplay }
>()

/**
 * Calcula un encabezado y vista previa consistentes para cualquier nota:
 * - Si la nota tiene título propio, lo usa como encabezado.
 * - Si el título está vacío (p. ej. apuntes rápidos o notas sin título), toma la primera línea del texto.
 * - Evita repetir el mismo texto dos veces en notas rápidas antiguas donde `title` duplicaba `content`.
 */
export function getNoteDisplay(note: Pick<Note, 'title' | 'content'>): NoteDisplay {
  const titleStr = note.title ?? ''
  const contentStr = note.content ?? ''
  const cached = noteDisplayCache.get(note)
  if (cached && cached.title === titleStr && cached.content === contentStr) {
    return cached.result
  }

  const rawTitle = cleanLegacyLine(titleStr)
  const lines = contentStr.split(/\r?\n/).map(cleanLegacyLine).filter(Boolean)

  const hasCustomTitle = Boolean(rawTitle) && rawTitle !== 'Nueva nota'
  let result: NoteDisplay

  if (hasCustomTitle) {
    // Notas rápidas antiguas guardaban `title = text.slice(0, 60)` y `content = text`
    const fullPlain = lines.join(' ')
    if (fullPlain === rawTitle) {
      result = { heading: rawTitle, preview: '', isUntitled: false }
    } else if (rawTitle.length >= 55 && lines[0]?.startsWith(rawTitle)) {
      result = {
        heading: lines[0],
        preview: lines.slice(1).join(' · '),
        isUntitled: false
      }
    } else {
      const restLines = lines[0] === rawTitle ? lines.slice(1) : lines
      result = {
        heading: rawTitle,
        preview: restLines.join(' · '),
        isUntitled: false
      }
    }
  } else if (lines.length > 0) {
    result = {
      heading: lines[0],
      preview: lines.slice(1).join(' · '),
      isUntitled: false
    }
  } else {
    result = {
      heading: 'Sin título',
      preview: '',
      isUntitled: true
    }
  }

  noteDisplayCache.set(note, { title: titleStr, content: contentStr, result })
  return result
}

/** Ordena primero las notas fijadas y después las editadas más recientemente. */
export function sortNotes(list: Note[]): Note[] {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

export function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

const ALLOWED_TAGS = new Set([
  'P',
  'DIV',
  'H2',
  'H3',
  'UL',
  'OL',
  'LI',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'BR'
])

/**
 * Limpia el HTML generado por contentEditable para permitir únicamente etiquetas
 * semánticas simples (sin estilos en línea, fuentes externas ni scripts), garantizando
 * compatibilidad total con los temas claro y oscuro.
 */
export function sanitizeNoteHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return ''
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html')

  const cleanNode = (node: Node): Node | DocumentFragment | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent ?? '')
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null
    }

    const el = node as HTMLElement
    const tag = el.tagName.toUpperCase()
    if (tag === 'SCRIPT' || tag === 'STYLE') return null

    const mappedTag =
      tag === 'H1' || tag === 'H4' || tag === 'H5' || tag === 'H6'
        ? 'H2'
        : tag === 'B'
          ? 'STRONG'
          : tag === 'I'
            ? 'EM'
            : tag

    const childrenFrag = document.createDocumentFragment()
    el.childNodes.forEach((child) => {
      const cleaned = cleanNode(child)
      if (cleaned) childrenFrag.appendChild(cleaned)
    })

    if (!ALLOWED_TAGS.has(mappedTag)) {
      return childrenFrag
    }

    const cleanEl = document.createElement(mappedTag.toLowerCase())
    cleanEl.appendChild(childrenFrag)
    return cleanEl
  }

  const out = document.createElement('div')
  doc.body.childNodes.forEach((child) => {
    const cleaned = cleanNode(child)
    if (cleaned) out.appendChild(cleaned)
  })

  const hasText = Boolean(out.textContent?.replace(/\u200B/g, '').trim())
  const hasList = Boolean(out.querySelector('ul, ol'))
  if (!hasText && !hasList) return ''

  return out.innerHTML
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatLegacyInline(escapedLine: string): string {
  return escapedLine
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>')
}

/**
 * Devuelve el HTML inicial para mostrar en el editor visual:
 * - Si la nota ya tiene `contentHtml`, lo sanea y usa directamente.
 * - Si proviene de texto plano o notas antiguas con Markdown, convierte encabezados,
 *   negritas, cursivas y listas a formato visual limpio sin símbolos raros.
 */
export function noteInitialHtml(note: Pick<Note, 'content' | 'contentHtml'>): string {
  if (note.contentHtml !== undefined) {
    return sanitizeNoteHtml(note.contentHtml)
  }
  const raw = note.content ?? ''
  if (!raw.trim()) return ''

  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const blocks: string[] = []
  let listType: 'ul' | 'ol' | null = null
  let listItems: string[] = []

  const flushList = (): void => {
    if (listType && listItems.length > 0) {
      blocks.push(`<${listType}>${listItems.join('')}</${listType}>`)
    }
    listType = null
    listItems = []
  }

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,6}\s+(.*)$/)
    if (headingMatch) {
      flushList()
      blocks.push(`<h2>${formatLegacyInline(escapeHtml(headingMatch[1].trim()))}</h2>`)
      continue
    }

    const ulMatch = line.match(/^\s*[-*•]\s+(.*)$/)
    if (ulMatch) {
      if (listType !== 'ul') flushList()
      listType = 'ul'
      listItems.push(`<li>${formatLegacyInline(escapeHtml(ulMatch[1]))}</li>`)
      continue
    }

    const olMatch = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (olMatch) {
      if (listType !== 'ol') flushList()
      listType = 'ol'
      listItems.push(`<li>${formatLegacyInline(escapeHtml(olMatch[1]))}</li>`)
      continue
    }

    flushList()
    if (!line.trim()) {
      blocks.push('<p><br></p>')
    } else {
      blocks.push(`<p>${formatLegacyInline(escapeHtml(line))}</p>`)
    }
  }

  flushList()
  return sanitizeNoteHtml(blocks.join(''))
}

/** Extrae el texto plano legible desde el nodo del editor para búsquedas y vistas previas. */
export function extractPlainText(el: HTMLElement): string {
  const raw = (el.innerText ?? el.textContent ?? '').replace(/\u200B/g, '').replace(/\r\n/g, '\n')
  if (!raw.trim()) return ''
  return raw.replace(/\n{3,}/g, '\n\n').trimEnd()
}
