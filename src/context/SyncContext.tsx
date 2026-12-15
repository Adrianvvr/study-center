import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type { PdfDocMeta, SyncStatus } from '../shared/types'
import { useAuth } from './AuthContext'
import { useSettings } from './SettingsContext'
import {
  useAgenda,
  useDataActions,
  useDataReady,
  useNotes,
  useReminders,
  useSessions,
  useSubjects
} from './DataContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import {
  MAX_CLOUD_PDF_BYTES,
  buildPdfStoragePath,
  computeCollectionDiff,
  deletePdfBinary,
  executeOutboxOp,
  flushOutbox,
  loadOutbox,
  mapAgendaToRow,
  mapNoteToRow,
  mapPdfDocToRow,
  mapReminderToRow,
  mapSessionToRow,
  mapSubjectToRow,
  pullCloudSnapshot,
  pushFullSnapshot,
  sanitizeSettingsForCloud,
  saveOutbox,
  uploadPdfBinary,
  type CloudSnapshot,
  type OutboxOp
} from '../lib/cloudSync'
import {
  getLocalDocData,
  listAllDocs,
  loadAnnotations,
  onPdfStoreEvent,
  restoreDocsMeta,
  saveAnnotations,
  updateDoc
} from '../lib/pdfStore'

interface SyncCtx {
  status: SyncStatus
  lastSyncedAt: string | null
  pendingChanges: number
  errorMessage: string | null
  syncNow: () => Promise<void>
}

const Ctx = createContext<SyncCtx | null>(null)

