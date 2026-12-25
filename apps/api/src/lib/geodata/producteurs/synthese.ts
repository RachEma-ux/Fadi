/**
 * Fiches « synthèse multicritère », « opportunités » et « demande immobilière » : elles relisent la dernière version que
 * l'auteur a enregistrée pour cette zone, et rejouent le calcul sur les valeurs du catalogue lues maintenant. Poids, seuils
 * et hypothèses viennent de l'auteur seul ; sans version enregistrée, la fiche reste fermée.
 */
import { evaluerSynthese, lireSynthese, METHODE_DEMANDE, METHODE_OPPORTUNITES, METHODE_SYNTHESE, MOTIFS_SYNTHESE, nonEvalue, rubrique, valeursDuCatalogue,
  type SourceAnalyse, type Synthese, type SyntheseEvaluee } from "@parcours/geodata-model";
import { ferme, surLaZone, type Declaration, type Lecture, type Producteur } from "./contrat.js";

export const MOTIFS_FICHE_SYNTHESE = {
  absente: "Aucune synthèse enregistrée pour cette zone.",
  zone: "La zone a changé : relisez la synthèse et enregistrez une nouvelle version.",
  contenu: "La synthèse enregistrée n’a pas pu être relue.",
  opportunites: "Aucune opportunité saisie, aucun seuil d’opportunité donné.",
  scenarios: "Il faut au moins deux scénarios évalués.",
} as const;

async function derniere({ ex, zone, deja = [] }: Lecture): Promise<{ s: Synthese; r: SyntheseEvaluee; sources: SourceAnalyse[] } | string> {
  // L'espace personnel n'a qu'un lecteur, son propriétaire : la version d'un autre auteur ne sort jamais.
  const { rows: [l] } = await ex.query<{ id: string; version: number; zone_revision: number; contenu: unknown; empreinte: string; cree_le: Date }>(
    `SELECT s.id, s.version, s.zone_revision, s.contenu, s.empreinte, s.cree_le FROM geodata_syntheses s
      JOIN geodata_espaces e ON e.id = s.espace_id AND e.proprietaire_id = s.auteur_id
      WHERE s.zone_id = $1 ORDER BY s.version DESC LIMIT 1`, [zone.id]);
  if (!l) return MOTIFS_FICHE_SYNTHESE.absente;
  if (l.zone_revision !== zone.revision) return MOTIFS_FICHE_SYNTHESE.zone;
  const s = lireSynthese(l.contenu);
  if (!s) return MOTIFS_FICHE_SYNTHESE.contenu;
  return { s, r: evaluerSynthese(s, valeursDuCatalogue(deja, zone.revision)), sources: [{ nom: "Synthèse enregistrée par l’auteur", edition: String(l.version),
    publieeLe: new Date(l.cree_le).toISOString(), version: l.id, empreinte: l.empreinte, periode: null, licence: "Usage privé", attribution: "Saisies de l’auteur" }] };
}

const producteur = (d: Declaration, lire: (l: Lecture, v: Exclude<Awaited<ReturnType<typeof derniere>>, string>) => ReturnType<typeof ferme>): Producteur =>
  ({ ...d, lire: async (l) => { const v = await derniere(l); return typeof v === "string" ? ferme(d.analyse, v) : lire(l, v); } });

const SYNTHESE = { analyse: "synthèse multicritère", methode: METHODE_SYNTHESE, droits: ["calcul"] } as const satisfies Declaration;
export const synthese = producteur(SYNTHESE, ({ zone }, { r, sources }) => {
  const compte = (etat: string) => r.contraintes.filter((c) => c.etat === etat).length;
  const t = r.total;
  const contraintes = r.contraintes.length ? [
    rubrique("contraintes-non-respectees", compte("non respectée"), null, sources, ""),
    rubrique("contraintes-a-verifier", compte("non évaluée"), null, sources, ""),
  ] : [];
  if (t.etat === "aucun") return surLaZone(SYNTHESE, zone, [nonEvalue("points-acquis", t.motif), ...contraintes]);
  return surLaZone(SYNTHESE, zone, [...contraintes,
    rubrique("points-acquis", t.points, null, sources, ""), rubrique("poids-evalue", t.poidsEvalue, "%", sources, ""),
    ...(t.etat === "partiel" ? [rubrique("total-minimum", t.minimum, null, sources, ""), rubrique("total-maximum", t.maximum, null, sources, "")] : []),
  ]);
});

const OPPORTUNITES = { analyse: "opportunités", methode: METHODE_OPPORTUNITES, droits: ["calcul"] } as const satisfies Declaration;
export const opportunites = producteur(OPPORTUNITES, ({ zone }, { s, r, sources }) => {
  if (!s.opportunites.length && !r.opportunites.length) return ferme(OPPORTUNITES.analyse, MOTIFS_FICHE_SYNTHESE.opportunites);
  const compte = (atteinte: boolean | null) => r.opportunites.filter((o) => o.atteinte === atteinte).length;
  return surLaZone(OPPORTUNITES, zone, [rubrique("opportunites-saisies", s.opportunites.length, null, sources, ""),
    ...(r.opportunites.length ? [rubrique("opportunites-calculees", compte(true), null, sources, ""), rubrique("opportunites-non-evaluees", compte(null), null, sources, "")] : [])]);
});

const DEMANDE = { analyse: "demande immobilière", methode: METHODE_DEMANDE, droits: ["calcul"] } as const satisfies Declaration;
export const demande = producteur(DEMANDE, ({ zone }, { s, r, sources }) => {
  const motif = s.demande.origine.trim() ? MOTIFS_FICHE_SYNTHESE.scenarios : MOTIFS_SYNTHESE.hypotheses;
  const { ecartBesoin: b, ecartSolvable: d } = r.demande;
  return surLaZone(DEMANDE, zone, [
    rubrique("besoin-bas", b && b.minimum, "logements", sources, motif), rubrique("besoin-haut", b && b.maximum, "logements", sources, motif),
    rubrique("solvable-basse", d && d.minimum, "logements", sources, motif), rubrique("solvable-haute", d && d.maximum, "logements", sources, motif),
  ]);
});
