import type {
  AiAskResponse,
  AiChatMessage,
  AiError,
  AiProvider,
  AiQuickAction,
  AiResult,
  AiStatus,
  ExtractSyllabusResponse,
  PrioritizedTopic,
  PrioritizeScheduleRequest,
  SpacedRepetitionPlan,
  SpacedReviewSession
} from '../../src/shared/types'

/**
 * Servicio de IA en el Main Process de Electron.
 * Prioriza Google Gemini (`gemini-3.8-flash`, con autodescubrimiento ante 404)
 * y soporta Groq (`llama-3.3-70b-versatile`) como alternativa gratuita.
 */

const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash'
const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile'
const REQUEST_TIMEOUT_MS = 45_000
const MAX_SOURCE_CHARS = 32_000
const MAX_HISTORY_MESSAGES = 12

const GEMINI_FALLBACK_CANDIDATES = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite'
]

let cachedGeminiFallback: { from: string; to: string } | null = null

interface ResolvedConfig {
  provider: AiProvider
  apiKey: string
  model: string
}

export type AiEnv = Record<string, string | undefined>

export function getAiStatus(env: AiEnv = process.env): AiStatus {
  const geminiKey = env.GEMINI_API_KEY?.trim() ?? ''
  const groqKey = env.GROQ_API_KEY?.trim() ?? ''
  const requested = env.AI_PROVIDER?.trim().toLowerCase()

  let provider: AiProvider = 'gemini'
  if (requested === 'groq') {
    provider = 'groq'
  } else if (requested === 'gemini') {
    provider = 'gemini'
  } else if (!geminiKey && groqKey) {
    provider = 'groq'
  }

  const configuredModel =
    provider === 'gemini'
      ? env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL
      : env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL

  const model =
    provider === 'gemini' && cachedGeminiFallback?.from === configuredModel
      ? cachedGeminiFallback.to
      : configuredModel

  const configured = provider === 'gemini' ? Boolean(geminiKey) : Boolean(groqKey)

  return {
    configured,
    provider,
    model,
    hasGeminiKey: Boolean(geminiKey),
    hasGroqKey: Boolean(groqKey)
  }
}

function resolveConfig(env: AiEnv = process.env): ResolvedConfig | AiError {
  const status = getAiStatus(env)
  const apiKey =
    status.provider === 'gemini'
      ? (env.GEMINI_API_KEY?.trim() ?? '')
      : (env.GROQ_API_KEY?.trim() ?? '')

  if (!apiKey) {
    const keyName = status.provider === 'gemini' ? 'GEMINI_API_KEY' : 'GROQ_API_KEY'
    const providerLabel = status.provider === 'gemini' ? 'Google Gemini' : 'Groq'
    return {
      code: 'MISSING_API_KEY',
      provider: status.provider,
      message: `Falta configurar ${keyName} en el archivo .env para usar ${providerLabel}. Copia .env.example a .env, añade tu clave gratuita y reinicia Study Center.`
    }
  }

  return { provider: status.provider, apiKey, model: status.model }
}

/** Limpia posibles bloques markdown ```json ... ``` y extrae el objeto JSON principal. */
export function parseStrictJson(raw: string): unknown {
  const trimmed = raw.trim()
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed

  try {
    return JSON.parse(candidate)
  } catch {
    const firstBrace = candidate.indexOf('{')
    const lastBrace = candidate.lastIndexOf('}')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1))
    }
    throw new Error('JSON inválido')
  }
}

function parseRetryAfter(headers: Headers): number | undefined {
  const header = headers.get('retry-after')
  if (!header) return undefined
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds)
  const dateMs = Date.parse(header)
  if (!Number.isNaN(dateMs)) {
    const diff = Math.ceil((dateMs - Date.now()) / 1000)
    if (diff > 0) return diff
  }
  return undefined
}

function extractApiErrorDetail(errBody: string): string {
  if (!errBody) return ''
  try {
    const parsed = JSON.parse(errBody) as { error?: { message?: string } }
    if (parsed?.error?.message) return ` (${parsed.error.message})`
  } catch {
    /* ignore */
  }
  return ` (${errBody.slice(0, 260)})`
}

