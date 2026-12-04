import { executerAblanc, validerProposition, type BilanProposition, type ErreurProposition, type RefusAblanc, type Modele, type PropositionAgent } from "@parcours/sandbox-planche-model";

export const MAX_OCTETS_PROPOSITION_LOCALE = 256 * 1024;

export interface EtatPropositionLocale {
  readonly planche: string;
  readonly revision: object;
  readonly modele: Modele;
  readonly dans: string | undefined;
  readonly portee: readonly string[];
  readonly lecture: boolean;
}

type RefusSimple = "fichier" | "vide" | "lecture" | "perimee" | "deja";
export type EchecPropositionLocale = { readonly ok: false } & (
  | { readonly raison: RefusSimple }
  | { readonly raison: "invalide"; readonly code: ErreurProposition; readonly detail: string; readonly action?: number }
  | { readonly raison: "execution"; readonly refus: RefusAblanc }
);
export type ApercuPropositionLocale = {
  readonly ok: true;
  readonly proposition: PropositionAgent;
  readonly bilan: BilanProposition;
};

const echec = (raison: RefusSimple): EchecPropositionLocale => ({ ok: false, raison });
const portee = (s: EtatPropositionLocale) => [...new Set(s.portee)].sort();

// Les noms, hypothèses et l'ordre des propriétés d'un JSON ne permettent pas de rejouer les mêmes actions.
const empreinte = (p: PropositionAgent) => JSON.stringify(p.actions.map(({ action, params }) =>
  [action, Object.keys(params).sort().map((k) => [k, params[k]])]));

export function creerSessionPropositionsLocales() {
  let active: { apercu: ApercuPropositionLocale; etat: EtatPropositionLocale; cle: string } | null = null;
  const traitees = new Map<string, Set<string>>();
  return {
    fermer() { active = null; },
    lire(texte: string, etat: EtatPropositionLocale): ApercuPropositionLocale | EchecPropositionLocale {
      active = null;
      if (new TextEncoder().encode(texte).length > MAX_OCTETS_PROPOSITION_LOCALE) return echec("fichier");
      let donnees: unknown;
      try { donnees = JSON.parse(texte); } catch { return echec("fichier"); }
      const validation = validerProposition(donnees);
      if (!validation.ok) return { ok: false, raison: "invalide", code: validation.erreur, detail: validation.detail, ...(validation.action === undefined ? {} : { action: validation.action }) };
      const proposition = validation.proposition;
      const cle = empreinte(proposition);
      if (traitees.get(etat.planche)?.has(cle)) return echec("deja");
      const r = executerAblanc(proposition, etat.modele, { ...(etat.dans === undefined ? {} : { dans: etat.dans }), portee: portee(etat), selection: portee(etat) });
      if (!r.ok) return { ok: false, raison: "execution", refus: r.refus };
      if (!(r.bilan.crees.length || r.bilan.modifies.length || r.bilan.effaces.length)) return echec("vide");
      // L'interface reçoit uniquement les données à afficher, jamais le modèle simulé.
      const apercu = Object.freeze({ ok: true as const, proposition, bilan: r.bilan });
      active = { apercu, etat: { ...etat, portee: portee(etat) }, cle };
      return apercu;
    },
    appliquer(apercu: ApercuPropositionLocale, etat: EtatPropositionLocale, poser: (modele: Modele) => boolean): EchecPropositionLocale | { readonly ok: true } {
      const a = active;
      if (!a || a.apercu !== apercu) return echec("deja");
      active = null; // Consommer l'accord avant tout effet : même un second clic synchrone est inoffensif.
      if (etat.lecture) return echec("lecture");
      if (etat.planche !== a.etat.planche || etat.revision !== a.etat.revision || etat.modele !== a.etat.modele || etat.dans !== a.etat.dans
        || JSON.stringify(portee(etat)) !== JSON.stringify(a.etat.portee)) return echec("perimee");
      const r = executerAblanc(a.apercu.proposition, etat.modele, { ...(etat.dans === undefined ? {} : { dans: etat.dans }), portee: a.etat.portee, selection: a.etat.portee });
      if (!r.ok) return { ok: false, raison: "execution", refus: r.refus };
      if (!poser(r.modele)) return echec("perimee");
      const j = traitees.get(etat.planche) ?? new Set<string>();
      j.add(a.cle);
      traitees.set(etat.planche, j);
      return { ok: true };
    },
  };
}
