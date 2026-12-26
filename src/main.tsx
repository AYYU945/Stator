import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { syncServiceWorkerForRuntime } from './lib/runtimeAdapter.ts';
import './index.css';

void syncServiceWorkerForRuntime();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary scopeLabel="Stator" fullPage>
    <App />
  </ErrorBoundary>
);
