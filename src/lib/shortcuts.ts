export interface ShortcutDef {
  keys: string[]
  label: string
}

export interface ShortcutGroup {
  title: string
  items: ShortcutDef[]
}

/** Fuente única: la usa tanto el modal de ayuda como la página de Ajustes. */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Pomodoro',
    items: [
      { keys: ['Espacio'], label: 'Iniciar / pausar' },
      { keys: ['Ctrl', 'Shift', 'P'], label: 'Abrir / cerrar panel rápido sin salir' },
      { keys: ['Alt', 'R'], label: 'Reiniciar fase' },
      { keys: ['Alt', 'S'], label: 'Saltar fase' }
    ]
  },
  {
    title: 'Navegación',
    items: [
      { keys: ['Ctrl', '1'], label: 'Inicio' },
      { keys: ['Ctrl', '2'], label: 'Agenda' },
      { keys: ['Ctrl', '3'], label: 'Pomodoro' },
      { keys: ['Ctrl', '4'], label: 'Asignaturas' },
      { keys: ['Ctrl', '5'], label: 'Notas' },
      { keys: ['Ctrl', '6'], label: 'Motivación' },
      { keys: ['Ctrl', '7'], label: 'Ajustes' }
    ]
  },
  {
    title: 'General',
    items: [
      { keys: ['Ctrl', 'K'], label: 'Buscar y acciones rápidas' },
      { keys: ['Ctrl', 'Shift', 'R'], label: 'Abrir / cerrar recordatorios' },
      { keys: ['Ctrl', 'Shift', 'F'], label: 'Modo concentración (activar / salir)' },
      { keys: ['Ctrl', 'Shift', 'T'], label: 'Cambiar tema claro / oscuro' },
      { keys: ['?'], label: 'Mostrar esta ayuda (también F1)' },
      { keys: ['Esc'], label: 'Cerrar ventanas / salir de concentración' }
    ]
  }
]
