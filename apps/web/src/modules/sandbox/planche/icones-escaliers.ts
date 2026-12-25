/*
 * Icônes de la carte BIM Escaliers et des actions de pose (règle d'or : une icône par commande, jamais partagée).
 * Chemins de la collection outline de @tabler/icons 3.49.0, recopiés à l'identique (vérifié par
 * icones-escaliers.test.ts) : Tabler Icons, Copyright (c) 2020-2026 Paweł Kuna, licence MIT.
 * Le panneau isolé de l'extension (pages/panneau.js) porte la même table : il ne peut pas importer ce module.
 */
import type { IdBimEscalier } from "./escaliers-v2-bim-actions";

export const CHEMINS_ICONES_ESCALIERS = {
  "box": "M12 3l8 4.5l0 9l-8 4.5l-8 -4.5l0 -9l8 -4.5 M12 12l8 -4.5 M12 12l0 9 M12 12l-8 -4.5",
  "section": "M20 20h.01 M4 20h.01 M8 20h.01 M12 20h.01 M16 20h.01 M20 4h.01 M4 4h.01 M8 4h.01 M12 4h.01 M16 4l0 .01 M4 9a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1l0 -6",
  "calculator": "M4 5a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -14 M8 8a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1v1a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1l0 -1 M8 14l0 .01 M12 14l0 .01 M16 14l0 .01 M8 17l0 .01 M12 17l0 .01 M16 17l0 .01",
  "square-dashed": "M5 3a2 2 0 0 0 -2 2 M19 3a2 2 0 0 1 2 2 M21 19a2 2 0 0 1 -2 2 M5 21a2 2 0 0 1 -2 -2 M9 3h1 M9 21h1 M14 3h1 M14 21h1 M3 9v1 M21 9v1 M3 14v1 M21 14v1",
  "file-export": "M14 3v4a1 1 0 0 0 1 1h4 M11.5 21h-4.5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v5m-5 6h7m-3 -3l3 3l-3 3",
  "list-check": "M3.5 5.5l1.5 1.5l2.5 -2.5 M3.5 11.5l1.5 1.5l2.5 -2.5 M3.5 17.5l1.5 1.5l2.5 -2.5 M11 6l9 0 M11 12l9 0 M11 18l9 0",
  "vector-bezier": "M3 15a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -2 M17 15a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -2 M10 7a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -2 M10 8.5a6 6 0 0 0 -5 5.5 M14 8.5a6 6 0 0 1 5 5.5 M10 8l-6 0 M20 8l-6 0 M2 8a1 1 0 1 0 2 0a1 1 0 1 0 -2 0 M20 8a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
  "cut": "M4 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M14 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M9.15 14.85l8.85 -10.85 M6 4l8.85 10.85",
  "json": "M20 16v-8l3 8v-8 M15 8a2 2 0 0 1 2 2v4a2 2 0 1 1 -4 0v-4a2 2 0 0 1 2 -2 M1 8h3v6.5a1.5 1.5 0 0 1 -3 0v-.5 M7 15a1 1 0 0 0 1 1h1a1 1 0 0 0 1 -1v-2a1 1 0 0 0 -1 -1h-1a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1h1a1 1 0 0 1 1 1",
  "file-3d": "M14 3v4a1 1 0 0 0 1 1h4 M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2 M12 13.5l4 -1.5 M8 11.846l4 1.654v4.5l4 -1.846v-4.308l-4 -1.846l-4 1.846 M8 12v4.2l4 1.8",
  "eye": "M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0 M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6",
  "stairs-up": "M22 6h-5v5h-5v5h-5v5h-5 M6 10v-7 M3 6l3 -3l3 3",
  "spiral": "M10 12.057a1.9 1.9 0 0 0 .614 .743c1.06 .713 2.472 .112 3.043 -.919c.839 -1.513 -.022 -3.368 -1.525 -4.08c-2 -.95 -4.371 .154 -5.24 2.086c-1.095 2.432 .29 5.248 2.71 6.246c2.931 1.208 6.283 -.418 7.438 -3.255c1.36 -3.343 -.557 -7.134 -3.896 -8.41c-3.855 -1.474 -8.2 .68 -9.636 4.422c-1.63 4.253 .823 9.024 5.082 10.576c4.778 1.74 10.118 -.941 11.833 -5.59a9.354 9.354 0 0 0 .577 -2.813",
  "list-search": "M11 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M18.5 18.5l2.5 2.5 M4 6h16 M4 12h4 M4 18h4",
  "pencil": "M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4 M13.5 6.5l4 4",
  "stairs": "M22 5h-5v5h-5v5h-5v5h-5",
  "slice": "M3 19l15 -15l3 3l-6 6l2 2a14 14 0 0 1 -14 4",
  "object-scan": "M8 10a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-4 M3 7v-2a2 2 0 0 1 2 -2h2 M3 17v2a2 2 0 0 0 2 2h2 M17 3h2a2 2 0 0 1 2 2v2 M17 21h2a2 2 0 0 0 2 -2v-2",
  "arrow-autofit-height": "M12 20h-6a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h6 M18 14v7 M18 3v7 M15 18l3 3l3 -3 M15 6l3 -3l3 3",
  "focus-2": "M11.5 12a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0 M5 12a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M12 3l0 2 M3 12l2 0 M12 19l0 2 M19 12l2 0",
} as const;
export type NomIconeEscalier = keyof typeof CHEMINS_ICONES_ESCALIERS;

/** Les sept commandes de la carte BIM. */
export const ICONE_COMMANDE_BIM: Readonly<Record<IdBimEscalier, NomIconeEscalier>> = {
  "modele-3d": "box", "plans-coupes": "section", quantitatifs: "calculator", tremies: "square-dashed",
  "ifc-json": "file-export", controles: "list-check", "modifier-forme": "vector-bezier",
};

/** Actions issues d'un résultat de la carte : percement de la trémie, choix du format d'export. */
export const ICONE_ACTION_RESULTAT_BIM = { percer: "cut", json: "json", ifc: "file-3d" } as const satisfies Readonly<Record<string, NomIconeEscalier>>;

/** Calculs demandés dans un résultat : coupe sur le plan choisi, contrôle de l'obstacle désigné ou de toute la volée, ligne montrée dans la vue. */
export const ICONE_CALCUL_RESULTAT_BIM = { couper: "slice", "controler-obstacle": "object-scan", "controler-volee": "arrow-autofit-height", montrer: "focus-2" } as const satisfies Readonly<Record<string, NomIconeEscalier>>;

/** Actions de pose et de réouverture du panneau Escaliers (data-* des boutons de pages/panneau.js). */
export const ICONE_ACTION_POSE = {
  "previsualiser-planche": "eye", "poser-droit": "stairs-up", "poser-forme-native": "stairs", "poser-etude": "spiral",
  "lire-selection": "list-search", "modifier-droit-natif": "pencil", "modifier-forme-native": "vector-bezier",
} as const satisfies Readonly<Record<string, NomIconeEscalier>>;
