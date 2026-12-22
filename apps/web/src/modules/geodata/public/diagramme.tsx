// Entrée publique de GeoData (D6, ASP-L13 et GDE-L12b) : rendu d'un diagramme
// publié, en lecture seule, à partir de sa référence d'étude. C'est le seul
// point de GeoData que le Studio peut importer (scripts/frontieres.json,
// web.interfacesPubliques). Aucune édition, aucun export, aucun texte propre :
// l'appelant affiche lui-même l'état et le motif d'indisponibilité.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { COMPOSITION_INITIALE, resoudreDessinPlan, type AnnotationPlan, type Composition, type DefinitionDiagramme, type FeuillePlan, type ModeCadreDiagramme } from "@parcours/geodata-model";
import { appeler } from "../client";
import { lireDiagramme, type LectureDiagramme } from "../etat/diagramme";
import { legendesEffectives } from "../etat/legende-effective";
import type { Etat, Trace } from "../etat/revisions-diagramme";
import { LegendeAnnotations, useAnnotations } from "../panneaux/AnnotationsPlan";
import { PanneauLegende } from "../panneaux/consultation";
import { LegendeRelief, usePlan } from "../panneaux/MiseEnPage";
import { DessinDiagramme } from "../panneaux/DessinDiagramme";

/** Même forme que ReferenceDiagrammeEtude (domain-model) et referenceDiagramme (API). */
export type ReferenceDiagrammePublique = {
  format: "geospatial-diagram/1"; id: string; revision: number;
  zone: { id: string; revision: number }; empreinte: string;
};
/** Motifs rendus par POST /diagrammes/relecture, plus « indisponible » pour une panne de lecture. */
export type MotifDiagrammeIndisponible = "absent" | "non_publie" | "empreinte_divergente" | "zone_divergente"
  | "actualisation_requise" | "preuve_alteree" | "feuille_indisponible" | "indisponible";
export type EtatApercuDiagramme =
  | { etat: "lecture" }
  | { etat: "disponible"; nom: string }
  | { etat: "indisponible"; motif: MotifDiagrammeIndisponible };

type Diagramme = {
  id: string; revision: number; nom: string; zoneId: string; revisionZone: number;
  carte: Composition; traces: Trace[]; mode: ModeCadreDiagramme;
  feuille?: FeuillePlan; annotations?: AnnotationPlan[]; definition?: DefinitionDiagramme;
};
type Relecture =
  | { etat: "disponible"; reference: ReferenceDiagrammePublique; diagramme: Diagramme }
  | { etat: "indisponible"; motif: MotifDiagrammeIndisponible };
type Lu = { cle: string; diagramme: Diagramme; lecture: LectureDiagramme } | { cle: string; motif: MotifDiagrammeIndisponible };

const rien = () => {};
const VIDE: Etat = { carte: COMPOSITION_INITIALE, traces: [], mode: "rectangle" };

/**
 * Relit la référence à chaque affichage (zone, droits, preuve, feuille) et dessine le diagramme en plan.
 * `legende` (GDE-L12b), facultatif : l'appelant reçoit la légende de GeoData et son nombre d'entrées, et la place
 * lui-même (par exemple dans une section pliée). Sans lui, rien ne change.
 */
export function ApercuDiagramme({ reference, surEtat, legende }: {
  reference: ReferenceDiagrammePublique; surEtat?: (etat: EtatApercuDiagramme) => void;
  legende?: (contenu: ReactNode, entrees: number) => ReactNode;
}) {
  const cle = JSON.stringify([reference.id, reference.revision, reference.zone.id, reference.zone.revision, reference.empreinte]);
  const [lu, recevoir] = useState<Lu>();
  useEffect(() => {
    let actif = true;
    void (async (): Promise<Lu> => {
      try {
        const r = await appeler<Relecture>("/diagrammes/relecture", { method: "POST", body: JSON.stringify(reference) });
        if (r.etat !== "disponible") return { cle, motif: r.motif };
        const d = r.diagramme;
        return { cle, diagramme: d, lecture: await lireDiagramme({ id: d.zoneId, revision: d.revisionZone }, d.carte) };
      } catch {
        return { cle, motif: "indisponible" };
      }
    })().then(resultat => { if (actif) recevoir(resultat); });
    return () => { actif = false; };
    // La clé couvre toute la référence : un nouvel objet de même contenu ne relance pas la lecture.
  }, [cle]);
  const courant = lu?.cle === cle ? lu : undefined;
  const diagramme = courant && "diagramme" in courant ? courant.diagramme : undefined;
  const lecture = courant && "lecture" in courant ? courant.lecture : undefined;
  const dessinable = lecture?.plan && !lecture.erreur ? lecture : undefined;
  const etat = useMemo<Etat | undefined>(() => diagramme && {
    carte: diagramme.carte, traces: diagramme.traces, mode: diagramme.mode,
    ...(diagramme.feuille ? { feuille: diagramme.feuille } : {}),
    ...(diagramme.annotations ? { annotations: diagramme.annotations } : {}),
    ...(diagramme.definition ? { definition: diagramme.definition } : {}),
  }, [diagramme]);
  // Repères en lecture seule : ni catalogue, ni déplacement, ni modification.
  const notes = useAnnotations(dessinable, etat ?? VIDE, false, true, rien, rien);
  const plan = usePlan(dessinable, etat?.feuille, false, etat?.carte ?? VIDE.carte);
  const dessin = plan.primitives && etat ? resoudreDessinPlan(plan.primitives, etat.carte.couches, etat.traces) : undefined;
  const motif: MotifDiagrammeIndisponible | undefined = courant && "motif" in courant ? courant.motif
    : lecture && !dessinable ? "indisponible"
    : etat?.feuille && dessinable && !plan.attente && !dessin ? "feuille_indisponible" : undefined;
  const pret = !!(etat && dessinable && (!etat.feuille || dessin));
  const signal: EtatApercuDiagramme = motif ? { etat: "indisponible", motif }
    : pret && diagramme ? { etat: "disponible", nom: diagramme.nom } : { etat: "lecture" };
  const signalCle = JSON.stringify(signal);
  useEffect(() => { surEtat?.(signal); }, [signalCle]);
  if (motif || !pret || !etat || !dessinable) {
    return <figure data-gd-diagramme-public={signal.etat} aria-busy={signal.etat === "lecture"} />;
  }
  const terrain = dessin?.relief ? plan.terrain : undefined;
  const legendes = legende ? legendesEffectives(etat.carte, dessinable.colorations, dessinable.categories, dessinable.couches) : [];
  const entrees = legendes.length + notes.visibles.length + (terrain ? 1 : 0);
  return <div data-gd-diagramme-public="disponible" data-gd-diagramme-id={reference.id} data-gd-diagramme-revision={reference.revision}>
    <DessinDiagramme notes={notes} lu={dessinable} mode={etat.mode} refuser={rien} terrain={terrain}
      etat={dessin ? { ...etat, carte: { ...etat.carte, couches: dessin.couches }, traces: [...dessin.traces] } : etat} />
    {legende?.(<div data-gd-diagramme-legende="">
      {!!notes.visibles.length && <LegendeAnnotations outils={notes} />}
      {!!legendes.length && <PanneauLegende couches={dessinable.couches} legendes={legendes} onRetour={rien} />}
      {terrain && <LegendeRelief terrain={terrain} />}
    </div>, entrees)}
  </div>;
}