async function discoverGeminiFallbackModel(
  apiKey: string,
  failedModel: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch
): Promise<string | null> {
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { method: 'GET', signal }
    )
    if (res.ok) {
      const data = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>
      }
      const excluded = /(tts|image|audio|embedding|aqa|imagen|veo|live)/i
      const available = (data.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => (m.name ?? '').replace(/^models\//, ''))
        .filter((id) => id && id !== failedModel && !excluded.test(id))

      const flashModels = available.filter((id) => /flash/i.test(id))
      const pool = flashModels.length > 0 ? flashModels : available
      if (pool.length > 0) {
        pool.sort((a, b) => {
          const aLite = /lite/i.test(a) ? 1 : 0
          const bLite = /lite/i.test(b) ? 1 : 0
          const cmp = b.localeCompare(a, undefined, { numeric: true })
          return cmp !== 0 ? cmp : aLite - bLite
        })
        return pool[0]
      }
    }
  } catch {
    /* fallback estático */
  }
  return GEMINI_FALLBACK_CANDIDATES.find((m) => m !== failedModel) ?? null
}

interface ProviderCallOptions {
  systemPrompt: string
  turns: AiChatMessage[]
  jsonSchema?: Record<string, unknown>
  temperature?: number
}

async function postGemini(
  apiKey: string,
  model: string,
  opts: ProviderCallOptions,
  signal: AbortSignal,
  fetchImpl: typeof fetch
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.35
  }
  if (opts.jsonSchema) {
    generationConfig.responseMimeType = 'application/json'
    generationConfig.responseSchema = opts.jsonSchema
  }

  return fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.systemPrompt }] },
      contents: opts.turns.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })),
      generationConfig
    })
  })
}

async function callProvider(
  cfg: ResolvedConfig,
  opts: ProviderCallOptions,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; text: string; model: string } | { ok: false; error: AiError }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    let response: Response
    let activeModel = cfg.model

    if (cfg.provider === 'gemini') {
      if (cachedGeminiFallback && cachedGeminiFallback.from === cfg.model) {
        activeModel = cachedGeminiFallback.to
      }
      response = await postGemini(cfg.apiKey, activeModel, opts, controller.signal, fetchImpl)
      if (response.status === 404) {
        const discovered = await discoverGeminiFallbackModel(
          cfg.apiKey,
          activeModel,
          controller.signal,
          fetchImpl
        )
        if (discovered) {
          cachedGeminiFallback = { from: cfg.model, to: discovered }
          activeModel = discovered
          response = await postGemini(cfg.apiKey, activeModel, opts, controller.signal, fetchImpl)
        }
      }
    } else {
      const body: Record<string, unknown> = {
        model: activeModel,
        temperature: opts.temperature ?? 0.35,
        messages: [
          { role: 'system', content: opts.systemPrompt },
          ...opts.turns.map((m) => ({ role: m.role, content: m.content }))
        ]
      }
      if (opts.jsonSchema) {
        body.response_format = { type: 'json_object' }
      }
      response = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify(body)
      })
    }

    if (!response.ok) {
      const retryAfterSeconds = parseRetryAfter(response.headers)
      if (response.status === 429) {
        const waitHint = retryAfterSeconds
          ? ` Espera unos ${retryAfterSeconds} segundos antes de reintentar.`
          : ' Espera unos segundos antes de volver a consultar.'
        return {
          ok: false,
          error: {
            code: 'RATE_LIMIT',
            provider: cfg.provider,
            retryAfterSeconds,
            message: `Límite de cuota gratuita alcanzado (429).${waitHint}`
          }
        }
      }
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          error: {
            code: 'AUTH_ERROR',
            provider: cfg.provider,
            message: `La API Key de ${cfg.provider === 'gemini' ? 'Google Gemini' : 'Groq'} no es válida (${response.status}). Revisa tu archivo .env.`
          }
        }
      }
      const errBody = await response.text().catch(() => '')
      return {
        ok: false,
        error: {
          code: 'NETWORK_ERROR',
          provider: cfg.provider,
          message: `El servicio de IA devolvió el error HTTP ${response.status}.${extractApiErrorDetail(errBody)}`
        }
      }
    }

    const payload = (await response.json()) as Record<string, unknown>
    let text = ''

    if (cfg.provider === 'gemini') {
      const candidates = payload.candidates as
        Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined
      text = candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
    } else {
      const choices = payload.choices as Array<{ message?: { content?: string } }> | undefined
      text = choices?.[0]?.message?.content ?? ''
    }

    if (!text.trim()) {
      return {
        ok: false,
        error: {
          code: 'EMPTY_CONTENT',
          provider: cfg.provider,
          message: 'La IA devolvió una respuesta vacía. Inténtalo de nuevo.'
        }
      }
    }

    return { ok: true, text: text.trim(), model: activeModel }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return {
        ok: false,
        error: {
          code: 'TIMEOUT',
          provider: cfg.provider,
          message: 'La consulta tardó demasiado y se canceló. Inténtalo otra vez.'
        }
      }
    }
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        provider: cfg.provider,
        message: 'No se pudo conectar con la API de IA. Comprueba tu conexión a internet.'
      }
    }
  } finally {
    clearTimeout(timer)
  }
}

