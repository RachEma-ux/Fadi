import { nomLisible } from "../../lib/noms-lisibles";
import type { Langue } from "../../lib/i18n";

/**
 * Raisons d'un refus de saisie, lues dans la réponse du serveur : une par champ (`raisons`), ou le champ et la phrase
 * d'une règle du modèle (`path`, `message`). Pur : ni React ni DOM.
 */
export interface RaisonSaisie { chemin: string; raison: string }

export const PHRASE_REFUS = "Saisie refusée : vérifiez les champs signalés.";

/** Refus d'une règle dont la réponse porte un code et une phrase, sans chemin : le champ à montrer. */
const CHAMP_PAR_CODE: Readonly<Record<string, string>> = Object.freeze({
  objet_inconnu: "cible", calque_inconnu: "cible", grandeur_non_applicable: "grandeur", grandeur_non_cumulable: "grandeur",
  valeur_invalide: "valeur", motif_obligatoire: "motif", motif_trop_long: "motif",
  delegue_inconnu: "delegateId", delegation_delegue_identique: "delegateId", delegation_periode_invalide: "endsAt", delegation_periode_terminee: "endsAt",
  delegation_motif_requis: "reason", delegation_portee_invalide: "scopeType", portee_inconnue: "scopeType", portee_invalide: "scopeType",
  piece_invalide: "pieces", responsable_invalide: "responsableId", sheet_number_taken: "number",
});

export const champDuCode = (code: string): string => { const k = code.replace(/-/g, "_"); return Object.hasOwn(CHAMP_PAR_CODE, k) ? CHAMP_PAR_CODE[k]! : ""; };

/** `exigences[0].libelle` et `exigences.0.libelle` désignent le même champ. */
const normaliser = (chemin: string) => chemin.replace(/\[(\d+)\]/g, ".$1").replace(/^\./, "");
export const phrase = (t: string) => `${t.charAt(0).toLocaleUpperCase("fr")}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`;

export function raisonsDuRefus(err: unknown): RaisonSaisie[] {
  const corps = err && typeof err === "object" ? (err as { body?: unknown; corps?: unknown }).body ?? (err as { corps?: unknown }).corps : null;
  if (!corps || typeof corps !== "object") return [];
  const c = corps as { error?: unknown; raisons?: unknown; code?: unknown; path?: unknown; message?: unknown };
  if (Array.isArray(c.raisons)) {
    return c.raisons.flatMap((r: unknown) => {
      const x = (r ?? {}) as Partial<RaisonSaisie>;
      return typeof x.chemin === "string" && typeof x.raison === "string" ? [{ chemin: normaliser(x.chemin), raison: x.raison }] : [];
    });
  }
  if (c.error === "invalid_input" && typeof c.path === "string" && c.path && typeof c.message === "string") {
    const prefixe = `${c.path} : `;
    return [{ chemin: normaliser(c.path), raison: phrase(c.message.startsWith(prefixe) ? c.message.slice(prefixe.length) : c.message) }];
  }
  const champ = [c.code, c.error].map((k) => (typeof k === "string" ? champDuCode(k) : "")).find((x) => x);
  return champ && typeof c.message === "string" ? [{ chemin: champ, raison: phrase(c.message) }] : [];
}

/** Raisons d'un champ : le champ lui-même ou ce qu'il contient (`pieces` pour `pieces.0.name`). */
export const raisonsDuChamp = (raisons: readonly RaisonSaisie[], champ: string): string[] =>
  [...new Set(raisons.filter((r) => r.chemin === champ || r.chemin.startsWith(`${champ}.`)).map((r) => r.raison))];

export const PHRASE_NON_AFFICHEE = "Une donnée non affichée est refusée.";

/**
 * Raisons des champs absents de l'écran : une ligne par champ qui a un libellé, une seule phrase pour tous les autres.
 * `inconnues` garde leur détail technique, pour le journal seulement.
 */
export function horsEcran(raisons: readonly RaisonSaisie[], montres: readonly string[], langue?: Langue): { lignes: { nom: string; raison: string }[]; inconnues: RaisonSaisie[] } {
  const lignes: { nom: string; raison: string }[] = [], inconnues: RaisonSaisie[] = [];
  for (const r of raisons) {
    if (montres.some((m) => r.chemin === m || r.chemin.startsWith(`${m}.`))) continue;
    // Une règle sans champ porte déjà une phrase entière.
    const nom = r.chemin && nomLisible(r.chemin.replace(/\.(\d+)(?=\.|$)/g, "[$1]"), langue);
    if (nom === null) inconnues.push(r);
    else if (!lignes.some((l) => l.nom === nom && l.raison === r.raison)) lignes.push({ nom, raison: r.raison });
  }
  if (inconnues.length) lignes.push({ nom: "", raison: PHRASE_NON_AFFICHEE });
  return { lignes, inconnues };
}
