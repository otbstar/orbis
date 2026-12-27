import { describe, expect, it } from 'vitest';
import { checkAnswer, levenshtein, normalize } from '../src/game/answer';

describe('Normalisierung', () => {
  it('Umlaute, ß, Akzente, Satzzeichen', () => {
    expect(normalize('Zürich')).toBe('zuerich');
    expect(normalize('Straße')).toBe('strasse');
    expect(normalize('  Côte d’Ivoire ')).toBe('cote divoire');
    expect(normalize('St. George’s')).toBe(normalize('Saint Georges'));
  });
  it('Levenshtein', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
  });
});

describe('Antwortprüfung', () => {
  const kopenhagen = ['Kopenhagen', 'Copenhagen', 'København'];
  it('exakt und Alternativnamen', () => {
    expect(checkAnswer('kopenhagen', kopenhagen, 'profi').verdict).toBe('correct');
    expect(checkAnswer('Kobenhavn', kopenhagen, 'profi').verdict).toBe('correct');
    expect(checkAnswer('Elfenbeinkueste', ['Côte d’Ivoire', 'Elfenbeinküste'], 'weltmeister').verdict).toBe('correct');
  });
  it('Umlaut-Ersatz in beide Richtungen', () => {
    expect(checkAnswer('Turkei', ['Türkei'], 'weltmeister').verdict).toBe('correct');
    expect(checkAnswer('Tuerkei', ['Türkei'], 'weltmeister').verdict).toBe('correct');
  });
  it('Tippfehler je Stufe', () => {
    expect(checkAnswer('Kopenhagn', kopenhagen, 'entdecker').verdict).toBe('correct');
    expect(checkAnswer('Kopenhagn', kopenhagen, 'profi').verdict).toBe('almost');
    expect(checkAnswer('Kopnhagn', kopenhagen, 'weltmeister').verdict).toBe('wrong');
    expect(checkAnswer('Rom', ['Rom'], 'entdecker').verdict).toBe('correct');
    expect(checkAnswer('Ron', ['Rom'], 'entdecker').verdict).toBe('almost');
    expect(checkAnswer('Paris', ['Rom'], 'entdecker').verdict).toBe('wrong');
  });
  it('Verwechslungs-Hinweis', () => {
    const r = checkAnswer('istanbul', ['Ankara'], 'entdecker', { Istanbul: 'Istanbul ist die größte Stadt.' });
    expect(r.verdict).toBe('wrong');
    expect(r.hint).toMatch(/größte/);
  });
  it('leere Eingabe ist falsch', () => {
    expect(checkAnswer('   ', ['Rom'], 'entdecker').verdict).toBe('wrong');
  });
});
