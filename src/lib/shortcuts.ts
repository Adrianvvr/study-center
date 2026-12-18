import { NAV_ITEMS } from './nav'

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
    items: NAV_ITEMS.map((item, idx) => ({
      keys: ['Ctrl', String(idx + 1)],
      label: item.label
    }))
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
