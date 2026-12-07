/**
 * Dev-only synthetic Formula 1 data for demo mode. Everything here is fictional
 * except the Jolpica constructor IDs, which are kept so the app can map team colours.
 * Fully deterministic: every random draw comes from a PRNG seeded by year/round/session.
 */

export type JolpicaDriver = { driverId: string; permanentNumber: string; code: string; url: string; givenName: string; familyName: string; dateOfBirth: string; nationality: string };
export type JolpicaConstructor = { constructorId: string; url: string; name: string; nationality: string };
export type JolpicaResult = {
  number: string; position: string; positionText: string; points: string;
  Driver: JolpicaDriver; Constructor: JolpicaConstructor;
  grid: string; laps: string; status: string; Time?: { millis: string; time: string };
};
export type JolpicaCircuit = { circuitId: string; url: string; circuitName: string; Location: { lat: string; long: string; locality: string; country: string } };
export type JolpicaSession = { date: string; time: string };
export type JolpicaRace = {
  season: string; round: string; url: string; raceName: string; Circuit: JolpicaCircuit; date: string; time: string;
  Sprint?: JolpicaSession; FirstPractice?: JolpicaSession; SecondPractice?: JolpicaSession; ThirdPractice?: JolpicaSession; SprintQualifying?: JolpicaSession; Qualifying?: JolpicaSession;
  Results?: JolpicaResult[]; SprintResults?: JolpicaResult[];
};
/** Mirrors the three Jolpica endpoints stored per snapshot (one page each, limit 100 per page in the real API). */
export type SeasonPages = { races: JolpicaRace[]; results: JolpicaRace[]; sprint: JolpicaRace[] };

type Team = { id: string; name: string; nationality: string };
type DriverSeed = { id: string; given: string; family: string; code: string; number: number; born: string; nationality: string; team: string; strength: number };

export const DEMO_TEAMS: readonly Team[] = [
  { id: 'red_bull', name: 'Equipe Touro', nationality: 'Austrian' },
  { id: 'ferrari', name: 'Equipe Rossa', nationality: 'Italian' },
  { id: 'mclaren', name: 'Papaya Racing', nationality: 'British' },
  { id: 'mercedes', name: 'Flecha Prateada', nationality: 'German' },
  { id: 'aston_martin', name: 'Verde Britânico', nationality: 'British' },
  { id: 'alpine', name: 'Equipe Alpina', nationality: 'French' },
  { id: 'williams', name: 'Grove Racing', nationality: 'British' },
  { id: 'rb', name: 'Faenza Racing', nationality: 'Italian' },
  { id: 'sauber', name: 'Hinwil Motorsport', nationality: 'Swiss' },
  { id: 'haas', name: 'Kannapolis Racing', nationality: 'American' },
];

