import { useEffect, useRef, useState } from "react";
import type { Composition } from "@parcours/geodata-model";
import type { MoteurCarte } from "../carte/moteur";
import { ABSENTE, REFUS, type DiagrammeLu } from "../etat/diagramme";

/** Réutilise le moteur de la carte sur fond neutre. Aucun accès aux couches masquées. */
export function FondDiagramme({ terrain, lu, composition, refuser }: {
  terrain: import("./MiseEnPage").Relief | undefined; lu: DiagrammeLu; composition: Composition; refuser: (motif: string) => void;
}) {
  const support = useRef<HTMLDivElement>(null);
  const [moteur, definir] = useState<MoteurCarte | null>(null);
  useEffect(() => {
    const element = support.current!;
    let courant = true;
    let carte: MoteurCarte | undefined;
    const echec = (motif: string) => { if (courant) refuser(motif); };
    void import("../carte/moteur-maplibre").then(({ creerMoteur }) => {
      if (!courant) return;
      carte = creerMoteur(element, composition, {
        surDeplacement() {}, surClic() {}, surTrace() {}, surTraceTermine() {},
        surErreur: echec,
        surEtatTerrain: e => { if(e.indisponibles>0) echec(ABSENTE); },
        surRefusTuiles: (_, statut) => echec(statut === 403 ? REFUS : ABSENTE),
      }, lu.emprise);
      definir(carte);
    }).catch(() => echec("Rendu cartographique indisponible."));
    return () => { courant = false; carte?.detruire(); };
    // Une lecture installe une vue. Les réglages suivants sont appliqués ci-dessous.
  }, [lu, refuser]);
  useEffect(() => {
    if (!moteur) return;
    const couches = composition.couches.filter(k => k.visible);
    moteur.appliquer({ ...composition, couches },
      { id: "neutre", libelle: "Fond neutre", type: "neutre", tuiles: null, attribution: "", export: false, zoomMax: null },
      { valeurs: new Map(), couleursIndicateur: lu.couleursIndicateur, categories: lu.couleurs, rangs: new Map(), rasters: lu.rasters,
        filtres: lu.filtres, selection: null, valeursAffichees: new Map(),
        zones: { type: "FeatureCollection", features: [] },
        // L'attribution est affichée en texte brut dans la légende, hors du masque.
        attributions: [] });
  }, [moteur, composition, lu]);
  useEffect(()=>{
    moteur?.afficherTerrain(terrain ? {
      versionId: terrain.versionId, attribution: terrain.attribution,
      altitude: {visible:true,opacite:1,plage:null},
      pente: {visible:false,opacite:1}, orientation: {visible:false,opacite:1,penteMin:null}, ombrage: {visible:false,opacite:1},
      courbes: {visible:true,equidistance:terrain.equidistance},
      couvertures:null, repere:null, profil:null,
    } : null);
  },[moteur,terrain]);
  return <div ref={support} className="gd-diagramme-fond" aria-hidden="true" />;
}