const ACTION_PROMPTS: Record<AiQuickAction, string> = {
  explain:
    'Explica de forma clara, intuitiva y con un ejemplo práctico sencillo los conceptos más importantes o difíciles de este material.',
  keypoints:
    'Sintetiza los puntos clave que suelen preguntarse en examen: definiciones esenciales, fórmulas o ideas nucleares, bien estructurados y directos al grano.',
  challenge:
    'Plantea UNA sola pregunta breve de razonamiento o caso práctico basada en estos apuntes para comprobar si realmente lo he entendido. No des la solución todavía: espera a que yo te responda para corregirme.',
  gaps: 'Revisa críticamente estos apuntes y señala de forma breve qué conceptos quedaron poco desarrollados, qué posibles dudas conviene aclarar o cómo estructurarlos mejor.'
}

/**
 * Tutor conversacional contextualizado en los apuntes o PDF abierto del estudiante.
 */
export async function askStudyAssistant(
  params: {
    sourceTitle: string
    subjectName?: string
    content: string
    selectedExcerpt?: string
    action?: AiQuickAction
    messages: AiChatMessage[]
    extractedPages?: number
  },
  deps?: { env?: AiEnv; fetchImpl?: typeof fetch }
): Promise<AiResult<AiAskResponse>> {
  const cleanedContext = params.content.trim()
  const cleanedExcerpt = params.selectedExcerpt?.trim() ?? ''

  if (!cleanedContext && !cleanedExcerpt && params.messages.length === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_CONTENT',
        message: 'No hay contenido en el apunte o documento para consultar todavía.'
      }
    }
  }

  const cfg = resolveConfig(deps?.env)
  if ('code' in cfg) return { ok: false, error: cfg }

  const truncated = cleanedContext.length > MAX_SOURCE_CHARS
  const contextBlock = truncated ? cleanedContext.slice(0, MAX_SOURCE_CHARS) : cleanedContext

  const systemParts = [
    'Eres el asistente de estudio personal integrado en "Study Center".',
    'Tu estilo es claro, cercano, riguroso y directo al grano: sin saludos largos ni relleno innecesario.',
    'Usa formato limpio y escaneable: párrafos breves, listas con guiones (-), **negrita** para términos clave y subtítulos cortos (##) solo cuando aporten claridad.',
    'Básate prioritariamente en los apuntes/documento del estudiante; si algo no aparece en sus apuntes y lo completas con conocimiento académico general, indícalo sutilmente.',
    'Si el estudiante está respondiendo a una pregunta de práctica que le hiciste antes, evalúa con tacto qué ha acertado, corrige cualquier imprecisión y pregúntale si quiere otro reto.'
  ]

  if (params.subjectName) {
    systemParts.push(`Asignatura actual: "${params.subjectName}".`)
  }
  if (params.sourceTitle) {
    systemParts.push(`Material abierto: "${params.sourceTitle}".`)
  }
  if (contextBlock) {
    systemParts.push(
      `\n--- CONTENIDO DEL MATERIAL DE ESTUDIO ---\n${contextBlock}\n--- FIN DEL MATERIAL ---`
    )
  }

  const recent = params.messages
    .filter(
      (m) => m && (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.trim() }))

  const turns: AiChatMessage[] = [...recent]

  if (params.action && turns.length === 0) {
    turns.push({ role: 'user', content: ACTION_PROMPTS[params.action] })
  } else if (turns.length === 0) {
    turns.push({ role: 'user', content: ACTION_PROMPTS.keypoints })
  }

  // Si hay un fragmento subrayado/seleccionado, lo adjuntamos al último turno del usuario
  if (cleanedExcerpt && turns.length > 0) {
    const lastIdx = turns.length - 1
    if (turns[lastIdx].role === 'user') {
      turns[lastIdx] = {
        role: 'user',
        content: `Fragmento seleccionado en mis apuntes:\n"""\n${cleanedExcerpt.slice(0, 3500)}\n"""\n\nConsulta: ${turns[lastIdx].content}`
      }
    }
  }

  const res = await callProvider(
    cfg,
    {
      systemPrompt: systemParts.join('\n'),
      turns,
      temperature: 0.35
    },
    deps?.fetchImpl
  )

  if (!res.ok) return res

  return {
    ok: true,
    data: { answer: res.text },
    provider: cfg.provider,
    model: res.model,
    truncated,
    extractedPages: params.extractedPages
  }
}

