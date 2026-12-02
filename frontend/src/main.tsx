import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './i18n/config';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/features/auth/store';

window.addEventListener('storage', (event) => {
  if (event.key === 'apex:logout') {
    useAuthStore.getState().logout();
    queryClient.clear();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
