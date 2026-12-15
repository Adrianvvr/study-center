import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.studycenter.app',
  appName: 'Study Center',
  webDir: 'out/renderer',
  server: {
    androidScheme: 'https'
  }
}

export default config
