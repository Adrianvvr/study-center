import type { PdfAnnotations, PdfDocMeta } from '../shared/types'

/**
 * Almacenamiento de PDFs y anotaciones en IndexedDB.
 * Los archivos pesados no se mezclan con el store JSON local (settings, asignaturas…).
 *
 *  - meta:        metadatos del PDF (índice por subjectId)
 *  - files:       el Blob del PDF (clave = id del documento)
 *  - annotations: trazos y textos de todas las páginas (clave = id del documento)
 */
const DB_NAME = 'study-center-pdfs'
const DB_VERSION = 1

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('meta', { keyPath: 'id' }).createIndex('subjectId', 'subjectId')
      db.createObjectStore('files')
      db.createObjectStore('annotations')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(req.error)
    }
  })
  return dbPromise
}

const wrap = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

const done = (t: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    t.oncomplete = () => resolve()
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })

export async function listDocs(subjectId: string): Promise<PdfDocMeta[]> {
  const db = await openDb()
  const list = await wrap<PdfDocMeta[]>(
    db.transaction('meta').objectStore('meta').index('subjectId').getAll(subjectId)
  )
  return list.sort((a, b) => b.addedAt.localeCompare(a.addedAt))
}

/** Registra un PDF por su ruta: el archivo NO se copia, sigue donde está. */
export async function addDocByPath(
  subjectId: string,
  info: { path: string; name: string; size: number },
  pages?: number
): Promise<PdfDocMeta> {
  const meta: PdfDocMeta = {
    id: crypto.randomUUID(),
    subjectId,
    name: info.name,
    path: info.path,
    size: info.size,
    pages,
    addedAt: new Date().toISOString()
  }
  const db = await openDb()
  const t = db.transaction('meta', 'readwrite')
  t.objectStore('meta').put(meta)
  await done(t)
  return meta
}

/** Lista global de documentos de todas las asignaturas (biblioteca centralizada). */
export async function listAllDocs(): Promise<PdfDocMeta[]> {
  const db = await openDb()
  const list = await wrap<PdfDocMeta[]>(db.transaction('meta').objectStore('meta').getAll())
  return list.sort((a, b) => b.addedAt.localeCompare(a.addedAt))
}

/** Renombrar, reubicar ruta o completar metadatos (p. ej. número de páginas). */
export async function updateDoc(
  id: string,
  patch: Partial<Pick<PdfDocMeta, 'name' | 'pages' | 'path' | 'size'>>
): Promise<void> {
  const db = await openDb()
  const t = db.transaction('meta', 'readwrite')
  const store = t.objectStore('meta')
  const current = await wrap<PdfDocMeta | undefined>(store.get(id))
  if (current) store.put({ ...current, ...patch })
  await done(t)
}

/** Restaura o fusiona metadatos de documentos PDF al importar una copia de seguridad. */
export async function restoreDocsMeta(docs: PdfDocMeta[]): Promise<void> {
  if (!Array.isArray(docs) || !docs.length) return
  const db = await openDb()
  const t = db.transaction('meta', 'readwrite')
  const store = t.objectStore('meta')
  for (const d of docs) {
    if (d && typeof d.id === 'string' && typeof d.subjectId === 'string') {
      store.put(d)
    }
  }
  await done(t)
}

/**
 * Bytes del PDF: se leen de su ruta original; los documentos antiguos (sin ruta)
 * se leen de IndexedDB. Devuelve null si el archivo ya no existe.
 */
export async function getDocData(doc: PdfDocMeta): Promise<Uint8Array | null> {
  if (doc.path) return window.api.pdf.read(doc.path)
  const db = await openDb()
  const blob = await wrap<Blob | undefined>(
    db.transaction('files').objectStore('files').get(doc.id)
  )
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null
}

export async function deleteDoc(id: string): Promise<void> {
  // Solo se elimina del programa: el PDF original en disco nunca se toca
  const db = await openDb()
  const t = db.transaction(['meta', 'files', 'annotations'], 'readwrite')
  t.objectStore('meta').delete(id)
  t.objectStore('files').delete(id)
  t.objectStore('annotations').delete(id)
  await done(t)
  await window.api.pdf.annDelete(id)
}

/** Borra todos los PDFs (y anotaciones) de una asignatura eliminada. */
export async function deleteDocsBySubject(subjectId: string): Promise<void> {
  const docs = await listDocs(subjectId)
  await Promise.all(docs.map((d) => deleteDoc(d.id)))
}

export async function loadAnnotations(docId: string): Promise<PdfAnnotations> {
  const fromFile = (await window.api.pdf.annLoad(docId)) as PdfAnnotations | null
  if (fromFile) return fromFile
  // Migración: anotaciones antiguas guardadas en IndexedDB
  const db = await openDb()
  const data = await wrap<PdfAnnotations | undefined>(
    db.transaction('annotations').objectStore('annotations').get(docId)
  )
  return data ?? {}
}

export async function saveAnnotations(docId: string, data: PdfAnnotations): Promise<void> {
  await window.api.pdf.annSave(docId, data)
}

/** Guardado síncrono para el cierre de la ventana. */
export function saveAnnotationsSync(docId: string, data: PdfAnnotations): void {
  window.api.pdf.annSaveSync(docId, data)
}
