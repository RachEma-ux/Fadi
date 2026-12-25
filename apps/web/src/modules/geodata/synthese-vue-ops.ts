/**
 * Synthèse de la vue (D-GD-40), C02-184 : une couche n'est relue que si sa clé de lecture a changé (emprise arrondie,
 * version de la couche, génération des données). Une couche déjà « ok » ou en cours de lecture pour la même clé garde
 * son état : un mouvement tardif de la carte qui rend la même emprise ne la repasse plus en « chargement ». Une réponse
 * n'est retenue que si la couche attend encore cette clé. Pur, testé.
 */
export interface VueCouche {
  readonly cle: string;
  readonly etat: "chargement" | "ok" | "erreur";
  readonly codes: readonly string[];
  readonly total: number;
  readonly tronque: boolean;
  readonly erreur?: string;
}

/** Clé de lecture d'une couche : emprise arrondie à 5 décimales, version et génération des données. */
export function cleLectureVue(emprise: readonly number[], versionId: string, generation: number): string {
  return `${emprise.map((v) => v.toFixed(5)).join(",")}@${versionId}#${generation}`;
}

/** Couches à relire : celles sans état, en erreur, ou dont la clé a changé. */
export function couchesARelire<K extends { readonly coucheId: string }>(vues: ReadonlyMap<string, VueCouche>, couches: readonly K[], cle: (k: K) => string): K[] {
  return couches.filter((k) => {
    const v = vues.get(k.coucheId);
    return !v || v.etat === "erreur" || v.cle !== cle(k);
  });
}

/**
 * Vues après le départ des lectures : les couches relues passent en « chargement » avec leur nouvelle clé (dernier résultat
 * gardé pour l'affichage), les autres gardent leur état ; une couche qui n'est plus montrée disparaît.
 */
export function vuesEnLecture(vues: ReadonlyMap<string, VueCouche>, montrees: readonly { readonly coucheId: string }[], relues: ReadonlyMap<string, string>): Map<string, VueCouche> {
  return new Map(montrees.flatMap((k) => {
    const v = vues.get(k.coucheId);
    const cle = relues.get(k.coucheId);
    if (cle !== undefined) return [[k.coucheId, { ...(v ?? { codes: [], total: 0, tronque: false }), cle, etat: "chargement" as const, erreur: undefined }]];
    return v ? [[k.coucheId, v]] : [];
  }));
}

/** Réponse d'une lecture : retenue seulement si la couche attend encore cette clé. */
export function vuesAvecReponse(vues: ReadonlyMap<string, VueCouche>, coucheId: string, reponse: VueCouche): ReadonlyMap<string, VueCouche> {
  return vues.get(coucheId)?.cle === reponse.cle ? new Map(vues).set(coucheId, reponse) : vues;
}
