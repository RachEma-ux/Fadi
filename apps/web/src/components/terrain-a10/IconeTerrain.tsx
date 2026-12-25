const traces = {
  "chevron-right": ["M9 6l6 6l-6 6"],
  eye: ["M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0", "M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6"],
  x: ["M18 6l-12 12", "M6 6l12 12"],
} as const;

export function IconeTerrain({ nom, className }: { readonly nom: keyof typeof traces; readonly className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={20} height={20}
      fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" data-picto={`tabler:${nom}`}>
      {traces[nom].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