const SYLLABUS_SCHEMA = {
  type: 'OBJECT',
  required: ['topics'],
  properties: {
    topics: {
      type: 'ARRAY',
      items: { type: 'STRING' }
    }
  }
}

export function validateSyllabusTopics(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return []
  const list = (raw as { topics?: unknown }).topics
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const clean = item.replace(/^\s*[-*•]\s*/, '').trim()
    if (!clean || clean.length > 140) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out.slice(0, 50)
}

/**
 * Extrae el listado limpio de temas o unidades de una guía docente / PDF de apuntes.
 */
export async function extractSyllabusTopics(
  params: { subjectName?: string; content: string },
  deps?: { env?: AiEnv; fetchImpl?: typeof fetch }
): Promise<AiResult<ExtractSyllabusResponse>> {
  const cleaned = params.content.trim()
  if (cleaned.length < 30) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_CONTENT',
        message: 'El documento no contiene suficiente texto seleccionable para extraer el temario.'
      }
    }
  }

  const cfg = resolveConfig(deps?.env)
  if ('code' in cfg) return { ok: false, error: cfg }

  const excerpt = cleaned.slice(0, 24_000)
  const systemPrompt =
    'Eres un asistente académico que extrae el índice de temas o bloques principales de una asignatura en español. Devuelve EXCLUSIVAMENTE JSON válido con la clave "topics".'

  const userPrompt = `Extrae la lista ordenada de temas o unidades de estudio a partir de este documento${params.subjectName ? ` de la asignatura "${params.subjectName}"` : ''}.
- Devuelve títulos limpios y concisos (ej. "Tema 1: Álgebra lineal y matrices", "Tema 2: Cálculo diferencial").
- No incluyas bibliografía, criterios de evaluación ni horarios: solo los temas de estudio (entre 3 y 35 temas).

Devuelve estrictamente:
{ "topics": ["Tema 1: ...", "Tema 2: ..."] }

DOCUMENTO:
"""
${excerpt}
"""`

  const res = await callProvider(
    cfg,
    {
      systemPrompt,
      turns: [{ role: 'user', content: userPrompt }],
      jsonSchema: SYLLABUS_SCHEMA,
      temperature: 0.2
    },
    deps?.fetchImpl
  )
  if (!res.ok) return res

  try {
    const parsed = parseStrictJson(res.text)
    const topics = validateSyllabusTopics(parsed)
    if (topics.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_JSON',
          provider: cfg.provider,
          message: 'No se pudieron identificar temas claros en ese documento.'
        }
      }
    }
    return {
      ok: true,
      data: { topics },
      provider: cfg.provider,
      model: res.model
    }
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_JSON',
        provider: cfg.provider,
        message: 'No se pudo interpretar la lista de temas devuelta por la IA.'
      }
    }
  }
}

