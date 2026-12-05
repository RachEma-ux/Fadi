export const roles = ['ground', 'vegetation', 'roads', 'buildings', 'studyBoundary'];
const bindings = Object.fromEntries(roles.map((role, i) => [role, 'c' + (i + 1)]));
export const palette = {
  schemaVersion: 1, mood: 'Night', bindings,
  colors: ['#102030', '#345678', '#56789A', '#789ABC', '#9ABCDE'].map((hex, i) =>
    ({ id: 'c' + (i + 1), hex, locked: i === 0 || i === 4 })),
};
export function inputs() {
  let tick = 0, draw = 0;
  return {
    metadata: action => ({ id: 'event-' + tick, at: new Date(Date.UTC(2020, 0, 1, 0, 0, tick++)).toISOString(), action }),
    random: () => [0.125, 0.625, 0.25, 0.875][draw++ % 4],
    parameters: { hue: 220, saturation: 45, lightness: 35 },
  };
}
const polygon = x => ({ type: 'Polygon', coordinates: [[[x,0],[x+1,0],[x+1,1],[x,1],[x,0]]] });
const feature = (id, geometry) => ({ type: 'Feature', properties: { id }, geometry });
export const scene = {
  zones: { type: 'FeatureCollection', features: [feature('A', polygon(0)), feature('B', polygon(3))] },
  entity: feature('C', { type: 'Point', coordinates: [0.5,0.5] }), territory: feature('D', polygon(6)),
  paints: { zoneA: '#C77B35', zoneB: '#C77B35', legendA: '#C77B35', legendB: '#C77B35',
    territory: '#29434A', selection: '#2F72E1', trace: '#0B683A', provider: 'opaque-tile',
    raster: ['#123456','#654321'], indicator: { value: 118, unit: 'fixture' },
    normalizedTheme: null, analytic55: { classes: [2,4], legend: ['≤2','>2'] } },
  camera: [4,2,10], selection: ['C'], terrain: 'terrain-1', computeKey: 'compute-1',
  computeCalls: 0, studioRevision: 's1', style2D: 's1', style3D: 's1',
  mapRevision: 'm1', exportLayers: ['neutral','A'],
};
// Deux cartes A et une carte partagée, avec des sentinelles différentes à chaque portée.
export function persistence() {
  return {
    drafts: { A: { shared: { hex: '#111111', cursor: 1 }, second: { hex: '#222222', cursor: 2 } },
      B: { shared: { hex: '#333333', cursor: 3 } } },
    applied: { styleRevision: 's1' }, savedMaps: { shared: { styleRevision: 's0', revision: 'm1' } },
    privatePalettes: { A: [{ id: 'p', name: 'Nuit A', palette: structuredClone(palette) }], B: [] },
  };
}
export const catalogue = {
  entries: [{id:'old', published:'2020-01-01'}, {id:'recent', published:'2021-01-01'}],
  favorites: {A:['old'], B:['recent']},
  expected: { latest:['recent','old'], favoritesA:['old','recent'], favoritesB:['recent','old'] },
};
