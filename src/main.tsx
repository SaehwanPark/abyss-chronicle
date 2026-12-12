import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import './ui/styles.css';

const Adventure = lazy(() => import('./adventure/Adventure.tsx'));
const adventure = new URLSearchParams(location.search).get('mode') === 'adventure';
const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    {adventure ? <Suspense fallback="납골당을 여는 중…"><Adventure /></Suspense> : <App />}
  </StrictMode>,
);