const SCHEDULE_SCHEMA = {
  type: 'OBJECT',
  required: ['summary', 'examFocus', 'priorities', 'schedule', 'tips'],
  properties: {
    summary: { type: 'STRING' },
    examFocus: { type: 'STRING' },
    priorities: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['topicTitle', 'priority', 'reason', 'recommendedAction'],
        properties: {
          topicTitle: { type: 'STRING' },
          priority: { type: 'STRING', enum: ['alta', 'media', 'baja'] },
          reason: { type: 'STRING' },
          recommendedAction: { type: 'STRING' }
        }
      }
    },
    schedule: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['date', 'dayLabel', 'topics', 'focus', 'estimatedMinutes', 'intervalLabel'],
        properties: {
          date: { type: 'STRING' },
          dayLabel: { type: 'STRING' },
          topics: { type: 'ARRAY', items: { type: 'STRING' } },
          focus: { type: 'STRING' },
          estimatedMinutes: { type: 'INTEGER' },
          intervalLabel: { type: 'STRING' }
        }
      }
    },
    tips: { type: 'ARRAY', items: { type: 'STRING' } }
  }
}

export function validateSpacedPlan(raw: unknown): SpacedRepetitionPlan | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  const priorities: PrioritizedTopic[] = []
  if (Array.isArray(obj.priorities)) {
    for (const item of obj.priorities) {
      if (!item || typeof item !== 'object') continue
      const p = item as Record<string, unknown>
      const topicTitle = typeof p.topicTitle === 'string' ? p.topicTitle.trim() : ''
      const rawPrio = typeof p.priority === 'string' ? p.priority.toLowerCase().trim() : 'media'
      const priority: PrioritizedTopic['priority'] =
        rawPrio === 'alta' || rawPrio === 'baja' ? rawPrio : 'media'
      const reason = typeof p.reason === 'string' ? p.reason.trim() : ''
      const recommendedAction =
        typeof p.recommendedAction === 'string' ? p.recommendedAction.trim() : ''
      if (topicTitle) {
        priorities.push({ topicTitle, priority, reason, recommendedAction })
      }
    }
  }

  const schedule: SpacedReviewSession[] = []
  if (Array.isArray(obj.schedule)) {
    for (const item of obj.schedule) {
      if (!item || typeof item !== 'object') continue
      const s = item as Record<string, unknown>
      const date =
        typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date.trim()) ? s.date.trim() : ''
      const dayLabel = typeof s.dayLabel === 'string' ? s.dayLabel.trim() : date
      const topics = Array.isArray(s.topics)
        ? s.topics
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim())
        : []
      const focus = typeof s.focus === 'string' ? s.focus.trim() : ''
      const estimatedMinutes =
        typeof s.estimatedMinutes === 'number' && Number.isFinite(s.estimatedMinutes)
          ? Math.max(10, Math.min(240, Math.round(s.estimatedMinutes)))
          : 45
      const intervalLabel = typeof s.intervalLabel === 'string' ? s.intervalLabel.trim() : 'Repaso'
      if (date && topics.length > 0) {
        schedule.push({ date, dayLabel, topics, focus, estimatedMinutes, intervalLabel })
      }
    }
  }

  if (priorities.length === 0 && schedule.length === 0) return null

  const summary = typeof obj.summary === 'string' ? obj.summary.trim() : ''
  const examFocus = typeof obj.examFocus === 'string' ? obj.examFocus.trim() : ''
  const tips = Array.isArray(obj.tips)
    ? obj.tips
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim())
    : []

  return { summary, examFocus, priorities, schedule, tips }
}

/**
 * Analiza los temas flojos/pendientes del checklist junto con las fechas de examen
 * y genera un plan de repaso con repetición espaciada en JSON estricto.
 */
