import '@fontsource-variable/outfit/wght.css';
import './styles.css';
import { App } from './app.js';

const ui = document.getElementById('ui');

function fail(message) {
  const note = document.createElement('p');
  note.className = 'fallback';
  note.textContent = message;
  ui.replaceChildren(note);
}

App.start(document.getElementById('stage'), ui).catch((error) => {
  console.error(error);
  fail(error.message === 'webgl2'
    ? 'cadence. draws with WebGL 2, which this browser has turned off. Try a current version of Chrome, Safari, Firefox or Edge.'
    : 'cadence. could not load. Check your connection and reload the page.');
});