const DRIVERS: readonly DriverSeed[] = [
  { id: 'ana_lima', given: 'Ana', family: 'Lima', code: 'LIM', number: 7, born: '1998-04-12', nationality: 'Brazilian', team: 'red_bull', strength: 0.93 },
  { id: 'bruno_reis', given: 'Bruno', family: 'Reis', code: 'REI', number: 21, born: '2000-09-03', nationality: 'Portuguese', team: 'red_bull', strength: 0.8 },
  { id: 'carla_duarte', given: 'Carla', family: 'Duarte', code: 'DUA', number: 16, born: '1997-01-28', nationality: 'Spanish', team: 'ferrari', strength: 0.9 },
  { id: 'diego_moreau', given: 'Diego', family: 'Moreau', code: 'MOR', number: 55, born: '1995-06-19', nationality: 'French', team: 'ferrari', strength: 0.86 },
  { id: 'elena_varga', given: 'Elena', family: 'Varga', code: 'VAR', number: 4, born: '1999-11-02', nationality: 'Hungarian', team: 'mclaren', strength: 0.925 },
  { id: 'felipe_andrade', given: 'Felipe', family: 'Andrade', code: 'AND', number: 81, born: '2001-02-14', nationality: 'Brazilian', team: 'mclaren', strength: 0.88 },
  { id: 'gabriel_novak', given: 'Gabriel', family: 'Novak', code: 'NOV', number: 63, born: '1996-08-25', nationality: 'Czech', team: 'mercedes', strength: 0.87 },
  { id: 'helena_kowalski', given: 'Helena', family: 'Kowalski', code: 'KOW', number: 12, born: '2003-03-30', nationality: 'Polish', team: 'mercedes', strength: 0.82 },
  { id: 'igor_petrov', given: 'Igor', family: 'Petrov', code: 'PET', number: 14, born: '1990-07-29', nationality: 'Bulgarian', team: 'aston_martin', strength: 0.76 },
  { id: 'julia_santos', given: 'Julia', family: 'Santos', code: 'SAN', number: 18, born: '1998-10-29', nationality: 'Brazilian', team: 'aston_martin', strength: 0.72 },
  { id: 'kenji_arai', given: 'Kenji', family: 'Arai', code: 'ARA', number: 10, born: '1996-02-17', nationality: 'Japanese', team: 'alpine', strength: 0.7 },
  { id: 'lucia_ferraz', given: 'Lúcia', family: 'Ferraz', code: 'FER', number: 31, born: '2002-05-06', nationality: 'Portuguese', team: 'alpine', strength: 0.68 },
  { id: 'marco_bellini', given: 'Marco', family: 'Bellini', code: 'BEL', number: 23, born: '1996-03-23', nationality: 'Italian', team: 'williams', strength: 0.71 },
  { id: 'nina_holm', given: 'Nina', family: 'Holm', code: 'HOL', number: 2, born: '2004-12-11', nationality: 'Danish', team: 'williams', strength: 0.66 },
  { id: 'otto_lindqvist', given: 'Otto', family: 'Lindqvist', code: 'LIN', number: 22, born: '2000-05-11', nationality: 'Swedish', team: 'rb', strength: 0.73 },
  { id: 'paula_mendes', given: 'Paula', family: 'Mendes', code: 'MEN', number: 30, born: '2002-01-24', nationality: 'Argentine', team: 'rb', strength: 0.69 },
  { id: 'rafael_costa', given: 'Rafael', family: 'Costa', code: 'COS', number: 27, born: '1997-08-19', nationality: 'Chilean', team: 'sauber', strength: 0.65 },
  { id: 'sofia_navarro', given: 'Sofia', family: 'Navarro', code: 'NAV', number: 77, born: '1999-08-28', nationality: 'Mexican', team: 'sauber', strength: 0.63 },
  { id: 'tomas_weber', given: 'Tomas', family: 'Weber', code: 'WEB', number: 20, born: '1992-10-05', nationality: 'Austrian', team: 'haas', strength: 0.7 },
  { id: 'vera_ilic', given: 'Vera', family: 'Ilić', code: 'ILI', number: 31, born: '2004-04-18', nationality: 'Serbian', team: 'haas', strength: 0.67 },
];

/** Mid-season seat swap in 2025 (from this round on). */
const SWAPS: Record<number, { fromRound: number; a: string; b: string }> = {
  2025: { fromRound: 13, a: 'paula_mendes', b: 'rafael_costa' },
};

/** English versions of the fictional names, so documentation screenshots match their language. */
const ENGLISH_TEAMS: Record<string, string> = { red_bull: 'Bull Racing Team', ferrari: 'Rossa Racing', mclaren: 'Papaya Racing', mercedes: 'Silver Arrow', aston_martin: 'British Green', alpine: 'Alpine Blue', williams: 'Grove Racing', rb: 'Faenza Racing', sauber: 'Hinwil Motorsport', haas: 'Kannapolis Racing' };
const ENGLISH_EVENTS: readonly [name: string, circuit: string][] = [
  ['Aurora', 'Aurora Park Circuit'], ['Golden Desert', 'Dunes Speedway'], ['Cherry Blossom', 'Sakura Hills Circuit'], ['China Sea', 'Lotus International Circuit'], ['Miramar', 'Miramar Speedway'], ['Emilia', 'Santerno Circuit'],
  ['Principality', 'Harbour Circuit'], ['Catalonia', 'Montserrat Circuit'], ['Rio Grande', 'Île Verte Circuit'], ['Alpine', 'Mountain Ring'], ['Avalon', 'Silverwood Circuit'], ['Ardennes', 'Black Forest Circuit'],
  ['Danube', 'Danubioring'], ['Low Dunes', 'North Coast Circuit'], ['Royal Park', 'Royal Park Speedway'], ['Caspian', 'Old Town Circuit'], ['Night Bay', 'Marina Night Circuit'], ['Central Texas', 'Hills Circuit'],
  ['Highlands', 'Brothers Circuit'], ['New Interlagos', 'Serra Circuit'], ['Lights', 'Boulevard Circuit'], ['Peninsula', 'South Lusail Circuit'], ['Red Sea', 'Corniche Circuit'], ['Oasis', 'Island Circuit'],
];
let english = false;
export function setDemoEnglish(value: boolean) { if (english !== value) { english = value; cache.clear(); } }

