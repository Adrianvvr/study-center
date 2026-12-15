import type { PdfAnnotations, PdfDocMeta } from '../shared/types'

/**
 * Almacenamiento de PDFs y anotaciones en IndexedDB, aislado por cuenta.
 * Los archivos pesados permanecen en disco; los metadatos y anotaciones
 * pueden sincronizarse con Supabase a través de `onPdfStoreEvent`.
 *
 *  - meta:        metadatos del PDF (índice por subjectId)
 *  - files:       el Blob del PDF (clave = id del documento, legado)
 *  - annotations: trazos y textos de todas las páginas (clave = id del documento)
 */
const BASE_DB_NAME = 'study-center-pdfs'
const DB_VERSION = 1

let activeUserId: string | null = null
let dbName = BASE_DB_NAME
let dbPromise: Promise<IDBDatabase> | null = null
let activeDb: IDBDatabase | null = null

export type PdfStoreEvent =
  | { type: 'meta-upsert'; doc: PdfDocMeta }
  | { type: 'meta-delete'; docId: string }
  | { type: 'ann-save'; docId: string; annotations: PdfAnnotations }

const listeners = new Set<(ev: PdfStoreEvent) => void>()

export function onPdfStoreEvent(fn: (ev: PdfStoreEvent) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit(ev: PdfStoreEvent): void {
  for (const fn of listeners) fn(ev)
}

/** Cambia la base de datos IndexedDB activa según la cuenta iniciada. */
export function setPdfStoreScope(userId: string | null): void {
  const safe = userId?.trim() ? userId.trim().replace(/[^a-zA-Z0-9_-]/g, '_') : null
  const nextName = safe ? `${BASE_DB_NAME}:${safe}` : BASE_DB_NAME
  if (nextName === dbName && activeUserId === safe) return
  activeUserId = safe
  dbName = nextName
  if (activeDb) {
    activeDb.close()
    activeDb = null
  }
  dbPromise = null
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  const targetName = dbName
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(targetName, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('meta', { keyPath: 'id' }).createIndex('subjectId', 'subjectId')
      db.createObjectStore('files')
      db.createObjectStore('annotations')
    }
    req.onsuccess = () => {
      activeDb = req.result
      resolve(req.result)
    }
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
  emit({ type: 'meta-upsert', doc: meta })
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
  if (current) {
    const updated = { ...current, ...patch }
    store.put(updated)
    await done(t)
    emit({ type: 'meta-upsert', doc: updated })
    return
  }
  await done(t)
}

/** Restaura o fusiona metadatos de documentos PDF al importar una copia de seguridad o sincronizar. */
export async function restoreDocsMeta(docs: PdfDocMeta[], silent = false): Promise<void> {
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
  if (!silent) {
    for (const d of docs) {
      if (d && typeof d.id === 'string' && typeof d.subjectId === 'string') {
        emit({ type: 'meta-upsert', doc: d })
      }
    }
  }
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
  emit({ type: 'meta-delete', docId: id })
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

export async function saveAnnotations(
  docId: string,
  data: PdfAnnotations,
  silent = false
): Promise<void> {
  await window.api.pdf.annSave(docId, data)
  if (!silent) emit({ type: 'ann-save', docId, annotations: data })
}

/** Guardado síncrono para el cierre de la ventana. */
export function saveAnnotationsSync(docId: string, data: PdfAnnotations): void {
  window.api.pdf.annSaveSync(docId, data)
}
