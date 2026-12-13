import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.tsx'
import { ToastProvider } from './components/common/Toast.tsx'
import { initBackendFailover } from './lib/api.ts'
import './index.css'

// The app used to seed a shared key into every browser. It protected nothing (it shipped in this
// bundle), so drop the stale copy; only a key the user typed in Settings is ever sent now.
if (localStorage.getItem('manga-api-key') === 'mgdl-creator') {
  localStorage.removeItem('manga-api-key')
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

initBackendFailover().then(() => {
  const staticShell = document.getElementById('root-static')
  if (staticShell) staticShell.remove()
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ToastProvider>
            <App />
          </ToastProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </React.StrictMode>,
  )
})