type EventSeed = { name: string; circuit: string; circuitId: string; locality: string; country: string; lat: number; long: number; laps: number; time: string };
const EVENTS: readonly EventSeed[] = [
  { name: 'Grande Prêmio de Aurora', circuit: 'Circuito Aurora Park', circuitId: 'aurora_park', locality: 'Aurora', country: 'Australia', lat: -37.84, long: 144.97, laps: 58, time: '05:00:00Z' },
  { name: 'Grande Prêmio do Deserto Dourado', circuit: 'Autódromo das Dunas', circuitId: 'dunas', locality: 'Al Dunah', country: 'Bahrain', lat: 26.03, long: 50.51, laps: 57, time: '15:00:00Z' },
  { name: 'Grande Prêmio das Cerejeiras', circuit: 'Circuito Sakura Hills', circuitId: 'sakura_hills', locality: 'Hanamachi', country: 'Japan', lat: 34.84, long: 136.54, laps: 53, time: '05:00:00Z' },
  { name: 'Grande Prêmio do Mar da China', circuit: 'Circuito Internacional Lótus', circuitId: 'lotus_intl', locality: 'Xinhai', country: 'China', lat: 31.34, long: 121.22, laps: 56, time: '07:00:00Z' },
  { name: 'Grande Prêmio de Miramar', circuit: 'Autódromo Miramar', circuitId: 'miramar', locality: 'Miramar', country: 'USA', lat: 25.96, long: -80.24, laps: 57, time: '20:00:00Z' },
  { name: 'Grande Prêmio da Emília', circuit: 'Autódromo do Santerno', circuitId: 'santerno', locality: 'Imolina', country: 'Italy', lat: 44.34, long: 11.72, laps: 63, time: '13:00:00Z' },
  { name: 'Grande Prêmio do Principado', circuit: 'Circuito do Porto', circuitId: 'porto_principado', locality: 'Monteluce', country: 'Monaco', lat: 43.73, long: 7.42, laps: 78, time: '13:00:00Z' },
  { name: 'Grande Prêmio da Catalunha', circuit: 'Circuito Montserrat', circuitId: 'montserrat', locality: 'Montmeló', country: 'Spain', lat: 41.57, long: 2.26, laps: 66, time: '13:00:00Z' },
  { name: 'Grande Prêmio do Rio Grande', circuit: 'Circuito Île Verte', circuitId: 'ile_verte', locality: 'Montréal', country: 'Canada', lat: 45.5, long: -73.52, laps: 70, time: '18:00:00Z' },
  { name: 'Grande Prêmio dos Alpes', circuit: 'Anel das Montanhas', circuitId: 'anel_montanhas', locality: 'Bergdorf', country: 'Austria', lat: 47.22, long: 14.76, laps: 71, time: '13:00:00Z' },
  { name: 'Grande Prêmio de Avalon', circuit: 'Circuito Silverwood', circuitId: 'silverwood', locality: 'Avalon', country: 'UK', lat: 52.07, long: -1.02, laps: 52, time: '14:00:00Z' },
  { name: 'Grande Prêmio das Ardenas', circuit: 'Circuito Floresta Negra', circuitId: 'floresta_negra', locality: 'Stavelot', country: 'Belgium', lat: 50.44, long: 5.97, laps: 44, time: '13:00:00Z' },
  { name: 'Grande Prêmio do Danúbio', circuit: 'Danubioring', circuitId: 'danubioring', locality: 'Mogyoród', country: 'Hungary', lat: 47.58, long: 19.25, laps: 70, time: '13:00:00Z' },
  { name: 'Grande Prêmio das Dunas Baixas', circuit: 'Circuito Costa Norte', circuitId: 'costa_norte', locality: 'Zandvoort', country: 'Netherlands', lat: 52.39, long: 4.54, laps: 72, time: '13:00:00Z' },
  { name: 'Grande Prêmio do Parque Real', circuit: 'Autódromo do Parque Real', circuitId: 'parque_real', locality: 'Monza', country: 'Italy', lat: 45.62, long: 9.28, laps: 53, time: '13:00:00Z' },
  { name: 'Grande Prêmio do Cáspio', circuit: 'Circuito da Cidade Velha', circuitId: 'cidade_velha', locality: 'Baku', country: 'Azerbaijan', lat: 40.37, long: 49.85, laps: 51, time: '11:00:00Z' },
  { name: 'Grande Prêmio da Baía Noturna', circuit: 'Circuito Marina Night', circuitId: 'marina_night', locality: 'Marina', country: 'Singapore', lat: 1.29, long: 103.86, laps: 62, time: '12:00:00Z' },
  { name: 'Grande Prêmio do Texas Central', circuit: 'Circuito das Colinas', circuitId: 'colinas', locality: 'Austin', country: 'USA', lat: 30.13, long: -97.64, laps: 56, time: '19:00:00Z' },
  { name: 'Grande Prêmio do Altiplano', circuit: 'Autódromo dos Irmãos', circuitId: 'irmaos', locality: 'Ciudad Alta', country: 'Mexico', lat: 19.4, long: -99.09, laps: 71, time: '20:00:00Z' },
  { name: 'Grande Prêmio de Interlagos Novo', circuit: 'Autódromo da Serra', circuitId: 'autodromo_serra', locality: 'São Paulo', country: 'Brazil', lat: -23.7, long: -46.7, laps: 71, time: '17:00:00Z' },
  { name: 'Grande Prêmio das Luzes', circuit: 'Circuito do Bulevar', circuitId: 'bulevar', locality: 'Las Vegas', country: 'USA', lat: 36.11, long: -115.17, laps: 50, time: '06:00:00Z' },
  { name: 'Grande Prêmio da Península', circuit: 'Circuito Internacional Lusail Sul', circuitId: 'lusail_sul', locality: 'Lusail', country: 'Qatar', lat: 25.49, long: 51.45, laps: 57, time: '16:00:00Z' },
  { name: 'Grande Prêmio do Mar Vermelho', circuit: 'Circuito da Corniche', circuitId: 'corniche', locality: 'Jidá', country: 'Saudi Arabia', lat: 21.63, long: 39.1, laps: 50, time: '17:00:00Z' },
  { name: 'Grande Prêmio do Oásis', circuit: 'Circuito da Ilha', circuitId: 'circuito_ilha', locality: 'Abu Dhabi', country: 'UAE', lat: 24.47, long: 54.6, laps: 58, time: '13:00:00Z' },
];
/** Weeks between consecutive rounds (23 gaps, 38 weeks: early March to late November). */
const GAPS = [1, 2, 2, 1, 2, 2, 1, 2, 2, 1, 2, 1, 4, 1, 2, 2, 1, 2, 1, 2, 1, 2, 1];
const SPRINT_ROUNDS = new Set([2, 6, 11, 14, 19, 21]);
const RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];
const RETIREMENTS = ['Accident', 'Collision', 'Engine', 'Gearbox', 'Hydraulics', 'Power Unit', 'Brakes', 'Suspension', 'Spun off', 'Retired'];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const seedOf = (...parts: (string | number)[]) => {
  let h = 2166136261;
  for (const ch of parts.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
};
const gaussian = (rng: () => number) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function roundCount(year: number) { return year >= 2024 ? 24 : year >= 2016 ? 21 : year >= 2000 ? 18 : year >= 1980 ? 15 : 10; }
const hasSprints = (year: number) => year >= 2021;

function driver(seed: DriverSeed): JolpicaDriver {
  return { driverId: seed.id, permanentNumber: String(seed.number), code: seed.code, url: `https://example.invalid/drivers/${seed.id}`, givenName: seed.given, familyName: seed.family, dateOfBirth: seed.born, nationality: seed.nationality };
}
function constructor(id: string): JolpicaConstructor {
  const team = DEMO_TEAMS.find(t => t.id === id)!;
  return { constructorId: team.id, url: `https://example.invalid/teams/${team.id}`, name: english ? ENGLISH_TEAMS[team.id]! : team.name, nationality: team.nationality };
}
function teamOf(year: number, round: number, seed: DriverSeed) {
  const swap = SWAPS[year];
  if (swap && round >= swap.fromRound) {
    if (seed.id === swap.a) return DRIVERS.find(d => d.id === swap.b)!.team;
    if (seed.id === swap.b) return DRIVERS.find(d => d.id === swap.a)!.team;
  }
  return seed.team;
}
/** Per-year form: small deterministic shifts keep the order plausible but not identical. */
function strengths(year: number) {
  const rng = mulberry32(seedOf('form', year));
  return new Map(DRIVERS.map(d => [d.id, d.strength + (rng() - 0.5) * 0.04]));
}

/** Calendar for a season: deterministic dates (Sundays, March → late November). */
export function demoCalendar(year: number): JolpicaRace[] {
  const count = roundCount(year);
  const march1 = Date.UTC(year, 2, 1);
  const firstSunday = march1 + ((7 - new Date(march1).getUTCDay()) % 7) * 86_400_000;
  const races: JolpicaRace[] = [];
  let date = firstSunday;
  for (let round = 1; round <= count; round++) {
    if (round > 1) date += GAPS[Math.min(round - 2, GAPS.length - 1)] * Math.max(1, Math.round(24 / count)) * 7 * 86_400_000;
    const event = EVENTS[round - 1];
    const race: JolpicaRace = {
      season: String(year), round: String(round), url: `https://example.invalid/${year}/${event.circuitId}`,
      raceName: english ? `${ENGLISH_EVENTS[round - 1]![0]} Grand Prix` : event.name,
      Circuit: { circuitId: event.circuitId, url: `https://example.invalid/circuits/${event.circuitId}`, circuitName: english ? ENGLISH_EVENTS[round - 1]![1] : event.circuit, Location: { lat: String(event.lat), long: String(event.long), locality: event.locality, country: event.country } },
      date: isoDate(date), time: event.time,
    };
    if (hasSprints(year) && SPRINT_ROUNDS.has(round)) {
      const hour = Number(event.time.slice(0, 2));
      race.Sprint = { date: isoDate(date - 86_400_000), time: `${pad((hour + 23) % 24)}:30:00Z` };
    }
    const session = (daysBefore: number, time: string): JolpicaSession => ({ date: isoDate(date - daysBefore * 86_400_000), time });
    race.FirstPractice = session(2, '11:30:00Z');
    if (race.Sprint) race.SprintQualifying = session(2, '15:30:00Z');
    else { race.SecondPractice = session(2, '15:00:00Z'); race.ThirdPractice = session(1, '10:30:00Z'); }
    race.Qualifying = session(1, '14:00:00Z');
    races.push(race);
  }
  return races;
}

function sessionResults(year: number, round: number, session: 'results' | 'sprint', fullLaps: number): JolpicaResult[] {
  const rng = mulberry32(seedOf(year, round, session));
  const form = strengths(year);
  const sprint = session === 'sprint';
  const laps = sprint ? Math.round(fullLaps / 3) : fullLaps;
  const entries = DRIVERS.map(seed => {
    const base = form.get(seed.id)!;
    const quali = base + gaussian(rng) * 0.035;
    const pace = base + gaussian(rng) * (sprint ? 0.03 : 0.045);
    const retired = rng() < (sprint ? 0.025 : 0.055);
    return { seed, team: teamOf(year, round, seed), quali, pace, retired, retiredAt: Math.floor(rng() * laps * 0.92), cause: RETIREMENTS[Math.floor(rng() * RETIREMENTS.length)] };
  });
  const gridOrder = [...entries].sort((a, b) => b.quali - a.quali);
  const grid = new Map(gridOrder.map((e, i) => [e.seed.id, i + 1]));
  const score = (e: typeof entries[number]) => e.pace + (21 - grid.get(e.seed.id)!) * 0.0015;
  const finishers = entries.filter(e => !e.retired).sort((a, b) => score(b) - score(a));
  const retired = entries.filter(e => e.retired).sort((a, b) => b.retiredAt - a.retiredAt);
  const table = sprint ? SPRINT_POINTS : RACE_POINTS;
  const winnerMillis = laps * (88_000 + Math.floor(rng() * 12_000));
  let gap = 0;
  return [...finishers, ...retired].map((e, index) => {
    const position = index + 1;
    const classified = !e.retired;
    const lapped = classified ? (position >= 18 ? 2 : position >= 14 ? 1 : 0) * (sprint ? 0 : 1) : 0;
    const completed = classified ? laps - lapped : e.retiredAt;
    const result: JolpicaResult = {
      number: String(e.seed.number), position: String(position), positionText: classified ? String(position) : 'R',
      points: String(classified ? table[index] ?? 0 : 0),
      Driver: driver(e.seed), Constructor: constructor(e.team),
      grid: String(grid.get(e.seed.id)), laps: String(completed),
      status: classified ? (lapped ? `+${lapped} Lap${lapped > 1 ? 's' : ''}` : 'Finished') : e.cause,
    };
    if (classified && !lapped) {
      if (index > 0) gap += 700 + Math.floor(rng() * (sprint ? 2500 : 6000));
      const millis = winnerMillis + gap;
      const total = new Date(millis).toISOString().slice(11, 23).replace(/^0(\d):/, '$1:');
      result.Time = { millis: String(millis), time: index === 0 ? total : `+${(gap / 1000).toFixed(3)}` };
    }
    return result;
  });
}

const cache = new Map<string, SeasonPages>();
const sessionMillis = (date: string, time: string) => Date.parse(`${date}T${time}`);
/**
 * Generates the three endpoint payloads as a snapshot taken at `cutoffMs` would have
 * seen them: the full calendar, plus results only for sessions that had already run.
 */
export function demoSeason(year: number, cutoffMs: number): SeasonPages {
  const calendar = demoCalendar(year);
  const raceDone = calendar.filter(r => sessionMillis(r.date, r.time) + 3 * 3_600_000 <= cutoffMs).length;
  const sprintDone = calendar.filter(r => r.Sprint && sessionMillis(r.Sprint.date, r.Sprint.time) + 2 * 3_600_000 <= cutoffMs).length;
  const key = `${year}:${raceDone}:${sprintDone}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const laps = (round: number) => EVENTS[round - 1].laps;
  const results = calendar.slice(0, raceDone).map(race => ({ ...race, Results: sessionResults(year, Number(race.round), 'results', laps(Number(race.round))) }));
  const sprint = calendar.filter(r => r.Sprint).slice(0, sprintDone).map(race => ({ ...race, SprintResults: sessionResults(year, Number(race.round), 'sprint', laps(Number(race.round))) }));
  const pages = { races: calendar, results, sprint };
  cache.set(key, pages);
  return pages;
}
/** Stable identity of the generated content, used to mimic "identical re-import keeps source time". */
export function demoSeasonKey(year: number, cutoffMs: number) {
  const pages = demoSeason(year, cutoffMs);
  return `${year}:${pages.results.length}:${pages.sprint.length}`;
}
/** Number of result rows per endpoint, like Jolpica's `MRData.total`. */
export function demoCounts(pages: SeasonPages) {
  return {
    results: pages.results.reduce((n, r) => n + (r.Results?.length ?? 0), 0),
    sprint: pages.sprint.reduce((n, r) => n + (r.SprintResults?.length ?? 0), 0),
  };
}

/** Mirrors the optional `standings` of `f1_season_details`: one table per championship, null before the first race. */
export function demoStandings(pages: SeasonPages) {
  const round = pages.results.at(-1)?.round;
  if (!round) return { drivers: null, constructors: null };
  const drivers = new Map<string, { points: number; wins: number; Driver: JolpicaDriver; Constructors: JolpicaConstructor[] }>();
  const teams = new Map<string, { points: number; wins: number; Constructor: JolpicaConstructor }>();
  for (const race of [...pages.results, ...pages.sprint].sort((a, b) => Number(a.round) - Number(b.round))) for (const result of race.Results ?? race.SprintResults ?? []) {
    const driver = drivers.get(result.Driver.driverId) ?? { points: 0, wins: 0, Driver: result.Driver, Constructors: [] };
    const team = teams.get(result.Constructor.constructorId) ?? { points: 0, wins: 0, Constructor: result.Constructor };
    const win = race.Results && result.positionText === '1' ? 1 : 0;
    for (const entry of [driver, team]) { entry.points += Number(result.points); entry.wins += win; }
    if (driver.Constructors.at(-1)?.constructorId !== result.Constructor.constructorId) driver.Constructors.push(result.Constructor);
    drivers.set(result.Driver.driverId, driver); teams.set(result.Constructor.constructorId, team);
  }
  const table = <T extends { points: number; wins: number }>(rows: Iterable<T>) => ({ round, entries: [...rows].sort((a, b) => b.points - a.points || b.wins - a.wins)
    .map((row, index) => ({ ...row, position: String(index + 1), positionText: String(index + 1), points: String(row.points), wins: String(row.wins) })) });
  return { drivers: table(drivers.values()), constructors: table(teams.values()) };
}
