// Einmaliger Seed: erzeugt data/packs/laender-hauptstaedte.json aus Natural Earth 5.1.2
// (deutsche Sicht, 10m) + Kuratierung unten. Danach ist die JSON-Datei die Quelle der Wahrheit
// und wird von Hand gepflegt. Aufruf: node scripts/seed-countries.mjs <ne-geojson-ordner>
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] ?? '../dl';
const countries = JSON.parse(fs.readFileSync(path.join(dir, 'ne_10m_admin_0_countries_deu.geojson'), 'utf8')).features.map(f => f.properties);
const places = JSON.parse(fs.readFileSync(path.join(dir, 'ne_10m_populated_places.geojson'), 'utf8')).features.map(f => f.properties);

const UN = `AFG ALB DZA AND AGO ATG ARG ARM AUS AUT AZE BHS BHR BGD BRB BLR BEL BLZ BEN BTN BOL BIH BWA BRA BRN BGR BFA BDI CPV KHM CMR CAN CAF TCD CHL CHN COL COM COG CRI CIV HRV CUB CYP CZE PRK COD DNK DJI DMA DOM ECU EGY SLV GNQ ERI EST SWZ ETH FJI FIN FRA GAB GMB GEO DEU GHA GRC GRD GTM GIN GNB GUY HTI HND HUN ISL IND IDN IRN IRQ IRL ISR ITA JAM JPN JOR KAZ KEN KIR KWT KGZ LAO LVA LBN LSO LBR LBY LIE LTU LUX MDG MWI MYS MDV MLI MLT MHL MRT MUS MEX FSM MCO MNG MNE MAR MOZ MMR NAM NRU NPL NLD NZL NIC NER NGA MKD NOR OMN PAK PLW PAN PNG PRY PER PHL POL PRT QAT KOR MDA ROU RUS RWA KNA LCA VCT WSM SMR STP SAU SEN SRB SYC SLE SGP SVK SVN SLB SOM ZAF SSD ESP LKA SDN SUR SWE CHE SYR TJK THA TLS TGO TON TTO TUN TUR TKM TUV UGA UKR ARE GBR TZA USA URY UZB VUT VEN VNM YEM ZMB ZWE`.split(/\s+/);
if (UN.length !== 193) throw new Error('UN-Liste hat ' + UN.length);
// Sonderfälle: status + Kennung im Natural-Earth-Datensatz
const SPECIAL = { VAT: 'observer', PSE: 'observer', KOS: 'disputed', TWN: 'disputed', ESH: 'territory' };
const NE_ID = { SSD: 'SDS', PSE: 'PSX', ESH: 'SAH', KOS: 'KOS' }; // ISO -> NE ADM0_A3

// ---------- Kuratierung ----------
// Ländernamen: Anzeige nach AA-Staatennamenverzeichnis (Stand 07/2026), gängige Varianten als alt.
const NAME = {
  CHN: ['China', ['Volksrepublik China']], TWN: ['Taiwan', ['Republik China']], CYP: ['Zypern', ['Republik Zypern']],
  USA: ['Vereinigte Staaten', ['USA', 'Vereinigte Staaten von Amerika', 'Amerika']],
  GBR: ['Vereinigtes Königreich', ['Großbritannien', 'UK', 'Grossbritannien']],
  MDA: ['Republik Moldau', ['Moldau', 'Moldawien', 'Moldova']], CIV: ['Côte d’Ivoire', ['Elfenbeinküste', 'Cote d Ivoire']],
  TLS: ['Timor-Leste', ['Osttimor']], CZE: ['Tschechien', ['Tschechische Republik']], TUR: ['Türkei', ['Türkiye', 'Turkiye']],
  SWZ: ['Eswatini', ['Swasiland']], MKD: ['Nordmazedonien', ['Mazedonien']], MMR: ['Myanmar', ['Birma', 'Burma']],
  CPV: ['Cabo Verde', ['Kap Verde']], COD: ['Demokratische Republik Kongo', ['DR Kongo', 'Kongo-Kinshasa']],
  COG: ['Republik Kongo', ['Kongo', 'Kongo-Brazzaville']], PSE: ['Palästinensische Gebiete', ['Palästina']],
  KOR: ['Südkorea', ['Republik Korea']], PRK: ['Nordkorea', ['Demokratische Volksrepublik Korea']],
  FSM: ['Mikronesien', ['Föderierte Staaten von Mikronesien']], NLD: ['Niederlande', ['Holland']],
  BLR: ['Belarus', ['Weißrussland']], ARE: ['Vereinigte Arabische Emirate', ['VAE', 'Emirate']],
  VAT: ['Vatikanstadt', ['Vatikan', 'Heiliger Stuhl']], NRU: ['Naoero', ['Nauru']], BIH: ['Bosnien und Herzegowina', ['Bosnien-Herzegowina', 'Bosnien']],
  KNA: ['St. Kitts und Nevis', ['Saint Kitts und Nevis']], VCT: ['St. Vincent und die Grenadinen', ['Saint Vincent und die Grenadinen']],
  LCA: ['St. Lucia', ['Saint Lucia']], STP: ['São Tomé und Príncipe', ['Sao Tome und Principe']], ESH: ['Westsahara', []],
  RUS: ['Russland', ['Russische Föderation']], SAU: ['Saudi-Arabien', ['Saudi Arabien']], SSD: ['Südsudan', []],
};

