import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import BuildLiteAuthProvider from './auth/BuildLiteAuthProvider.jsx'
import { applyInitialTheme } from './theme/themePreference.js'

// Light by default; a signed-in user's saved theme is applied as soon as they are known.
applyInitialTheme()

if (import.meta.env.DEV) {
  void import('./cvr/cvrLedgerMigrationDevtools.js').then((module) => {
    module.attachCvrLedgerMigrationDevtools()
  })
  void import('./revenue/revenueSettingsMigrationDevtools.js').then((module) => {
    module.attachRevenueSettingsMigrationDevtools()
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BuildLiteAuthProvider><App /></BuildLiteAuthProvider>
  </StrictMode>,
)
