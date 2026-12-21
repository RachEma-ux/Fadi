import { useEffect, useId, useMemo, useState } from "react";
import { COULEUR_ABSENTE, composerFondSvg, projectionFond, type CalqueFond, type Composition, type FondSvg } from "@parcours/geodata-model";
import { api, ErreurGeoData, type FondDiagrammeRecu } from "../client";
import { ABSENTE, ECHEC, REFUS, type DiagrammeLu } from "../etat/diagramme";

/**
 * GDE-L04b · Repli SVG du fond 2D du diagramme quand le navigateur refuse WebGL : MapLibre n'est jamais chargé.
 * Les objets des calques visibles viennent de `GET /diagrammes/fond` (mêmes contrôles que les tuiles) ; leurs couleurs
 * sont celles du contrat déclaratif déjà lu (`lireDiagramme`). Un calque matriciel ou trop chargé n'est pas dessiné et
 * il est déclaré « non évalué » ; le relief n'a pas de repli et il est déclaré lui aussi.
 */
type Lecture = Pick<typeof api, "fondDiagramme">;

/** Couleur résolue d'un objet selon le style du calque ; l'absente est la couleur déclarée des valeurs absentes. */
function couleurs(k: Composition["couches"][number], lu: DiagrammeLu): (code: string) => string {
  const style = k.style;
  if (style.mode === "simple") return () => style.couleur;
  if (style.mode === "categories") { const m = lu.couleurs.get(k.coucheId); return code => m?.get(code) ?? COULEUR_ABSENTE; }
  if (style.mode === "thematique") { const m = lu.couleursIndicateur.get(k.coucheId); return code => m?.get(code) ?? COULEUR_ABSENTE; }
  return () => COULEUR_ABSENTE;
}

/** Texte de l'avis : ce qui est dessiné et ce qui ne l'est pas, segments séparés par « · ». */
export function avisFondSvg(fond: FondSvg | null, relief: boolean): string {
  const segments = ["Rendu simplifié sans WebGL"];
  const dessines = fond?.groupes.map(g => g.titre) ?? [];
  if (dessines.length) segments.push(`Calques dessinés : ${dessines.join(", ")}`);
  const rasters = fond?.nonEvalues.filter(n => n.motif === "raster").map(n => n.titre) ?? [];
  if (rasters.length) segments.push(`Non évalué (raster, aucun pixel) : ${rasters.join(", ")}`);
  const volumes = fond?.nonEvalues.filter(n => n.motif === "volume").map(n => n.titre) ?? [];
  if (volumes.length) segments.push(`Non évalué (trop d'objets) : ${volumes.join(", ")}`);
  const refuses = fond?.nonEvalues.filter(n => n.motif === "refuse").map(n => n.titre) ?? [];
  if (refuses.length) segments.push(`Non évalué (lecture refusée) : ${refuses.join(", ")}`);
  if (relief) segments.push("Relief non évalué");
  return segments.join(" · ");
}

/** Lit et compose le fond ; `null` tant que la lecture n'est pas finie. Un refus passe par `refuser`, comme MapLibre.
 * La lecture ne dépend que de la zone, des couples couche:version visibles et de leurs filtres (appliqués par le
 * serveur avant sa borne d'objets) ; style et opacité recomposent le dessin sans relire. */
export function useFondSvg(lu: DiagrammeLu, composition: Composition, refuser: (motif: string) => void, lire: Lecture = api): FondSvg | null {
  const visibles = composition.couches.filter(k => k.visible);
  const cle = visibles.length ? JSON.stringify(visibles.map(k => ({ coucheId: k.coucheId, versionId: k.versionId, filtre: k.filtre }))) : "";
  const projection = useMemo(() => projectionFond(lu.emprise as [number, number, number, number]), [lu]);
  const [lecture, definir] = useState<{ cle: string; lu: DiagrammeLu; recu: FondDiagrammeRecu | null } | null>(null);
  useEffect(() => {
    let courant = true;
    if (!projection) { refuser("Plan indisponible pour cette géométrie."); return; }
    if (!cle) { definir({ cle, lu, recu: null }); return; }
    const couples = JSON.parse(cle) as { coucheId: string; versionId: string; filtre: Composition["couches"][number]["filtre"] }[];
    lire.fondDiagramme(lu.zone.id, lu.zone.revision, couples).then(recu => { if (courant) definir({ cle, lu, recu }); }).catch((e: unknown) => {
      if (!courant) return;
      if (e instanceof ErreurGeoData && (e.statut === 401 || e.statut === 403)) refuser(REFUS);
      else if (e instanceof ErreurGeoData && (e.statut === 404 || e.statut === 410)) refuser(ABSENTE);
      else refuser(ECHEC);
    });
    return () => { courant = false; };
  }, [lu, cle, projection, refuser, lire]);
  const fond = useMemo(() => {
    if (!projection || !lecture || lecture.cle !== cle || lecture.lu !== lu) return null;
    const calques: CalqueFond[] = [];
    for (const k of visibles) {
      const c = lecture.recu?.calques.find(x => x.coucheId === k.coucheId && x.versionId === k.versionId);
      if (!c) return null;
      const titre = lu.couches.get(k.coucheId)?.titre ?? k.coucheId;
      if (c.etat !== "dessine") { calques.push({ etat: c.etat, coucheId: k.coucheId, titre }); continue; }
      const codes = lu.filtres.get(k.coucheId);
      calques.push({ etat: "dessine", coucheId: k.coucheId, titre, opacite: k.opacite, objets: c.objets, couleur: couleurs(k, lu), admis: codes ? new Set(codes) : null });
    }
    return composerFondSvg(projection, calques);
    // `visibles` est dérivé de `composition` : la composition suffit comme dépendance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projection, lecture, cle, lu, composition]);
  const incomplet = !!lecture && lecture.cle === cle && lecture.lu === lu && !fond && !!cle;
  useEffect(() => { if (incomplet) refuser(ABSENTE); }, [incomplet, refuser]);
  return fond;
}

/** Fond SVG superposé au plan de zone (même carré de 220 unités, même projection). */
export function FondDiagrammeSvg({ fond, avis, nom }: { fond: FondSvg | null; avis: string; nom: string }) {
  const id = useId();
  return <svg className="gd-diagramme-fond" data-gd-fond="svg" viewBox="0 0 220 220" role="img" aria-labelledby={`${id}-t ${id}-d`} aria-busy={fond ? undefined : true}>
    <title id={`${id}-t`}>{`Plan de la zone ${nom}`}</title>
    <desc id={`${id}-d`}>{avis}</desc>
    {fond?.groupes.map(g => <g key={g.id} id={`${id}-${g.id}`} data-gd-calque={g.coucheId} opacity={g.opacite}>
      {g.elements.map((e, i) => e.genre === "point"
        ? <circle key={i} cx={e.x} cy={e.y} r="1.6" fill={e.couleur} stroke="#ffffff" strokeWidth=".4" />
        : e.genre === "ligne"
          ? <path key={i} d={e.d} fill="none" stroke={e.couleur} strokeWidth=".8" />
          : <path key={i} d={e.d} fillRule="evenodd" fill={e.couleur} fillOpacity=".7" stroke={e.couleur} strokeWidth=".3" />)}
    </g>)}
  </svg>;
}
