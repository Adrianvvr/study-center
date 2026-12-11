import { describe, expect, it, vi } from 'vitest'
import {
  askStudyAssistant,
  extractSyllabusTopics,
  getAiStatus,
  parseStrictJson,
  prioritizeStudySchedule,
  validateSpacedPlan,
  validateSyllabusTopics
} from '../electron/main/aiService'

describe('electron/main/aiService', () => {
  it('prioriza Gemini (gemini-3.8-flash) por defecto cuando no hay proveedor forzado', () => {
    const status = getAiStatus({})
    expect(status.provider).toBe('gemini')
    expect(status.model).toBe('gemini-3.8-flash')
    expect(status.configured).toBe(false)

    const withGemini = getAiStatus({ GEMINI_API_KEY: 'test-key' })
    expect(withGemini.provider).toBe('gemini')
    expect(withGemini.configured).toBe(true)

    const withOnlyGroq = getAiStatus({ GROQ_API_KEY: 'groq-key' })
    expect(withOnlyGroq.provider).toBe('groq')
    expect(withOnlyGroq.model).toBe('llama-3.3-70b-versatile')
    expect(withOnlyGroq.configured).toBe(true)
  })

  it('limpia bloques markdown ```json y parsea JSON estricto', () => {
    const parsed = parseStrictJson('```json\n{"topics":["Tema 1"]}\n```')
    expect(parsed).toEqual({ topics: ['Tema 1'] })
  })

  it('valida y deduplica temas del programa extraídos con IA', () => {
    const topics = validateSyllabusTopics({
      topics: [' - Tema 1: Matrices ', 'Tema 2: Derivadas', 'tema 1: matrices', '']
    })
    expect(topics).toEqual(['Tema 1: Matrices', 'Tema 2: Derivadas'])
  })

  it('devuelve MISSING_API_KEY cuando falta la clave en .env', async () => {
    const res = await askStudyAssistant(
      {
        sourceTitle: 'Tema 1',
        content: 'Apuntes sobre espacios vectoriales y aplicaciones lineales.',
        messages: [{ role: 'user', content: '¿Qué es un autovalor?' }]
      },
      { env: {} }
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe('MISSING_API_KEY')
      expect(res.error.provider).toBe('gemini')
    }
  })

  it('controla el límite de cuota 429 Too Many Requests con Retry-After', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response('rate limited', {
        status: 429,
        headers: { 'retry-after': '30' }
      })
    }) as unknown as typeof fetch

    const res = await askStudyAssistant(
      {
        sourceTitle: 'Tema 1',
        content: 'La varianza mide la dispersión cuadrática media respecto a la esperanza.',
        messages: [{ role: 'user', content: 'Explícamelo fácil' }]
      },
      { env: { GEMINI_API_KEY: 'fake-key' }, fetchImpl: mockFetch }
    )

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe('RATE_LIMIT')
      expect(res.error.retryAfterSeconds).toBe(30)
    }
  })

  it('responde consultas contextualizadas incluyendo fragmento seleccionado', async () => {
    let capturedBody = ''
    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = String(init?.body ?? '')
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Un **autovalor** indica el factor de escala del autovector.' }]
              }
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }) as unknown as typeof fetch

    const res = await askStudyAssistant(
      {
        sourceTitle: 'Álgebra Lineal',
        subjectName: 'Matemáticas',
        content: 'Sea A una matriz cuadrada. Av = λv define autovalores y autovectores.',
        selectedExcerpt: 'Av = λv',
        messages: [{ role: 'user', content: '¿Qué significa geométricamente?' }]
      },
      { env: { GEMINI_API_KEY: 'fake-key' }, fetchImpl: mockFetch }
    )

    expect(res.ok).toBe(true)
    expect(capturedBody).toContain('Av = λv')
    if (res.ok) {
      expect(res.data.answer).toContain('autovalor')
    }
  })

  it('descubre automáticamente un modelo Flash alternativo si Gemini devuelve 404', async () => {
    let callCount = 0
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1beta/models?')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-3.8-flash',
                supportedGenerationMethods: ['generateContent']
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      callCount++
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            error: {
              code: 404,
              message: 'This model models/gemini-2.5-flash is no longer available to new users.'
            }
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: JSON.stringify({ topics: ['Tema 1: Límites', 'Tema 2: Integrales'] }) }
                ]
              }
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }) as unknown as typeof fetch

    const res = await extractSyllabusTopics(
      {
        subjectName: 'Cálculo',
        content:
          'Guía docente del módulo de Cálculo: Tema 1 Límites y continuidad, Tema 2 Integrales.'
      },
      {
        env: { GEMINI_API_KEY: 'fake-key', GEMINI_MODEL: 'gemini-2.5-flash' },
        fetchImpl: mockFetch
      }
    )

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.model).toBe('gemini-3.8-flash')
      expect(res.data.topics).toEqual(['Tema 1: Límites', 'Tema 2: Integrales'])
    }
  })

  it('valida y devuelve un plan de repetición espaciada correctamente', async () => {
    const planPayload = {
      summary: 'Prioriza los temas flojos antes del parcial.',
      examFocus: 'Quedan 10 días para el Parcial 1.',
      priorities: [
        {
          topicTitle: 'Tema 2: Estadística',
          priority: 'alta',
          reason: 'Marcado como flojo y 0 vueltas',
          recommendedAction: 'Hacer esquema y ejercicios prácticos'
        }
      ],
      schedule: [
        {
          date: '2026-12-12',
          dayLabel: 'Sesión 1',
          topics: ['Tema 2: Estadística'],
          focus: 'Lectura activa y resumen',
          estimatedMinutes: 60,
          intervalLabel: 'Día 1'
        }
      ],
      tips: ['Alterna bloques Pomodoro de 25 min con práctica activa.']
    }

    expect(validateSpacedPlan(planPayload)?.schedule).toHaveLength(1)

    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(planPayload) }] } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }) as unknown as typeof fetch

    const res = await prioritizeStudySchedule(
      {
        subjectName: 'Matemáticas',
        todayIso: '2026-12-11',
        targetVueltas: 2,
        topics: [
          {
            id: 't1',
            title: 'Tema 2: Estadística',
            weak: true,
            reviews: 0,
            targetVueltas: 2,
            phases: { read: false, summary: false, reviewed: false },
            progressPct: 0
          }
        ],
        exams: [{ id: 'e1', title: 'Parcial 1', date: '2026-12-21', daysLeft: 10 }]
      },
      { env: { GEMINI_API_KEY: 'fake-key' }, fetchImpl: mockFetch }
    )

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.priorities[0].priority).toBe('alta')
      expect(res.data.schedule[0].date).toBe('2026-12-12')
    }
  })
})
