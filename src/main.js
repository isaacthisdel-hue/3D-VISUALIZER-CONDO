import './style.css';
import { renderPicker } from './picker.js';

const app = document.getElementById('app');
let current = null; // active viewer (has dispose())

async function loadApartment(id) {
  const index = await fetch('/apartments/index.json').then((r) => r.json());
  const entry = index.find((e) => e.id === id);
  if (!entry) throw new Error(`Apartment "${id}" not found in index.json`);
  return fetch(`/apartments/${entry.file}`).then((r) => r.json());
}

async function route() {
  if (current) { current.dispose(); current = null; }
  app.innerHTML = '';
  const m = location.hash.match(/^#\/apt\/([\w-]+)/);
  if (m) {
    app.innerHTML = '<div class="loading">Chargement…</div>';
    try {
      const [data, { Viewer }] = await Promise.all([loadApartment(m[1]), import('./viewer/Viewer.js')]);
      app.innerHTML = '';
      current = new Viewer(app, data);
      window.__viewer = current; // handy for debugging in the console
    } catch (err) {
      console.error(err);
      app.innerHTML = `<div class="loading">Impossible de charger cet appartement.<br><small>${err.message}</small></div>`;
    }
  } else {
    await renderPicker(app);
  }
}

window.addEventListener('hashchange', route);
route();
