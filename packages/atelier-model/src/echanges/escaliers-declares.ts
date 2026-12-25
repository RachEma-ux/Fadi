import type { ModeleAtelier, Occurrence } from "../modele.js";

/** Escalier d'un étage au suivant, réuni sur ce que ses volées déclarent toutes : départ, groupe et arrivée. */
export interface EscalierDeclare {
  readonly cle: string;
  readonly groupe: string;
  readonly niveauId: string;
  /** De bas en haut. */
  readonly volees: readonly Occurrence<"escalier">[];
  /** Total des contremarches, absent si une volée ne les déclare pas. */
  readonly contremarches: number | null;
}

/** Écart admis entre la fin d'une volée et le début de la suivante : arrondi du dessin, un dixième de millimètre. */
const JEU = 1e-4;

/**
 * Volées à écrire dans un même escalier. Rien n'est déduit du dessin ni des noms : sans étage d'arrivée, sans groupe, ou
 * si les volées ne se suivent pas du départ à l'arrivée, chacune reste un escalier à elle seule et le motif est rendu.
 */
export function escaliersDeclares(etat: ModeleAtelier): { readonly escaliers: readonly EscalierDeclare[]; readonly motifs: ReadonlyMap<string, string> } {
  const motifs = new Map<string, string>();
  const groupes = new Map<string, Occurrence<"escalier">[]>();
  for (const o of Object.values(etat.objets)) {
    if (o.classe !== "escalier" || o.params.referencePlanSeulement || !o.params.groupe?.trim()) continue;
    if (!o.params.niveauArriveeId) { motifs.set(o.id, "volée d'un groupe sans étage d'arrivée déclaré : écrite comme un escalier à elle seule"); continue; }
    const cle = JSON.stringify([o.params.niveauDepartId, o.params.groupe.trim(), o.params.niveauArriveeId]);
    const volees = groupes.get(cle);
    if (volees) volees.push(o); else groupes.set(cle, [o]);
  }
  const escaliers: EscalierDeclare[] = [];
  for (const [cle, volees] of [...groupes].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (volees.length < 2) continue;
    volees.sort((a, b) => a.params.decalageBase.value - b.params.decalageBase.value || (a.id < b.id ? -1 : 1));
    const { niveauDepartId, niveauArriveeId, groupe } = volees[0]!.params;
    const depart = etat.niveaux[niveauDepartId]?.elevation, arrivee = etat.niveaux[niveauArriveeId!]?.elevation;
    let haut = 0;
    const suivies = volees.every(({ niveauId, params: p }) => {
      const suit = niveauId === niveauDepartId && p.hauteurAFranchir.value > 0 && Math.abs(p.decalageBase.value - haut) <= JEU;
      haut = p.decalageBase.value + p.hauteurAFranchir.value;
      return suit;
    });
    if (!suivies || depart === undefined || arrivee === undefined || Math.abs(depart + haut - arrivee) > JEU) {
      for (const v of volees) motifs.set(v.id, "volées d'un groupe qui ne se suivent pas jusqu'à l'étage d'arrivée : écrites comme des escaliers séparés");
      continue;
    }
    const comptes = volees.map((v) => v.params.contremarches);
    escaliers.push({ cle, groupe: groupe!.trim(), niveauId: niveauDepartId, volees,
      contremarches: comptes.every((c): c is number => !!c) ? comptes.reduce((s, c) => s + c, 0) : null });
  }
  return { escaliers, motifs };
}
