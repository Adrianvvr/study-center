import { app, shell, BrowserWindow, screen, nativeImage } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { config as loadEnv } from 'dotenv'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import iconPng from '../../resources/icon.png?asset'
import iconIco from '../../resources/icon.ico?asset'
import { registerIpcHandlers } from './ipc'
import { isSafeExternalUrl } from './security'
import { dataDir } from './store'

// Nombre oficial de la aplicación
app.setName('Study Center')

// Carga de variables de entorno (.env en raíz de proyecto o en userData para builds empaquetados)
function loadAppEnv(): void {
  const candidates = [
    join(process.cwd(), '.env'),
    join(app.getAppPath(), '.env'),
    join(app.getPath('userData'), '.env')
  ]
  for (const envPath of candidates) {
    if (existsSync(envPath)) {
      loadEnv({ path: envPath, override: false })
    }
  }
}
loadAppEnv()

interface WindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized?: boolean
}

const winStateFile = (): string => join(dataDir(), 'window-state.json')

function loadWindowState(): WindowState {
  const fallback: WindowState = { width: 1240, height: 820, maximized: false }
  try {
    const raw = JSON.parse(readFileSync(winStateFile(), 'utf-8')) as Partial<WindowState>
    const width = typeof raw.width === 'number' && raw.width >= 520 ? raw.width : fallback.width
    const height =
      typeof raw.height === 'number' && raw.height >= 480 ? raw.height : fallback.height
    if (typeof raw.x === 'number' && typeof raw.y === 'number') {
      const visible = screen.getAllDisplays().some((d) => {
        const b = d.workArea
        return (
          raw.x! + width > b.x + 80 &&
          raw.x! < b.x + b.width - 80 &&
          raw.y! + height > b.y + 80 &&
          raw.y! < b.y + b.height - 80
        )
      })
      if (visible) {
        return { x: raw.x, y: raw.y, width, height, maximized: Boolean(raw.maximized) }
      }
    }
    return { width, height, maximized: Boolean(raw.maximized) }
  } catch {
    return fallback
  }
}

function saveWindowState(win: BrowserWindow): void {
  try {
    const maximized = win.isMaximized()
    const b = win.getNormalBounds()
    const state: WindowState = {
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      maximized
    }
    mkdirSync(dataDir(), { recursive: true })
    writeFileSync(winStateFile(), JSON.stringify(state), 'utf-8')
  } catch {
    /* ignore */
  }
}

function createWindow(): void {
  const saved = loadWindowState()
  const appIcon = nativeImage.createFromPath(process.platform === 'win32' ? iconIco : iconPng)

  // Create the browser window.
  const mainWindow = new BrowserWindow({
    title: 'Study Center',
    x: saved.x,
    y: saved.y,
    width: saved.width,
    height: saved.height,
    minWidth: 520,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    icon: appIcon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.platform === 'win32' && !appIcon.isEmpty()) {
    mainWindow.setIcon(appIcon)
  }

  mainWindow.on('ready-to-show', () => {
    if (saved.maximized) mainWindow.maximize()
    mainWindow.show()
  })

  mainWindow.on('close', () => {
    saveWindowState(mainWindow)
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (is.dev && devUrl && url.startsWith(devUrl)) return
    event.preventDefault()
    if (isSafeExternalUrl(url)) void shell.openExternal(url)
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows (debe ser un identificador único de tu app, no 'com.electron')
  electronApp.setAppUserModelId('com.studycenter.app')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Persistencia local (settings, notas, asignaturas, recordatorios)
  registerIpcHandlers()

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
