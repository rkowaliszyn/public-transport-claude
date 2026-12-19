import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { installGlobalLogging } from './lib/log';
import { initStore } from './state/store';
import { startSyncRunner } from './state/syncRunner';

installGlobalLogging();
void initStore().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  startSyncRunner();
});
