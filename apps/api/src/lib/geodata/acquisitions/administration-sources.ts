import { motifsActivation, type DroitsVersion, type MotifActivation, type TypeCible } from "@parcours/geodata-model";
import type { Executeur } from "../acces.js";
import { listerFiches, type FicheListee } from "./fiches.js";

/**
 * Sources vues par l'administration (B7-3) : état d'activation, licence, budgets des plans d'acquisition communs. Aucun
 * quota par source n'existe : seuls ces budgets sont rendus, rien n'en est déduit. Les plans privés sont comptés, leurs
 * budgets restent à leur espace.
 */
export interface FicheActivable { readonly type: TypeCible; readonly fiche: string; readonly titre: string; readonly licence: string | null; readonly motifs: readonly MotifActivation[] }
export interface SourceAdministree {
  readonly id: string; readonly producteur: string; readonly jeu: string; readonly territoire: string; readonly licenceIndicative: string;
  readonly activation: {
    readonly le: string; readonly motif: string; readonly couverturePreuve: string; readonly qualitePreuve: string | null;
    readonly fiche: string | null; readonly licence: string | null; readonly droits: DroitsVersion;
  } | null;
  readonly revocation: { readonly le: string; readonly motif: string | null } | null;
  readonly plans: readonly { readonly etat: string; readonly octets: number; readonly requetes: number }[];
  readonly plansPrives: number; readonly plansEnService: number;
}

interface Ligne {
  id: string; producteur: string; jeu: string; territoire: string; licence: string;
  cible_type: TypeCible | null; cible_fiche: string | null; decide_le: string; motif: string; couverture_preuve: string; qualite_preuve: string | null; droits: DroitsVersion;
  revoque_le: string | null; motif_revocation: string | null;
  plans: { etat: string; octets: number; requetes: number }[]; plans_prives: number; plans_en_service: number;
}

const SQL = `
  SELECT s.id, s.producteur, s.jeu_ou_service AS jeu, s.territoire_declare AS territoire, s.licence_indicative AS licence,
         a.cible_type, a.cible_fiche, a.decide_le, a.motif, a.couverture_preuve, a.qualite_preuve, a.droits, r.revoque_le, r.motif_revocation, p.plans, p.plans_prives, p.plans_en_service
    FROM geodata_registre_sources s
    LEFT JOIN geodata_acquisitions_activations a ON a.source_id = s.id AND a.revoque_le IS NULL
    LEFT JOIN LATERAL (SELECT x.revoque_le, x.motif_revocation FROM geodata_acquisitions_activations x
                        WHERE x.source_id = s.id AND x.revoque_le IS NOT NULL ORDER BY x.revoque_le DESC LIMIT 1) r ON true
    CROSS JOIN LATERAL (
      SELECT coalesce(json_agg(json_build_object('etat', x.etat, 'octets', x.budget_octets, 'requetes', x.budget_requetes) ORDER BY x.cree_le DESC) FILTER (WHERE x.espace_id IS NULL), '[]'::json) AS plans,
             count(*) FILTER (WHERE x.espace_id IS NOT NULL)::int AS plans_prives, count(*) FILTER (WHERE x.etat IN ('autorise', 'en-cours'))::int AS plans_en_service
        FROM geodata_acquisitions_plans x WHERE x.source_id = s.id AND x.etat <> 'annule') p
   WHERE s.retire_le IS NULL OR a.id IS NOT NULL ORDER BY s.ordre, s.id`;

export async function sourcesAdministrees(ex: Executeur, fiches: readonly FicheListee[] = listerFiches()): Promise<{ sources: SourceAdministree[]; fiches: FicheActivable[] }> {
  const parCle = new Map(fiches.map((f) => [`${f.type}:${f.nom}`, f]));
  const { rows } = await ex.query<Ligne>(SQL);
  return {
    sources: rows.map((l) => {
      const f = l.cible_type ? parCle.get(`${l.cible_type}:${l.cible_fiche}`) : undefined;
      return {
        id: l.id, producteur: l.producteur, jeu: l.jeu, territoire: l.territoire, licenceIndicative: l.licence,
        activation: l.cible_type ? {
          le: new Date(l.decide_le).toISOString(), motif: l.motif, couverturePreuve: l.couverture_preuve, qualitePreuve: l.qualite_preuve,
          // Fiche retirée du dépôt depuis l'activation : titre et licence inconnus, jamais remplacés par son nom interne.
          fiche: f?.titre ?? null, licence: f?.licence ?? null, droits: l.droits,
        } : null,
        revocation: l.revoque_le ? { le: new Date(l.revoque_le).toISOString(), motif: l.motif_revocation } : null,
        plans: l.plans, plansPrives: l.plans_prives, plansEnService: l.plans_en_service,
      };
    }),
    fiches: fiches.map((f) => ({ type: f.type, fiche: f.nom, titre: f.titre, licence: f.licence, motifs: motifsActivation(f.resolue) })),
  };
}
