import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Registra o Service Worker com segurança (evita falhas via file:// ou navegadores sem suporte)
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' ||
    window.location.protocol === 'http:')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        void registration.update();
      })
      .catch(() => {
        // Silencia erros em ambientes restritos de preview ou sem suporte a SW
      });
  });
}
