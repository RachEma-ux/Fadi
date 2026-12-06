import fixture from './fixtures.json' with { type: 'json' };
export const { palette, scene, catalogue, requests } = fixture;
export const roles = Object.keys(palette.bindings);
export const persistence = () => structuredClone(fixture.persistence);
export function inputs() {
  let tick = 0, draw = 0;
  return {
    metadata(action) {
      const at = new Date(Date.parse(fixture.clock) + 1000 * tick).toISOString();
      return { id: 'event-' + tick++, at, action };
    },
    random: () => fixture.draws[draw++ % fixture.draws.length],
    parameters: { hue: 232, saturation: 42, lightness: 32 },
  };
}