// Hauptstädte: [deName, alt[], enName, lat, lon] – nur wo NE fehlt/veraltet ist oder Sonderfall.
// accepted: gilt als richtige Antwort. hints: häufige Verwechslungen mit erklärender Rückmeldung.
const CAP = {
  KAZ: { caps: [['Astana', ['Nur-Sultan', 'Akmola'], 'Astana', 51.1694, 71.4491]], hints: { Almaty: 'Almaty war bis 1997 Hauptstadt und ist die größte Stadt – Hauptstadt ist Astana.' } },
  BDI: { caps: [['Gitega', [], 'Gitega', -3.4271, 29.9246]], hints: { Bujumbura: 'Bujumbura war bis 2019 Hauptstadt und ist Wirtschaftszentrum – politische Hauptstadt ist Gitega.' } },
  PLW: { caps: [['Ngerulmud', [], 'Ngerulmud', 7.5006, 134.6242]], hints: { Melekeok: 'Ngerulmud liegt im Bundesstaat Melekeok – gefragt ist Ngerulmud.', Koror: 'Koror war bis 2006 Hauptstadt.' } },
  NRU: { caps: [['Yaren', [], 'Yaren', -0.5477, 166.9209]], note: 'Naoero (bis 2026: Nauru) hat keine offizielle Hauptstadt; Regierungssitz ist Yaren.' },
  GNQ: { caps: [['Ciudad de la Paz', ['Oyala'], 'Ciudad de la Paz', 1.5917, 10.8236]], hints: { Malabo: 'Malabo war bis Januar 2026 Hauptstadt – seitdem ist es Ciudad de la Paz.' } },
  TZA: { caps: [['Dodoma', [], 'Dodoma', -6.1630, 35.7516]], hints: { Daressalam: 'Daressalam ist größte Stadt und Wirtschaftszentrum – Hauptstadt ist Dodoma.' } },
  LKA: { caps: [['Sri Jayewardenepura Kotte', ['Sri Jayawardenepura Kotte', 'Kotte'], 'Sri Jayawardenepura Kotte', 6.9000, 79.9500]], hints: { Colombo: 'Colombo ist Wirtschaftszentrum und Regierungssitz vieler Ämter – offizielle Hauptstadt ist Sri Jayewardenepura Kotte.' } },
  CIV: { caps: [['Yamoussoukro', [], 'Yamoussoukro', 6.8183, -5.2755]], hints: { Abidjan: 'Abidjan ist Regierungssitz und größte Stadt – offizielle Hauptstadt ist Yamoussoukro.' } },
  BEN: { caps: [['Porto-Novo', [], 'Porto-Novo', 6.4833, 2.6167]], hints: { Cotonou: 'Cotonou ist Regierungssitz – offizielle Hauptstadt ist Porto-Novo.' } },
  MYS: { caps: [['Kuala Lumpur', [], 'Kuala Lumpur', 3.1390, 101.6869]], hints: { Putrajaya: 'Putrajaya ist Verwaltungssitz – Hauptstadt ist Kuala Lumpur.' } },
  BOL: { caps: [['Sucre', [], 'Sucre', -19.0333, -65.2627, 'konstitutionelle Hauptstadt'], ['La Paz', [], 'La Paz', -16.4897, -68.1193, 'Regierungssitz']] },
  ZAF: { caps: [['Pretoria', ['Tshwane'], 'Pretoria', -25.7479, 28.2293, 'Regierung'], ['Kapstadt', ['Cape Town'], 'Cape Town', -33.9249, 18.4241, 'Parlament'], ['Bloemfontein', [], 'Bloemfontein', -29.0852, 26.1596, 'Oberstes Berufungsgericht']], hints: { Johannesburg: 'Johannesburg ist die größte Stadt, aber keine der drei Hauptstädte (Pretoria, Kapstadt, Bloemfontein).' } },
  SWZ: { caps: [['Mbabane', [], 'Mbabane', -26.3054, 31.1367, 'Verwaltung'], ['Lobamba', [], 'Lobamba', -26.4667, 31.2000, 'königlich und Parlament']] },
  NLD: { caps: [['Amsterdam', [], 'Amsterdam', 52.3676, 4.9041]], hints: { 'Den Haag': 'Den Haag ist Regierungssitz – Hauptstadt laut Verfassung ist Amsterdam.' } },
  CHE: { caps: [['Bern', [], 'Bern', 46.9480, 7.4474]], note: 'Die Schweiz hat offiziell keine Hauptstadt; Bern ist die „Bundesstadt“.', hints: { 'Zürich': 'Zürich ist die größte Stadt – Bundesstadt ist Bern.', Genf: 'Genf ist Sitz vieler internationaler Organisationen – Bundesstadt ist Bern.' } },
  ISR: { caps: [['Jerusalem', [], 'Jerusalem', 31.7683, 35.2137]], note: 'Israel hat Jerusalem zur Hauptstadt erklärt. International ist der Status umstritten; die meisten Botschaften, auch die deutsche, sind in Tel Aviv.', hints: { 'Tel Aviv': 'In Tel Aviv sind die meisten Botschaften – Israel selbst bezeichnet Jerusalem als Hauptstadt.' } },
  PSE: { caps: [['Ramallah', [], 'Ramallah', 31.9038, 35.2034, 'Verwaltungssitz'], ['Ost-Jerusalem', ['Jerusalem'], 'East Jerusalem', 31.7834, 35.2339, 'beansprucht']], note: 'Die Palästinensischen Gebiete beanspruchen Ost-Jerusalem als Hauptstadt; Verwaltungssitz ist Ramallah. Beobachterstaat der Vereinten Nationen.' },
  ESH: { caps: [], note: 'Westsahara ist ein Gebiet mit ungeklärtem Status: Marokko verwaltet den größten Teil, die Demokratische Arabische Republik Sahara (POLISARIO) beansprucht es. Keine Hauptstadt-Frage.' },
  KOS: { caps: [['Pristina', ['Prishtina', 'Priština'], 'Pristina', 42.6629, 21.1655]], note: 'Kosovo erklärte 2008 die Unabhängigkeit; Deutschland erkennt es an, Serbien und einige andere Staaten nicht. Kein UN-Mitglied.' },
  TWN: { caps: [['Taipeh', ['Taipei'], 'Taipei', 25.0330, 121.5654]], note: 'Taiwan (Republik China) ist ein eigenständig regierter Staat, wird aber von der Volksrepublik China beansprucht und nur von wenigen Staaten offiziell anerkannt – auch nicht von Deutschland. Kein UN-Mitglied.' },
  VAT: { note: 'Die Vatikanstadt ist der kleinste Staat der Welt; der Heilige Stuhl ist Beobachter bei den Vereinten Nationen.' },
  UKR: { caps: [['Kyjiw', ['Kiew', 'Kyiv', 'Kiev'], 'Kyiv', 50.4501, 30.5234]] },
  MDA: { caps: [['Chisinau', ['Chișinău', 'Kischinau', 'Kischinjow'], 'Chișinău', 47.0105, 28.8638]] },
  TKM: { caps: [['Aschgabat', ['Aşgabat', 'Asgabat', 'Ashgabat'], 'Ashgabat', 37.9601, 58.3261]] },
  MNG: { caps: [['Ulan Bator', ['Ulaanbaatar', 'Ulan-Bator'], 'Ulaanbaatar', 47.8864, 106.9057]] },
  ARM: { caps: [['Eriwan', ['Jerewan', 'Yerevan'], 'Yerevan', 40.1792, 44.4991]] },
  GEO: { caps: [['Tiflis', ['Tbilissi', 'Tbilisi'], 'Tbilisi', 41.7151, 44.8271]] },
  TON: { caps: [['Nukuʻalofa', ['Nukualofa'], 'Nukuʻalofa', -21.1394, -175.2018]] },
  KIR: { caps: [['Süd-Tarawa', ['South Tarawa', 'Tarawa'], 'South Tarawa', 1.3290, 172.9790]] },
  USA: { caps: [['Washington, D.C.', ['Washington', 'Washington DC'], 'Washington, D.C.', 38.9072, -77.0369]], hints: { 'New York': 'New York ist die größte Stadt – Hauptstadt ist Washington, D.C.' } },
  IND: { caps: [['Neu-Delhi', ['New Delhi'], 'New Delhi', 28.6139, 77.2090]], hints: { Delhi: 'Fast: Neu-Delhi ist ein Teil von Delhi.', Mumbai: 'Mumbai ist Wirtschaftszentrum – Hauptstadt ist Neu-Delhi.' } },
  MEX: { caps: [['Mexiko-Stadt', ['Mexico City', 'Mexiko City', 'Ciudad de México'], 'Mexico City', 19.4326, -99.1332]] },
  GTM: { caps: [['Guatemala-Stadt', ['Guatemala', 'Guatemala City'], 'Guatemala City', 14.6349, -90.5069]] },
  PAN: { caps: [['Panama-Stadt', ['Panama', 'Panama City'], 'Panama City', 8.9824, -79.5199]] },
  KWT: { caps: [['Kuwait', ['Kuwait-Stadt', 'Kuwait City'], 'Kuwait City', 29.3759, 47.9774]] },
  JPN: { caps: [['Tokio', ['Tokyo'], 'Tokyo', 35.6762, 139.6503]], hints: { Kyoto: 'Kyōto war über 1000 Jahre Kaiserstadt – Hauptstadt ist heute Tokio.' } },
  PHL: { caps: [['Manila', [], 'Manila', 14.5995, 120.9842]] },
  CHL: { caps: [['Santiago de Chile', ['Santiago'], 'Santiago', -33.4489, -70.6693]], hints: { 'Valparaíso': 'In Valparaíso tagt das Parlament – Hauptstadt ist Santiago de Chile.' } },
  MAR: { caps: [['Rabat', [], 'Rabat', 34.0209, -6.8416]], hints: { Casablanca: 'Casablanca ist die größte Stadt – Hauptstadt ist Rabat.' } },
  NGA: { hints: { Lagos: 'Lagos war bis 1991 Hauptstadt und ist die größte Stadt – Hauptstadt ist Abuja.' } },
  MMR: { hints: { Rangun: 'Rangun (Yangon) war bis 2005 Hauptstadt – seitdem Naypyidaw.', Yangon: 'Yangon (Rangun) war bis 2005 Hauptstadt – seitdem Naypyidaw.' } },
  TUR: { hints: { Istanbul: 'Istanbul ist die größte Stadt – Hauptstadt ist Ankara.' } },
  AUS: { hints: { Sydney: 'Sydney ist die größte Stadt – Hauptstadt ist Canberra.', Melbourne: 'Melbourne war bis 1927 Regierungssitz – Hauptstadt ist Canberra.' } },
  BRA: { hints: { 'Rio de Janeiro': 'Rio war bis 1960 Hauptstadt – seitdem Brasília.', 'São Paulo': 'São Paulo ist die größte Stadt – Hauptstadt ist Brasília.' } },
  CAN: { hints: { Toronto: 'Toronto ist die größte Stadt – Hauptstadt ist Ottawa.', Montreal: 'Hauptstadt ist Ottawa.' } },
  PAK: { hints: { Karachi: 'Karachi war bis 1959 Hauptstadt – heute ist es Islamabad.', Karatschi: 'Karatschi war bis 1959 Hauptstadt – heute ist es Islamabad.' } },
  NZL: { hints: { Auckland: 'Auckland ist die größte Stadt – Hauptstadt ist Wellington.' } },
  VNM: { hints: { 'Ho-Chi-Minh-Stadt': 'Ho-Chi-Minh-Stadt (Saigon) ist die größte Stadt – Hauptstadt ist Hanoi.', Saigon: 'Saigon ist die größte Stadt – Hauptstadt ist Hanoi.' } },
  EGY: { note: 'Die Regierung arbeitet inzwischen überwiegend in der „Neuen Hauptstadt“ östlich von Kairo; offizielle Hauptstadt ist weiterhin Kairo (Stand Oktober 2026).' },
  IDN: { note: 'Die neue Hauptstadt Nusantara auf Borneo ist im Bau; bis zum Präsidialerlass bleibt Jakarta Hauptstadt (Stand Oktober 2026).', hints: { Nusantara: 'Nusantara soll Hauptstadt werden, der Erlass fehlt noch – Hauptstadt ist (Stand Oktober 2026) Jakarta.' } },
  MNE: { hints: { Cetinje: 'Cetinje ist die alte Königsstadt – Hauptstadt ist Podgorica.' } },
  SYR: {}, YEM: { caps: [['Sanaa', ['Sana’a', 'Sana'], 'Sanaa', 15.3694, 44.1910]] },
  CPV: {}, SAU: { caps: [['Riad', ['Riyadh', 'Er-Riad'], 'Riyadh', 24.7136, 46.6753]] },
  OMN: { caps: [['Maskat', ['Muscat'], 'Muscat', 23.5880, 58.3829]] },
  CHN: { caps: [['Peking', ['Beijing'], 'Beijing', 39.9042, 116.4074]], hints: { Shanghai: 'Shanghai ist die größte Stadt – Hauptstadt ist Peking.' } },
  PRK: { caps: [['Pjöngjang', ['Pyongyang'], 'Pyongyang', 39.0392, 125.7625]] },
  KHM: { caps: [['Phnom Penh', [], 'Phnom Penh', 11.5564, 104.9282]] },
  CMR: { caps: [['Yaoundé', ['Jaunde', 'Yaounde'], 'Yaoundé', 3.8480, 11.5021]], hints: { Douala: 'Douala ist die größte Stadt – Hauptstadt ist Yaoundé.' } },
  TCD: { caps: [['N’Djamena', ['Ndjamena', 'N Djamena'], 'N’Djamena', 12.1348, 15.0557]] },
  SSD: { caps: [['Juba', ['Dschuba'], 'Juba', 4.8594, 31.5713]] },
  DNK: { caps: [['Kopenhagen', ['København', 'Copenhagen'], 'Copenhagen', 55.6761, 12.5683]] },
  ATG: { caps: [['Saint John’s', ['St. John’s', 'St. Johns', 'Saint Johns'], 'Saint John’s', 17.1274, -61.8468]] },
  GRD: { caps: [['St. George’s', ['Saint George’s', 'St. Georges'], 'St. George’s', 12.0561, -61.7488]] },
  TTO: { caps: [['Port of Spain', ['Port-of-Spain'], 'Port of Spain', 10.6596, -61.5019]] },
};

