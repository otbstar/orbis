import './styles.css';
import { App } from './ui/app';
import { mainCentroid } from './globe/geo';
import { subsolarPoint } from './globe/sun';
import { ambientState, renderTo } from './ui/ambient';

const app = new App();
(window as any).orbis = app; // zum Ausprobieren in der Konsole
(app as any).test = { centroid: mainCentroid, sun: subsolarPoint, ambientState, renderTo }; // Hilfen für die Browser-Tests
app.start().catch(err => {
  console.error(err);
  const t = document.getElementById('toast');
  if (t) { t.textContent = 'Fehler beim Start: ' + (err?.message ?? err); t.classList.add('show'); }
});
