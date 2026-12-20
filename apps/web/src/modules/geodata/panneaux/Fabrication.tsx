import { controleCourant, type BilanFabrication } from "../etat/fabrication";
import { IconeTabler } from "./IconeTabler";

const motifs = {
  site: "Site de référence non disponible.",
  droits: "Droits de fabrication non établis.",
  echelle: "Échelle manquante ou invalide.",
  profil: "Profil de fabrication non disponible.",
  raccord: "Contrôles de fabrication non disponibles.",
  contours: "Contours de découpe absents ou invalides.",
  terrain: "Référence de terrain non disponible.",
  couverture: "Couverture de terrain incomplète.",
  controle: "Résultat de fabrication non vérifiable.",
  plateau: "Dimensions supérieures au plateau.",
  epaisseurs: "Épaisseurs non validées.",
};
const nombre = (n: number) => String(n).replace(".", ",");
const dimensions = (d: readonly number[]) => d.map(nombre).join(" x ") + " mm";

function Rubrique({ bilan, mode }: { bilan: BilanFabrication | null; mode: "laser" | "impression" }) {
  const controle = controleCourant(bilan, mode);
  const laser = mode === "laser";
  const plateau = bilan?.plateauMm;
  return (
    <section>
      <h4 className="gd-case"><IconeTabler nom={laser ? "scissors" : "cube"} />{laser ? "Découpe laser" : "Impression 3D"}</h4>
      {!controle.ok ? <p className="gd-case" role="status"><IconeTabler nom="alert-circle" />
        <span><strong>Indisponible</strong>{" "}<span>{motifs[controle.motif]}</span></span></p> :
        <dl>
          <dt className="gd-case"><IconeTabler nom="map-pin" />Site et version</dt>
          <dd>{bilan?.site?.nom ? <span translate="no">{bilan.site.nom}</span> : "non évaluée"}{" "}<span translate="no">{controle.source.versionId}</span></dd>
          <dt className="gd-case"><IconeTabler nom="ruler-measure" />Échelle</dt>
          <dd>{`1 / ${nombre(controle.echelle)}`}</dd>
          <dt>Emprise au format de sortie</dt><dd>{dimensions(controle.dimensionsMm)}</dd>
          {laser ? <>
            <dt>Contours extérieurs</dt><dd>{controle.contours?.exterieurs ?? "non évaluée"}</dd>
            <dt>Contours intérieurs</dt><dd>{controle.contours?.interieurs ?? "non évaluée"}</dd>
            <dt>Profil de découpe</dt><dd>{bilan?.profil || "non évaluée"}</dd></> : <>
            <dt>Produit de terrain</dt><dd>{bilan?.produit ?? "non évaluée"}</dd>
            <dt>Référence verticale</dt><dd>{bilan?.systemeVertical || "non évaluée"}</dd>
            <dt>Plateau</dt><dd>{plateau?.length === 3 && Array.from(plateau).every(x => Number.isFinite(x) && x > 0)
              ? dimensions(plateau) : "non évaluée"}</dd>
            <dt>Épaisseurs</dt><dd>Contrôle réussi</dd>
          </>}
          <dt className="gd-case"><IconeTabler nom="license" />Sources et droits</dt><dd>Contrôle réussi</dd>
        </dl>}
    </section>
  );
}

export function Fabrication({ bilan }: { bilan: BilanFabrication | null }) {
  return (
    <details className="gd-formulaire gd-qualification gd-fabrication" data-gd-fabrication>
      <summary><IconeTabler nom="tools" /> Fabrication numérique</summary>
      <Rubrique bilan={bilan} mode="laser" />
      <Rubrique bilan={bilan} mode="impression" />
    </details>
  );
}
