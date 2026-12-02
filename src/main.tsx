import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Only answers Android's "Share to Career OS" on the device; it caches nothing.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/share-sw.js').catch(() => {
      /* sharing just isn't offered */
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