// Regionen (Kennungen): welt, europa, nordamerika, mittelamerika, suedamerika, afrika, nahost, asien, ozeanien, arktis
const NAHOST = new Set(['TUR', 'SYR', 'LBN', 'ISR', 'PSE', 'JOR', 'IRQ', 'IRN', 'SAU', 'KWT', 'BHR', 'QAT', 'ARE', 'OMN', 'YEM', 'EGY']);
const ARKTIS = new Set(['CAN', 'USA', 'RUS', 'NOR', 'DNK', 'ISL', 'SWE', 'FIN']);
const CAUCASUS = new Set(['GEO', 'ARM', 'AZE']);
function regionsOf(iso, p) {
  const r = new Set();
  const sub = p.SUBREGION, reg = p.REGION_UN;
  if (reg === 'Europe' || iso === 'CYP' || CAUCASUS.has(iso) || iso === 'TUR' || iso === 'KOS') r.add('europa');
  if (reg === 'Asia' || iso === 'RUS' || iso === 'TWN') r.add('asien');
  if (reg === 'Africa' || iso === 'ESH') r.add('afrika');
  if (reg === 'Oceania') r.add('ozeanien');
  if (sub === 'South America') r.add('suedamerika');
  if (sub === 'Northern America' || iso === 'MEX') r.add('nordamerika');
  if ((sub === 'Central America' && iso !== 'MEX') || sub === 'Caribbean') r.add('mittelamerika');
  if (NAHOST.has(iso)) r.add('nahost');
  if (ARKTIS.has(iso)) r.add('arktis');
  return [...r];
}