export function SyncProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { user, isCloudConfigured } = useAuth()
  const { settings, ready: settingsReady, replaceSettings } = useSettings()
  const dataReady = useDataReady()
  const subjects = useSubjects()
  const notes = useNotes()
  const reminders = useReminders()
  const sessions = useSessions()
  const agenda = useAgenda()
  const { restoreBackupData } = useDataActions()

  const [status, setStatus] = useState<SyncStatus>(() =>
    isCloudConfigured ? (navigator.onLine ? 'syncing' : 'offline') : 'local-preview'
  )
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [pendingChanges, setPendingChanges] = useState<number>(() =>
    user ? loadOutbox(user.id).length : 0
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const baselineRef = useRef<CloudSnapshot | null>(null)
  const hydratedRef = useRef(false)
  const applyingRemoteRef = useRef(false)
  const lastVisibleSyncRef = useRef<number>(0)

  const ensurePdfUploadedToCloud = useCallback(
    async (userId: string, doc: PdfDocMeta): Promise<PdfDocMeta> => {
      if (doc.storagePath || doc.size > MAX_CLOUD_PDF_BYTES) return doc
      try {
        const bytes = await getLocalDocData(doc)
        if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_CLOUD_PDF_BYTES) return doc
        const storagePath = await uploadPdfBinary(userId, doc.id, bytes)
        if (!storagePath) return doc
        await updateDoc(doc.id, { storagePath }, true).catch(() => {})
        return { ...doc, storagePath }
      } catch {
        return doc
      }
    },
    []
  )

  const applyRemoteSnapshot = useCallback(
    async (remote: CloudSnapshot) => {
      applyingRemoteRef.current = true
      try {
        // Preservar ruta local y storagePath de PDFs ya vinculados en este equipo
        const localDocs = await listAllDocs().catch(() => [] as PdfDocMeta[])
        const localPathById = new Map<string, string>()
        const localPathByName = new Map<string, string>()
        const localStoragePathById = new Map<string, string>()
        for (const d of localDocs) {
          if (d.path) {
            localPathById.set(d.id, d.path)
            localPathByName.set(d.name.toLowerCase(), d.path)
          }
          if (d.storagePath) {
            localStoragePathById.set(d.id, d.storagePath)
          }
        }
        const mergedDocs = remote.pdfDocs.map((d) => ({
          ...d,
          path: localPathById.get(d.id) ?? localPathByName.get(d.name.toLowerCase()) ?? d.path,
          storagePath: d.storagePath ?? localStoragePathById.get(d.id)
        }))

        const mergedSettings = {
          ...remote.settings,
          userName: user?.displayName || remote.settings.userName
        }

        baselineRef.current = {
          ...remote,
          settings: mergedSettings,
          pdfDocs: mergedDocs
        }

        replaceSettings(mergedSettings)
        restoreBackupData({
          subjects: remote.subjects,
          notes: remote.notes,
          reminders: remote.reminders,
          sessions: remote.sessions,
          agenda: remote.agenda
        })

        if (mergedDocs.length > 0) {
          await restoreDocsMeta(mergedDocs, true).catch(() => {})
        }
        for (const [docId, ann] of Object.entries(remote.pdfAnnotations)) {
          await saveAnnotations(docId, ann, true).catch(() => {})
        }
      } finally {
        setTimeout(() => {
          applyingRemoteRef.current = false
        }, 50)
      }
    },
    [user?.displayName, replaceSettings, restoreBackupData]
  )

  const runInitialOrManualSync = useCallback(async () => {
    if (!user || !isCloudConfigured || !isSupabaseConfigured || !supabase) {
      setStatus('local-preview')
      return
    }
    if (!navigator.onLine) {
      setStatus('offline')
      return
    }
    setStatus('syncing')
    setErrorMessage(null)

    try {
      const remaining = await flushOutbox(user.id)
      setPendingChanges(remaining.length)

      const { snapshot: remote, hasRemoteData } = await pullCloudSnapshot(user.id)

      if (hasRemoteData) {
        await applyRemoteSnapshot(remote)
        // Subir en segundo plano PDFs locales que aún no tienen copia en Storage
        const docsWithoutCloud = remote.pdfDocs.filter((d) => !d.storagePath)
        if (docsWithoutCloud.length > 0) {
          const localDocs = await listAllDocs().catch(() => [] as PdfDocMeta[])
          const localById = new Map(localDocs.map((d) => [d.id, d]))
          const backfilled: PdfDocMeta[] = []
          for (const d of docsWithoutCloud) {
            const localCandidate = localById.get(d.id) ?? d
            const uploaded = await ensurePdfUploadedToCloud(user.id, localCandidate)
            if (uploaded.storagePath) backfilled.push(uploaded)
          }
          if (backfilled.length > 0) {
            await executeOutboxOp(user.id, {
              kind: 'upsert',
              table: 'pdf_documents',
              onConflict: 'user_id,id',
              rows: backfilled.map((d) => mapPdfDocToRow(user.id, d))
            }).catch(() => {})
          }
        }
      } else {
        // Primera subida si la cuenta en Supabase está vacía y hay datos locales
        const rawLocalDocs = await listAllDocs().catch(() => [] as PdfDocMeta[])
        const localDocs = await Promise.all(
          rawLocalDocs.map((d) => ensurePdfUploadedToCloud(user.id, d))
        )
        const localAnn: Record<string, (typeof remote.pdfAnnotations)[string]> = {}
        for (const d of localDocs) {
          const a = await loadAnnotations(d.id).catch(() => ({}))
          if (Object.keys(a).length > 0) localAnn[d.id] = a
        }
        const localSnap: CloudSnapshot = {
          settings,
          subjects,
          notes,
          reminders,
          sessions,
          agenda,
          pdfDocs: localDocs,
          pdfAnnotations: localAnn
        }
        await pushFullSnapshot(user.id, localSnap)
        baselineRef.current = localSnap
      }

      hydratedRef.current = true
      lastVisibleSyncRef.current = Date.now()
      setLastSyncedAt(new Date().toISOString())
      setStatus(remaining.length > 0 ? 'offline' : 'synced')
    } catch (err) {
      hydratedRef.current = true
      setStatus(navigator.onLine ? 'error' : 'offline')
      setErrorMessage(err instanceof Error ? err.message : 'Error de sincronización')
    }
  }, [
    user,
    isCloudConfigured,
    applyRemoteSnapshot,
    ensurePdfUploadedToCloud,
    settings,
    subjects,
    notes,
    reminders,
    sessions,
    agenda
  ])

  // Hidratación inicial al estar listos los stores locales
  useEffect(() => {
    if (!user || !settingsReady || !dataReady || hydratedRef.current) return
    if (!isCloudConfigured) {
      hydratedRef.current = true
      return
    }
    const timer = setTimeout(() => {
      void runInitialOrManualSync()
    }, 0)
    return () => clearTimeout(timer)
  }, [user, settingsReady, dataReady, isCloudConfigured, runInitialOrManualSync])

  // Encolar y ejecutar operaciones incrementales
  const dispatchOps = useCallback(
    async (ops: OutboxOp[]) => {
      if (!user || !isCloudConfigured || ops.length === 0) return
      if (!navigator.onLine) {
        const nextQueue = [...loadOutbox(user.id), ...ops]
        saveOutbox(user.id, nextQueue)
        setPendingChanges(nextQueue.length)
        setStatus('offline')
        return
      }
      setStatus('syncing')
      try {
        for (const op of ops) {
          await executeOutboxOp(user.id, op)
        }
        setLastSyncedAt(new Date().toISOString())
        setErrorMessage(null)
        setStatus('synced')
      } catch (err) {
        const nextQueue = [...loadOutbox(user.id), ...ops]
        saveOutbox(user.id, nextQueue)
        setPendingChanges(nextQueue.length)
        setStatus(navigator.onLine ? 'error' : 'offline')
        setErrorMessage(err instanceof Error ? err.message : 'Error al guardar en la nube')
      }
    },
    [user, isCloudConfigured]
  )

  // Push incremental por cambios locales en Settings / DataContext
  useEffect(() => {
    if (
      !user ||
      !isCloudConfigured ||
      !hydratedRef.current ||
      applyingRemoteRef.current ||
      !baselineRef.current
    ) {
      return
    }

    const prev = baselineRef.current
    const ops: OutboxOp[] = []

    const prevCleanSettings = sanitizeSettingsForCloud(prev.settings)
    const nextCleanSettings = sanitizeSettingsForCloud(settings)
    if (JSON.stringify(prevCleanSettings) !== JSON.stringify(nextCleanSettings)) {
      ops.push({
        kind: 'upsert',
        table: 'user_settings',
        onConflict: 'user_id',
        rows: [
          {
            user_id: user.id,
            settings: nextCleanSettings,
            updated_at: new Date().toISOString()
          }
        ]
      })
    }

    const subjDiff = computeCollectionDiff(prev.subjects, subjects, (s) => s.id)
    if (subjDiff.upserts.length > 0) {
      ops.push({
        kind: 'upsert',
        table: 'subjects',
        onConflict: 'user_id,id',
        rows: subjDiff.upserts.map((s) => mapSubjectToRow(user.id, s))
      })
    }
    if (subjDiff.deletes.length > 0) {
      ops.push({ kind: 'delete', table: 'subjects', keyCol: 'id', keys: subjDiff.deletes })
    }

    const notesDiff = computeCollectionDiff(prev.notes, notes, (n) => n.id)
    if (notesDiff.upserts.length > 0) {
      ops.push({
        kind: 'upsert',
        table: 'notes',
        onConflict: 'user_id,id',
        rows: notesDiff.upserts.map((n) => mapNoteToRow(user.id, n))
      })
    }
    if (notesDiff.deletes.length > 0) {
      ops.push({ kind: 'delete', table: 'notes', keyCol: 'id', keys: notesDiff.deletes })
    }

    const remDiff = computeCollectionDiff(prev.reminders, reminders, (r) => r.id)
    if (remDiff.upserts.length > 0) {
      ops.push({
        kind: 'upsert',
        table: 'reminders',
        onConflict: 'user_id,id',
        rows: remDiff.upserts.map((r) => mapReminderToRow(user.id, r))
      })
    }
    if (remDiff.deletes.length > 0) {
      ops.push({ kind: 'delete', table: 'reminders', keyCol: 'id', keys: remDiff.deletes })
    }

    const sesDiff = computeCollectionDiff(prev.sessions, sessions, (s) => s.id)
    if (sesDiff.upserts.length > 0) {
      ops.push({
        kind: 'upsert',
        table: 'study_sessions',
        onConflict: 'user_id,id',
        rows: sesDiff.upserts.map((s) => mapSessionToRow(user.id, s))
      })
    }
    if (sesDiff.deletes.length > 0) {
      ops.push({ kind: 'delete', table: 'study_sessions', keyCol: 'id', keys: sesDiff.deletes })
    }

    const prevAgendaList = Object.entries(prev.agenda)
    const nextAgendaList = Object.entries(agenda)
    const agDiff = computeCollectionDiff(
      prevAgendaList,
      nextAgendaList,
      ([date]) => date,
      ([, day]) => JSON.stringify(day)
    )
    if (agDiff.upserts.length > 0) {
      ops.push({
        kind: 'upsert',
        table: 'agenda_days',
        onConflict: 'user_id,date',
        rows: agDiff.upserts.map(([d, day]) => mapAgendaToRow(user.id, d, day))
      })
    }
    if (agDiff.deletes.length > 0) {
      ops.push({ kind: 'delete', table: 'agenda_days', keyCol: 'date', keys: agDiff.deletes })
    }

    baselineRef.current = {
      ...prev,
      settings,
      subjects,
      notes,
      reminders,
      sessions,
      agenda
    }

    if (ops.length > 0) {
      const t = setTimeout(() => {
        void dispatchOps(ops)
      }, 0)
      return () => clearTimeout(t)
    }
    return undefined
  }, [user, isCloudConfigured, settings, subjects, notes, reminders, sessions, agenda, dispatchOps])

  // Suscripción a eventos de pdfStore (metadatos, binarios en Storage y anotaciones)
  useEffect(() => {
    if (!user || !isCloudConfigured) return
    return onPdfStoreEvent((ev) => {
      if (applyingRemoteRef.current) return
      if (ev.type === 'meta-upsert') {
        void (async () => {
          const syncedDoc = navigator.onLine
            ? await ensurePdfUploadedToCloud(user.id, ev.doc)
            : ev.doc
          await dispatchOps([
            {
              kind: 'upsert',
              table: 'pdf_documents',
              onConflict: 'user_id,id',
              rows: [mapPdfDocToRow(user.id, syncedDoc)]
            }
          ])
        })()
      } else if (ev.type === 'meta-delete') {
        void deletePdfBinary(ev.storagePath ?? buildPdfStoragePath(user.id, ev.docId))
        void dispatchOps([
          { kind: 'delete', table: 'pdf_documents', keyCol: 'id', keys: [ev.docId] },
          { kind: 'delete', table: 'pdf_annotations', keyCol: 'doc_id', keys: [ev.docId] }
        ])
      } else if (ev.type === 'ann-save') {
        void dispatchOps([
          {
            kind: 'upsert',
            table: 'pdf_annotations',
            onConflict: 'user_id,doc_id',
            rows: [
              {
                user_id: user.id,
                doc_id: ev.docId,
                annotations: ev.annotations,
                updated_at: new Date().toISOString()
              }
            ]
          }
        ])
      }
    })
  }, [user, isCloudConfigured, dispatchOps, ensurePdfUploadedToCloud])

  // Reconexión automática cuando vuelve internet o cuando la app vuelve a primer plano
  useEffect(() => {
    if (!user || !isCloudConfigured) return
    const onOnline = (): void => {
      void runInitialOrManualSync()
    }
    const onOffline = (): void => {
      setStatus('offline')
    }
    const onVisibility = (): void => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      const nowMs = Date.now()
      if (nowMs - lastVisibleSyncRef.current < 15_000) return
      lastVisibleSyncRef.current = nowMs
      void runInitialOrManualSync()
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [user, isCloudConfigured, runInitialOrManualSync])

  // Suscripción Realtime multi-dispositivo
  useEffect(() => {
    if (!user || !isCloudConfigured || !supabase) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const channel = supabase
      .channel(`sync-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', filter: `user_id=eq.${user.id}` },
        () => {
          if (applyingRemoteRef.current) return
          if (timer) clearTimeout(timer)
          timer = setTimeout(() => {
            void runInitialOrManualSync()
          }, 600)
        }
      )
      .subscribe()

    return () => {
      if (timer) clearTimeout(timer)
      void supabase?.removeChannel(channel)
    }
  }, [user, isCloudConfigured, runInitialOrManualSync])

  const value = useMemo<SyncCtx>(
    () => ({
      status,
      lastSyncedAt,
      pendingChanges,
      errorMessage,
      syncNow: runInitialOrManualSync
    }),
    [status, lastSyncedAt, pendingChanges, errorMessage, runInitialOrManualSync]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSync(): SyncCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSync debe usarse dentro de <SyncProvider>')
  return c
}
