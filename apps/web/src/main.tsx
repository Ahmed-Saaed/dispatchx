import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { App } from './App';
import { store } from './core/store';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root mount element #root is missing from index.html.');
}

createRoot(rootEl).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
);
