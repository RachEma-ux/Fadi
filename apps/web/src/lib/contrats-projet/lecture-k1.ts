import { canonique, lireEnveloppeSite } from "@parcours/geodata-model";
import { comparerSiteK1, type RepereDessinK1 } from "./comparaison-k1";
import { FORMAT_K1, lireContratK1, type ContratK1, type PorteeK1 } from "./contrat-geodata-k1";
import { preparerTerrainSceneA10, type QualificationTerrainA10, type TerrainSceneA10 } from "./terrain-scene-a10";
import { HoteTuilageK1 } from "./tuilage-k1";
import type { RecuTerrainNumeriqueK1 } from "./tuilage-k1-traitements";

interface ReponseK1 {
  readonly contrat: unknown;
  readonly portee: PorteeK1;
  readonly qualification: (QualificationTerrainA10 & { produit: string; systemeVertical: string }) | null;
  readonly recu: RecuTerrainNumeriqueK1 | null;
}

/** Seuls les paramètres de relecture sont envoyés. Les rangs complets sont recalculés côté serveur. */
export function demandeK1(brut: unknown) {
  const d = brut as Partial<ContratK1>;
  const site = lireEnveloppeSite(d?.site);
  if (d?.format !== FORMAT_K1 || !d.repere || !site.ok) throw new Error("Document K1 invalide");
  const t = d.terrain;
  return {
    site: site.enveloppe, nord: d.repere.nord, zero: d.repere.zero,
    terrain: t ? { produit: t.produit, versionId: t.versionId, empreinte: t.empreinteVersion, systemeVertical: t.systemeVertical } : null,
  };
}

export type RelireK1 = (demande: ReturnType<typeof demandeK1>, signal: AbortSignal) => Promise<unknown>;

/** Compare aussi l'ordre des rangs et les lacunes. Aucun reçu ne provient du fichier. */
export async function ouvrirK1(brut: unknown, signal: AbortSignal, relire: RelireK1, dessin: RepereDessinK1 | null): Promise<TerrainSceneA10> {
  const { contrat, portee, recu, qualification } = await relire(demandeK1(brut), signal) as ReponseK1;
  const relu = lireContratK1(contrat, portee), fichier = lireContratK1(brut, portee);
  if (!relu.ok || !fichier.ok || canonique(relu.contrat) !== canonique(fichier.contrat))
    throw new Error("Document K1 incompatible");
  const t = relu.contrat.terrain;
  const comparer = (noms: readonly string[] | null) => {
    const c = comparerSiteK1(relu.contrat.repere, dessin, noms && { nomsVerticaux: noms });
    return c.etat === "conforme" ? null : { ...c, tuiles: null, positionnement: null };
  };
  if (!t) return comparer(null) ?? { etat: "relief-indisponible", motif: "terrain-absent", tuiles: null, positionnement: null };
  if (!recu || !qualification || qualification.empreinteSite !== portee.empreinteSite ||
    qualification.versionId !== t.versionId || qualification.empreinteVersion !== t.empreinteVersion ||
    qualification.produit !== t.produit || qualification.systemeVertical !== t.systemeVertical ||
    t.profils.length !== recu.profils.length ||
    t.profils.some((ligne,i) => ligne.length !== recu.profils[i]?.length ||
      ligne.some((p,j) => p.couverte !== (recu.profils[i]![j]!.altitude !== null))))
    throw new Error("Réponse K1 incohérente avec le document relu");
  signal.throwIfAborted();
  const autreSite = comparer([t.systemeVertical, ...qualification.nomsVerticaux ?? []]);
  if (autreSite) return autreSite;
  const revision = portee.empreinteSite;
  const hote = new HoteTuilageK1({ revisionCourante: () => signal.aborted ? "" : revision,
    lireRecu: valeur => valeur === recu ? recu : null, delaiMs: 30000 });
  try {
    const demande = { cellulesParTuile: Math.max(t.profils.length,t.profils[0]!.length),
      tuiles: [{ ligne: 0, colonne: 0, pas: 1 }] };
    // Aucun levé indépendant n'est qualifié à ce jour. Ne jamais déduire d'appuis de la grille.
    return await preparerTerrainSceneA10(hote, { contrat: relu.contrat, portee, revision, recu, demande },
      { domaineQualifie: null }, qualification, signal);
  } finally { hote.arreter(); }
}