// Schwierigkeit 1–5: bekannte/große Länder leicht, Kleinstaaten schwer.
const EASY = new Set('DEU FRA ITA ESP GBR USA CAN BRA CHN JPN RUS AUS IND EGY MEX ARG AUT CHE POL NLD BEL DNK SWE NOR GRC TUR PRT IRL FIN CZE ZAF'.split(' '));
const MEDIUM = new Set('HUN HRV ISL LUX UKR KOR THA IDN SAU IRN ISR MAR KEN NGA CHL PER COL CUB NZL VNM PHL PAK ROU BGR SRB SVK SVN BLR EST LVA LTU ARE'.split(' '));
const DIFF = { VAT: 3, MCO: 4, SGP: 3, LBN: 3, MLT: 4, LIE: 4, SMR: 4, AND: 4, CYP: 3, ISL: 2, JAM: 3, MDV: 4, LUX: 2 };
function difficultyOf(iso, p) {
  if (EASY.has(iso)) return 1;
  if (MEDIUM.has(iso)) return 2;
  const lr = p.LABELRANK ?? 5, pop = p.POP_RANK ?? 10;
  let d = lr <= 3 ? 3 : lr <= 4 ? 3 : 4;
  if (pop <= 10) d = Math.max(d, 4);
  if ((p.POP_EST ?? 0) < 1e6) d = 5;
  if (DIFF[iso]) d = DIFF[iso];
  return Math.min(5, Math.max(1, d));
}

