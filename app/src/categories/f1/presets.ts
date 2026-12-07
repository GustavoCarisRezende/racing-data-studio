import type { AnalysisPreset, Filter, VisualizationSpec } from '@rds/sandbox-contracts';

const text = (en: string, pt: string) => ({ fallback: en, translations: { 'pt-BR': pt } });
const points = { metricId: 'points', aggregation: 'sum' as const };
const raceOnly: Filter = { fieldId: 'session', op: 'in', values: ['results'] };
const base: VisualizationSpec = { kind: 'line', x: 'round', metric: points, series: 'driver', comparison: 'season', runningSum: false, unifyEvents: true, unifyLegends: true };

/** Ready-made questions for the F1 sandbox. They keep the selected seasons and reset other filters. */
export const f1Presets: AnalysisPreset[] = [
  { id: 'f1-championship', icon: 'line', title: text('Championship battle', 'Evolução do campeonato'), description: text('Cumulative points of each driver, race by race.', 'Pontos acumulados de cada piloto, corrida a corrida.'),
    visualization: base, calculationProfileId: 'driver-all-sessions-v1' },
  { id: 'f1-driver-ranking', icon: 'bar', title: text('Driver ranking', 'Ranking de pilotos'), description: text('Total points per driver in the selected seasons.', 'Total de pontos por piloto nas temporadas escolhidas.'),
    visualization: { ...base, kind: 'bar', x: 'driver', series: null, unifyEvents: false } },
  { id: 'f1-team-ranking', icon: 'bar', title: text('Team ranking', 'Ranking de equipes'), description: text('Total points per team.', 'Total de pontos por equipe.'),
    visualization: { ...base, kind: 'bar', x: 'team', series: null, unifyEvents: false } },
  { id: 'f1-points-per-round', icon: 'line', title: text('Points per round', 'Pontos por rodada'), description: text('How many points each driver scored at every event.', 'Quantos pontos cada piloto marcou em cada evento.'),
    visualization: base },
  { id: 'f1-grid-vs-finish', icon: 'scatter', title: text('Grid vs gains', 'Largada × ganhos'), description: text('Where each driver starts and how many places they gain or lose on average until the finish (races).', 'De onde cada piloto larga e quantas posições ganha ou perde, em média, até a chegada (corridas).'),
    visualization: { ...base, kind: 'scatter', x: 'driver', series: null, metric: { metricId: 'position_balance', aggregation: 'mean' }, secondaryMetric: { metricId: 'grid_position', aggregation: 'mean' }, unifyEvents: false }, filters: [raceOnly] },
  { id: 'f1-positions-gained', icon: 'bar', title: text('Positions gained', 'Posições ganhas'), description: text('Average places gained from grid to finish (races).', 'Média de posições ganhas da largada à chegada (corridas).'),
    visualization: { ...base, kind: 'bar', x: 'driver', series: null, metric: { metricId: 'position_balance', aggregation: 'mean' }, unifyEvents: false }, filters: [raceOnly] },
  { id: 'f1-team-share', icon: 'pie', title: text('Share of points', 'Divisão dos pontos'), description: text('Each team’s share of the points scored.', 'A fatia de cada equipe nos pontos marcados.'),
    visualization: { ...base, kind: 'pie', x: 'team', series: null, unifyEvents: false, pie: { version: 1, order: 'desc', showLegend: true, showLabels: true } } },
  { id: 'f1-points-table', icon: 'table', title: text('Points table', 'Tabela de pontos'), description: text('Exact points per driver, sortable and exportable to CSV.', 'Pontos exatos por piloto, ordenáveis e exportáveis em CSV.'),
    visualization: { ...base, kind: 'table', x: 'driver', series: null, unifyEvents: false, table: { version: 1, columns: ['driver', 'season', 'points'], sort: { columnId: 'points', direction: 'desc' } } } },
  // These two replace the old editable database defaults (see default-models.ts); the third was identical to "Share of points".
  { id: 'f1-driver-team-table', icon: 'table', title: text('Points by driver and team', 'Pontos por piloto e equipe'), description: text('Points of each driver, split by the team they drove for.', 'Pontos de cada piloto, separados pela equipe em que correu.'),
    visualization: { ...base, kind: 'table', x: 'driver', series: 'team', unifyEvents: false, table: { version: 1, columns: ['driver', 'team', 'season', 'points'], sort: { columnId: 'points', direction: 'desc' } } } },
  { id: 'f1-cumulative-bars', icon: 'bar', title: text('Cumulative in bars', 'Acumulado em barras'), description: text('Cumulative points after each event, as bars. Best with a few drivers selected.', 'Pontos acumulados após cada evento, em barras. Melhor com poucos pilotos selecionados.'),
    visualization: { ...base, kind: 'bar' }, calculationProfileId: 'driver-all-sessions-v1' },
];

/** One event's results as a table, opened from the Events screen. */
export function eventPreset(year: number, round: number, raceName: string): AnalysisPreset {
  const name = `R${round} · ${raceName}`;
  return { id: `f1-event-${year}-${round}`, icon: 'bar', title: text(name.slice(0, 30), name.slice(0, 30)), description: text('Points per driver at this event.', 'Pontos por piloto neste evento.'),
    visualization: { ...base, kind: 'bar', x: 'driver', series: 'session', unifyEvents: false },
    filters: [{ fieldId: 'season', op: 'in', values: [String(year)] }, { fieldId: 'round', op: 'in', values: [round] }] };
}
