// Un pas de rotation dure normalement 950 ms. Seuls les pas achevés, visibles et
// sans interaction comptent. Une image de démarrage lente ne suffit pas à arrêter le globe.
export function surveillerCadenceGlobe(pause: () => void) {
  let serie = 0;
  let generation = 0;
  return {
    interrompre() {
      generation++;
      serie = 0;
    },
    debutPas() {
      const courant = generation;
      return (images: number, dureeMs: number) => {
        if (generation !== courant) return;
        generation++;
        serie = images * 1000 < 20 * dureeMs ? serie + 1 : 0;
        if (serie === 3) pause();
      };
    },
  };
}
