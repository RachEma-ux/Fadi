const traces = {
  "file-upload": ["M14 3v4a1 1 0 0 0 1 1h4 M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z M12 11v6 M9.5 13.5l2.5 -2.5l2.5 2.5"],
  mountain: ["M3 20h18l-6.921 -14.612a2.3 2.3 0 0 0 -4.158 0l-6.921 14.612", "M7.5 11l2 2.5l2.5 -2.5l2 3l2.5 -2"],
  "chevron-down": ["M6 9l6 6l6 -6"],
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
