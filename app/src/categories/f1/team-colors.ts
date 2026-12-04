/** Approximate team colours by Jolpica constructorId, for chart readability only (no endorsement implied).
 * Unknown or historical teams fall back to the chart palette. */
const TEAM_COLORS: Record<string, string> = {
  red_bull: '#3671c6', ferrari: '#e8002d', mercedes: '#27f4d2', mclaren: '#ff8000', aston_martin: '#229971',
  alpine: '#ff87bc', williams: '#64c4ff', rb: '#6692ff', alphatauri: '#5e8faa', toro_rosso: '#469bff',
  sauber: '#52e252', alfa: '#c92d4b', haas: '#b6babd', racing_point: '#f596c8', force_india: '#f596c8',
  renault: '#fff500', lotus_f1: '#ffb800', brawn: '#b8fd6e', audi: '#f50537', cadillac: '#c9a227',
};
export function teamColor(constructorId: string): string | undefined {
  return Object.hasOwn(TEAM_COLORS, constructorId) ? TEAM_COLORS[constructorId] : undefined;
}
