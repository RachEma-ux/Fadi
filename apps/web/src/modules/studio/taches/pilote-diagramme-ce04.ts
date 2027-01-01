/** Mission Dot 04 : adaptateur du premier diagramme de situation pour l'ordonnanceur existant. */
import { diagrammeZone, type ResolutionDiagrammeCE01, type RefZoneDiagramme } from "@parcours/geodata-model";
import type { Ordonnanceur } from "./ordonnanceur";

export const NATURE_DIAGRAMME_SITE = "geodata.diagramme-contour-v1";
type Zone = { readonly id: string; readonly revision: number; readonly geometrie: { readonly type: string; readonly coordinates: unknown } };
/** Données seules : `projeter` et `inverser` sont des fonctions, qu'un Worker ne peut pas renvoyer. */
type Calcul = Pick<NonNullable<ReturnType<typeof diagrammeZone>>, "definition" | "barreMetres" | "chemins">;
export type EntreeDiagrammeSite = { readonly zone: Zone; readonly attendue: RefZoneDiagramme };
type Resolution = Extract<ResolutionDiagrammeCE01, { genre: "pret" }>;
type Issue =
  | { readonly genre: "refus" | "perime" | "annule" | "echec" }
  | { readonly genre: "pret"; readonly valeur: Calcul; readonly provenance: Resolution["provenance"] };

export function calculerDiagrammeSite(e: EntreeDiagrammeSite): Calcul | null {
  if (!e?.zone || !e.attendue || e.zone.id !== e.attendue.zoneId || e.zone.revision !== e.attendue.revision ||
      e.attendue.crsSource !== "OGC:CRS84") return null;
  if (!e.zone.geometrie || (e.zone.geometrie.type !== "Polygon" && e.zone.geometrie.type !== "MultiPolygon")) return null;
  const calcul = diagrammeZone(e.zone);
  return calcul && { definition: calcul.definition, barreMetres: calcul.barreMetres, chemins: calcul.chemins };
}

/** Une instance par carte consommatrice. Ne crée ni pool ni ordonnanceur supplémentaire. */
export function creerPiloteDiagrammeSite(o: Ordonnanceur, cleCarte: string) {
  let generation = 0;
  return {
    async demander(
      entree: ResolutionDiagrammeCE01, zone: Zone,
      reverifier: () => Promise<ResolutionDiagrammeCE01>, signal?: AbortSignal,
    ): Promise<Issue> {
      const moi = ++generation;
      if (signal?.aborted) return { genre: "annule" };
      if (entree.genre !== "pret" || !entree.cleCalcul || zone.id !== entree.provenance.zone.zoneId ||
          zone.revision !== entree.provenance.zone.revision || entree.provenance.methode.id !== "contour-site" ||
          entree.provenance.methode.version !== "1") return { genre: "refus" };
      try {
        const actuel = await reverifier();
        if (moi !== generation) return { genre: "perime" };
        if (signal?.aborted) return { genre: "annule" };
        if (actuel.genre !== "pret" || actuel.cleCalcul !== entree.cleCalcul) return { genre: "refus" };
      } catch { return { genre: "refus" }; }
      const t = o.soumettre<EntreeDiagrammeSite, Calcul | null>({
        cle: "geodata.diagramme:" + cleCarte, classe: "interactive", nature: NATURE_DIAGRAMME_SITE,
        charge: { zone, attendue: entree.provenance.zone },
        // Identité déterministe complète proposée par CE-01, pas un hachage d'apparence.
        empreinte: { revision: String(zone.revision), parametres: entree.cleCalcul },
      });
      // Deux demandes de même empreinte partagent une seule tâche : le signal reste ici, jamais dans l'ordonnanceur.
      // Annuler une demande déjà remplacée ne coupe pas la tâche de la suivante ; annuler la dernière l'arrête tout de suite.
      const arreter = () => { if (moi === generation) t.annuler(); };
      signal?.addEventListener("abort", arreter, { once: true });
      const resultat = await t.issue;
      signal?.removeEventListener("abort", arreter);
      if (moi !== generation || resultat.etat === "superseded") return { genre: "perime" };
      if (signal?.aborted || resultat.etat === "cancelled") return { genre: "annule" };
      if (resultat.etat !== "done" || !resultat.valeur) return { genre: "echec" };
      const rendu = resultat.valeur.definition;
      if (!rendu || rendu.zoneId !== zone.id || rendu.revision !== zone.revision || rendu.crsSource !== "OGC:CRS84")
        return { genre: "echec" };
      try {
        const courant = await reverifier();
        if (moi !== generation) return { genre: "perime" };
        if (signal?.aborted) return { genre: "annule" };
        if (courant.genre !== "pret" || courant.cleCalcul !== entree.cleCalcul) return { genre: "refus" };
        return { genre: "pret", valeur: resultat.valeur, provenance: courant.provenance };
      } catch { return { genre: "refus" }; }
    },
  };
}
