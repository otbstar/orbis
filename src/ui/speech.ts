// Vorlesen mit der Sprachausgabe des Browsers (Web Speech API).
// Nutzt nur Stimmen, die auf dem Gerät installiert sind – es wird nichts ins Netz geschickt
// (Online-Stimmen werden bewusst gemieden, wenn eine lokale deutsche Stimme da ist).
let voice: SpeechSynthesisVoice | null | undefined;

function pickVoice(): SpeechSynthesisVoice | null {
  const vs = window.speechSynthesis?.getVoices() ?? [];
  const de = vs.filter(v => v.lang?.toLowerCase().startsWith('de'));
  return de.find(v => v.localService) ?? de[0] ?? null;
}

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speak(text: string): void {
  if (!canSpeak()) return;
  try {
    if (voice === undefined || voice === null) voice = pickVoice();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/→/g, ' zu ').replace(/…/g, ''));
    u.lang = 'de-DE';
    if (voice) u.voice = voice;
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  } catch { /* Sprachausgabe nicht verfügbar */ }
}

export function stopSpeaking(): void {
  try { window.speechSynthesis?.cancel(); } catch { /* egal */ }
}

if (canSpeak()) window.speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); };
