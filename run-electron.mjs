// Wrapper para ejecutar electron-vite limpiando variables como ELECTRON_RUN_AS_NODE
// que heredan las terminales integradas en IDEs basados en Electron.
import { spawn } from 'child_process'

delete process.env.ELECTRON_RUN_AS_NODE

const isWin = process.platform === 'win32'
const subArgs = process.argv.slice(2)
const subCmd = subArgs.length ? subArgs.join(' ') : 'dev'

const cmd = isWin ? 'cmd.exe' : 'npx'
const args = isWin ? ['/c', `npx electron-vite ${subCmd}`] : ['electron-vite', ...subArgs]

const child = spawn(cmd, args, { stdio: 'inherit', env: process.env })
child.on('exit', (code) => process.exit(code ?? 0))
