/** Tracés outline de @tabler/icons 3.49.0 (MIT), repris de la maquette S02/S03. */
const traces = {
  "arrow-left": ["M5 12l14 0", "M5 12l6 6", "M5 12l6 -6"],
  "arrow-right": ["M5 12l14 0", "M13 18l6 -6", "M13 6l6 6"],
  "chevron-down": ["M6 9l6 6l6 -6"],
} as const;

export function IconeAnalyse({ nom, taille = 16, className }: {
  nom: keyof typeof traces;
  taille?: number;
  className?: string;
}) {
  return (
    <svg className={className} width={taille} height={taille} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" data-tabler-icon={nom}>
      {traces[nom].map(d => <path key={d} d={d} />)}
    </svg>
  );
}
