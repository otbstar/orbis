// Sonnenstand: Punkt, an dem die Sonne senkrecht steht (Genauigkeit ~0,5°, ausreichend für Tag/Nacht).
// Formeln nach NOAA Solar Calculator (Deklination, Zeitgleichung).
const RAD = Math.PI / 180;

export function subsolarPoint(date: Date): { lat: number; lon: number } {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
  // Rektaszension und Zeitgleichung
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  let eqt = (L * RAD - ra) / RAD; // Grad
  eqt = ((eqt + 540) % 360) - 180;
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  let lon = -15 * (utcHours - 12) - eqt;
  lon = ((lon + 540) % 360) - 180;
  return { lat: decl / RAD, lon };
}
