import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import {HelmetProvider} from 'react-helmet-async';
import './index.css'
import App from './App.tsx'

function removePrerenderedSeoTags() {
  document.head.querySelectorAll(
    'title, link[rel="canonical"], meta[name="description"], meta[name="keywords"], meta[name="robots"], meta[name="language"], meta[name^="geo."], meta[name="ICBM"], meta[property^="og:"], meta[name^="twitter:"], script[type="application/ld+json"]'
  ).forEach((element) => element.remove());
}

removePrerenderedSeoTags();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      <App />
    </HelmetProvider>
  </StrictMode>,
)