const byNe = new Map(countries.map(p => [p.ADM0_A3, p]));
const capsBy = new Map();
for (const p of places) {
  if (!/^Admin-0 capital/.test(p.FEATURECLA) || p.FEATURECLA === 'Admin-0 region capital') continue;
  if (p.ADM0CAP !== 1 && p.FEATURECLA !== 'Admin-0 capital') continue;
  const k = p.ADM0_A3 === 'SSD' ? 'SSD' : p.ADM0_A3;
  if (!capsBy.has(k)) capsBy.set(k, []);
  capsBy.get(k).push(p);
}

const out = [];
for (const iso of [...UN, ...Object.keys(SPECIAL)]) {
  const ne = byNe.get(NE_ID[iso] ?? iso);
  if (!ne) { console.warn('fehlt in NE:', iso); continue; }
  const [nameDe, altDe] = NAME[iso] ?? [ne.NAME_DE, []];
  const cur = CAP[iso] ?? {};
  let caps;
  if (cur.caps) caps = cur.caps.map(([de, alt, en, lat, lon, role]) => ({ name: { de, en }, alt, lat, lon, ...(role ? { role } : {}) }));
  else {
    const c = (capsBy.get(iso) ?? []).filter(p => p.FEATURECLA === 'Admin-0 capital' && p.ADM0CAP === 1);
    if (c.length !== 1) console.warn('Hauptstadt prüfen:', iso, c.map(x => x.NAME));
    caps = c.slice(0, 1).map(p => ({ name: { de: p.NAME_DE || p.NAME, en: p.NAME_EN || p.NAME }, alt: [...new Set([p.NAME, p.NAMEASCII, p.NAME_EN].filter(x => x && x !== (p.NAME_DE || p.NAME)))], lat: +p.LATITUDE.toFixed(4), lon: +p.LONGITUDE.toFixed(4) }));
  }
  const status = SPECIAL[iso] ?? 'un';
  const pop = ne.POP_EST;
  out.push({
    id: iso,
    type: 'country',
    geoId: ne.ADM0_A3,
    name: { de: nameDe, en: ne.NAME_EN },
    alt: [...new Set([...altDe, ne.NAME_EN, ne.NAME].filter(x => x && x !== nameDe))],
    capitals: caps,
    ...(cur.hints ? { hints: cur.hints } : {}),
    status,
    regions: regionsOf(iso, ne),
    difficulty: difficultyOf(iso, ne),
    label: [ne.LABEL_X, ne.LABEL_Y].map(v => +v.toFixed(3)),
    facts: { population: pop, populationYear: ne.POP_YEAR },
    ...(cur.note ? { note: cur.note } : {}),
  });
}
out.sort((a, b) => a.name.de.localeCompare(b.name.de, 'de'));
const pack = {
  schema: 1,
  id: 'laender-hauptstaedte',
  version: '2026.10.29',
  title: { de: 'Länder & Hauptstädte', en: 'Countries & Capitals' },
  sources: ['Natural Earth 5.1.2 (gemeinfrei), deutsche Sicht', 'Auswärtiges Amt: Verzeichnis der Staatennamen (Stand 28.07.2026)', 'Kuratierung ORBIS, geprüft 2026-10-29'],
  items: out,
};
fs.mkdirSync('data/packs', { recursive: true });
fs.writeFileSync('data/packs/laender-hauptstaedte.json', JSON.stringify(pack, null, 1));
console.log('Einträge:', out.length, 'davon UN', out.filter(o => o.status === 'un').length);
