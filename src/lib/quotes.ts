export type QuoteCategory =
  'esfuerzo' | 'disciplina' | 'silencio' | 'constancia' | 'ventaja' | 'vocacion'

export const QUOTE_CATEGORIES: { id: QuoteCategory; label: string; emoji: string }[] = [
  { id: 'esfuerzo', label: 'Esfuerzo', emoji: '🔥' },
  { id: 'disciplina', label: 'Disciplina', emoji: '🧭' },
  { id: 'silencio', label: 'En silencio', emoji: '🤫' },
  { id: 'constancia', label: 'Constancia', emoji: '🌱' },
  { id: 'ventaja', label: 'Cuando otros no lo hacen', emoji: '🌙' },
  { id: 'vocacion', label: 'Tu porqué', emoji: '🩺' }
]

export interface Quote {
  text: string
  /** Por qué esta idea es cierta y te sirve */
  why: string
  category: QuoteCategory
}

export const QUOTES: Quote[] = [
  // Esfuerzo
  {
    category: 'esfuerzo',
    text: 'El esfuerzo de hoy es el orgullo de tu yo del futuro.',
    why: 'Lo que cuesta ahora se convierte en conocimiento que nadie te puede quitar. Cada hora es una inversión, no un gasto.'
  },
  {
    category: 'esfuerzo',
    text: 'No tienes que sentirte con ganas. Tienes que empezar; las ganas llegan después.',
    why: 'La motivación suele aparecer al actuar, no antes. Los primeros cinco minutos son la parte más difícil; después todo fluye.'
  },
  {
    category: 'esfuerzo',
    text: 'Lo difícil no es estudiar mucho: es volver a sentarte cuando ya estás agotado.',
    why: 'El cansancio es normal y no significa que vayas mal. Sentarte de nuevo es lo que te separa de tu meta.'
  },
  {
    category: 'esfuerzo',
    text: 'Cada tema que entiendes hoy es una herramienta más que te acompañará siempre.',
    why: 'Estudiar no es solo aprobar: es construir criterio y capacidad real para tu futuro. Eso le da sentido a cada página.'
  },
  // Disciplina
  {
    category: 'disciplina',
    text: 'La disciplina es hacer lo que toca aunque no apetezca, y hacerlo hasta que se vuelva hábito.',
    why: 'La motivación va y viene, pero un hábito sostiene tus días buenos y malos por igual.'
  },
  {
    category: 'disciplina',
    text: 'Un plan sencillo que cumples vale más que un plan perfecto que abandonas.',
    why: 'Evita el todo o nada. Es mejor una hora real cada día que un maratón de ocho horas que nunca llega.'
  },
  {
    category: 'disciplina',
    text: 'Tu futuro se decide en las decisiones pequeñas y aburridas de cada día.',
    why: 'Nadie ve el momento exacto en el que se gana un examen: se gana en las tardes normales, repitiendo lo que toca.'
  },
  {
    category: 'disciplina',
    text: 'La libertad que quieres mañana se paga con la disciplina de hoy.',
    why: 'Quien se organiza y estudia a tiempo después descansa sin culpa. La disciplina compra tranquilidad.'
  },
  // En silencio
  {
    category: 'silencio',
    text: 'Trabaja en silencio y deja que tus resultados hagan el ruido.',
    why: 'No necesitas anunciar tu progreso ni demostrar nada a nadie. Lo que construyes en privado se nota solo.'
  },
  {
    category: 'silencio',
    text: 'Lo que más crece es lo que se cuida sin público.',
    why: 'Las raíces no se ven y sostienen al árbol entero. Tu preparación callada es esa raíz.'
  },
  {
    category: 'silencio',
    text: 'No compares tu capítulo uno con el capítulo veinte de otra persona.',
    why: 'Cada una va a su ritmo y con su historia. Comparar solo te roba energía; centrarte en tu avance te la da.'
  },
  {
    category: 'silencio',
    text: 'Tu paz mental es parte del estudio: protégela como proteges tu tiempo.',
    why: 'Descansar, comer bien y desconectar no es perder el tiempo: es lo que hace que lo estudiado se quede.'
  },
  // Constancia
  {
    category: 'constancia',
    text: 'Una gota no rompe la piedra por fuerza, sino por caer cada día.',
    why: 'La constancia pesa más que la intensidad. Pequeños avances repetidos hacen cambios enormes con el tiempo.'
  },
  {
    category: 'constancia',
    text: 'Un día malo no borra una semana buena.',
    why: 'Fallar un día es humano. Lo importante es no abandonar: vuelve mañana sin castigarte.'
  },
  {
    category: 'constancia',
    text: 'Avanzar despacio sigue siendo avanzar.',
    why: 'Mientras no te detengas, te acercas. No hace falta ir rápido, hace falta no parar.'
  },
  {
    category: 'constancia',
    text: 'Repetir no es aburrido: es la forma en que el cerebro convierte lo difícil en fácil.',
    why: 'La memoria se fortalece con repaso espaciado. Cada repaso hace que el siguiente cueste menos.'
  },
  // Ventaja
  {
    category: 'ventaja',
    text: 'Mientras otros lo dejan para mañana, tú estás ganando ventaja hoy.',
    why: 'La mayoría pospone. Solo con ser constante ya te distingues, sin necesidad de ser la más brillante.'
  },
  {
    category: 'ventaja',
    text: 'Cuando nadie te mira y sigues estudiando, ahí es donde te conviertes en profesional.',
    why: 'La verdadera vocación se muestra en lo que haces sin aplausos ni obligación.'
  },
  {
    category: 'ventaja',
    text: 'No necesitas ser el mejor: necesitas ser quien no se rinde.',
    why: 'El talento ayuda, pero quien persevera suele llegar más lejos que quien solo confía en el talento.'
  },
  {
    category: 'ventaja',
    text: 'Las tardes que otros desperdician son las que tú puedes convertir en tu ventaja.',
    why: 'Pequeñas horas bien usadas, sumadas durante meses, marcan una diferencia que parece imposible desde fuera.'
  },
  // Vocación
  {
    category: 'vocacion',
    text: 'Recuerda por qué empezaste: el esfuerzo de hoy construye las oportunidades de mañana.',
    why: 'Conectar con tu porqué es el mejor combustible cuando el temario parece infinito.'
  },
  {
    category: 'vocacion',
    text: 'Tu vocación no es un destino lejano: se construye en cada página que entiendes hoy.',
    why: 'Dividir la meta enorme en tareas del día la hace alcanzable y te da una sensación real de progreso.'
  },
  {
    category: 'vocacion',
    text: 'Está bien sentir cansancio. No está bien olvidar lo lejos que has llegado.',
    why: 'Mirar atrás ayuda a ver el progreso que el día a día esconde. Ya has superado cosas que antes te parecían imposibles.'
  },
  {
    category: 'vocacion',
    text: 'Tú puedes con esto. Paso a paso, tema a tema, día a día.',
    why: 'La confianza no llega antes del esfuerzo: se construye con él. Y ya estás en ello. 💜'
  }
]