export async function prioritizeStudySchedule(
  request: PrioritizeScheduleRequest,
  deps?: { env?: AiEnv; fetchImpl?: typeof fetch }
): Promise<AiResult<SpacedRepetitionPlan>> {
  if (!request.topics || request.topics.length === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_CONTENT',
        message: 'Añade al menos un tema al temario antes de generar el plan de repaso.'
      }
    }
  }

  const cfg = resolveConfig(deps?.env)
  if ('code' in cfg) return { ok: false, error: cfg }

  const systemPrompt = [
    'Eres un orientador académico experto en repetición espaciada (intervalos crecientes 1d, 2-3d, 5-7d, repaso pre-examen).',
    'Responde SIEMPRE en español y EXCLUSIVAMENTE con un objeto JSON válido, sin texto adicional ni markdown.',
    'Prioriza primero los temas marcados como "flojos", luego los pendientes (0 vueltas) y en curso, y deja los dominados para repasos ligeros de mantenimiento.'
  ].join(' ')

  const topicsSummary = request.topics.map((t) => ({
    titulo: t.title,
    flojo: t.weak,
    vueltas: `${t.reviews}/${t.targetVueltas}`,
    progresoPct: t.progressPct,
    fases: {
      leido: t.phases.read,
      resumen: t.phases.summary,
      repasado: t.phases.reviewed
    }
  }))

  const examsSummary =
    request.exams.length > 0
      ? request.exams.map((e) => ({
          titulo: e.title,
          fecha: e.date,
          diasRestantes: e.daysLeft
        }))
      : 'Sin fechas de examen próximas registradas (propón un ciclo de repetición espaciada de 14 días desde hoy).'

  const userPrompt = `Diseña un plan realista de estudio y repaso con repetición espaciada para la asignatura "${request.subjectName}".

Fecha actual (hoy): ${request.todayIso}
Objetivo de vueltas por tema: ${request.targetVueltas}

Exámenes próximos:
${JSON.stringify(examsSummary, null, 2)}

Estado actual del temario:
${JSON.stringify(topicsSummary, null, 2)}

Reglas estrictas:
1. Todas las fechas en "schedule" deben estar en formato YYYY-MM-DD, empezar desde ${request.todayIso} en adelante y, si hay examen próximo, concentrar el repaso antes de la fecha del examen.
2. Genera entre 5 y 10 sesiones distribuidas con intervalos de repetición espaciada (ej. "Día 1 · Base", "+2 días · 1.er repaso", "+5 días · Consolidación", "Pre-examen · Simulacro").
3. Incluye en "priorities" todos los temas relevantes ordenados de mayor a menor prioridad ("alta", "media", "baja").

Devuelve estrictamente este JSON:
{
  "summary": "Diagnóstico breve de la situación actual y estrategia general",
  "examFocus": "Resumen del horizonte temporal hasta el próximo examen o ciclo de 14 días",
  "priorities": [
    {
      "topicTitle": "Nombre exacto del tema",
      "priority": "alta",
      "reason": "Por qué tiene esta prioridad (flojo, 0 vueltas, sin resumen...)",
      "recommendedAction": "Acción concreta (p. ej. lectura activa + esquema + ejercicios)"
    }
  ],
  "schedule": [
    {
      "date": "YYYY-MM-DD",
      "dayLabel": "Sesión 1 · Arranque temas críticos",
      "topics": ["Tema X", "Tema Y"],
      "focus": "Qué hacer exactamente en esta sesión",
      "estimatedMinutes": 60,
      "intervalLabel": "Día 1"
    }
  ],
  "tips": ["Consejo breve 1", "Consejo breve 2"]
}`

  const res = await callProvider(
    cfg,
    {
      systemPrompt,
      turns: [{ role: 'user', content: userPrompt }],
      jsonSchema: SCHEDULE_SCHEMA,
      temperature: 0.35
    },
    deps?.fetchImpl
  )
  if (!res.ok) return res

  try {
    const parsed = parseStrictJson(res.text)
    const validated = validateSpacedPlan(parsed)
    if (!validated) {
      return {
        ok: false,
        error: {
          code: 'INVALID_JSON',
          provider: cfg.provider,
          message: 'La IA no devolvió un plan de repaso válido. Inténtalo de nuevo.'
        }
      }
    }
    return {
      ok: true,
      data: validated,
      provider: cfg.provider,
      model: res.model
    }
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_JSON',
        provider: cfg.provider,
        message: 'No se pudo interpretar el JSON del plan de repaso. Vuelve a intentarlo.'
      }
    }
  }
}
