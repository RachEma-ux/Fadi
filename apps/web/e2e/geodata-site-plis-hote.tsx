// Hôte de recette hors du produit : volet « Que sait-on d'ici ? » seul, avec des lectures simulées clairement fictives.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { LectureSite, Provenance, Rubrique } from "@parcours/geodata-model";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import { Traducteur } from "../src/lib/i18n/traduire";
import en from "../src/lib/i18n/en.json";
import { VoletSite, type EtatSite } from "../src/modules/geodata/panneaux/VoletSite";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));

const ne = <T,>(motif: "aucune-unite" | "sans-unite" | "aucune-couche-services" | "aucune-couche-raster" | "terrain-indisponible" | "source-a-qualifier"): Rubrique<T> =>
  ({ etat: "non-evaluee", motif, detail: null, provenance: [] });
const source: Provenance = {
  versionId: "v-fictive", libelle: "Version fictive de recette", empreinte: null, sourceId: "s-fictive", titre: "Source fictive", producteur: null,
  periode: null, publieeLe: null, licence: "Licence fictive", attribution: "Attribution fictive", urlSource: null, couvertureDeclaree: null,
  precisionDeclaree: null, qualification: null, droits: null, privee: false,
};
const ev = <T,>(valeur: T): Rubrique<T> => ({ etat: "evaluee", valeur, provenance: [source], nature: "source" });
const entree = { nature: "point", repere: "geographic", crs: "EPSG:4326" } as const;
const vide = (lon: number, lat: number): LectureSite => ({
  entree: { ...entree, point: { lon, lat } }, lueLe: "2026-12-22T11:00:00Z",
  unites: ne("aucune-unite"), indicateurs: ne("sans-unite"), services: ne("aucune-couche-services"), prix: ne("sans-unite"),
  grilles: ne("aucune-couche-raster"), terrain: ne("terrain-indisponible"), parcelle: ne("source-a-qualifier"),
});
// Lecture évaluée : noms et valeurs de recette, aucune donnée réelle.
const remplie = (lon: number, lat: number): LectureSite => ({
  ...vide(lon, lat),
  unites: ev([{ code: "F-03", nom: "Commune fictive", rang: 3, coucheId: "c3", versionId: "v3" }, { code: "F-01", nom: "Région fictive", rang: 1, coucheId: "c1", versionId: "v1" }]),
  indicateurs: ev([{ titre: "Indicateur fictif", unite: null, periode: null, valeur: { valeur: 42, motifAbsence: null } }]),
  services: ev([{ coucheId: "p1", titre: "Points fictifs", nombre: 1000, plusProche: { nom: "Point fictif", distanceM: 85 }, couvertureDeclaree: null },
    { coucheId: "p2", titre: "Points fictifs 2", nombre: 250, plusProche: null, couvertureDeclaree: null }]),
  // Grilles : une valeur, une hors emprise, une cellule sans donnée ; source provisoire (visible section pliée).
  grilles: { etat: "evaluee", nature: "source", provenance: [{ ...source, qualification: { etat: "provisoire" } } as Provenance], valeur: [
    { coucheId: "g1", titre: "Grille fictive", grandeur: "Grandeur fictive", unite: null, valeur: 3, classe: null, motif: null },
    { coucheId: "g2", titre: "Grille fictive 2", grandeur: "Grandeur fictive", unite: null, valeur: null, classe: null, motif: "hors-emprise" },
    { coucheId: "g3", titre: "Grille fictive 3", grandeur: "Grandeur fictive", unite: null, valeur: null, classe: null, motif: "sans-donnee" },
  ] },
  terrain: ev({ altitude: 1234.56, produit: "MNT", titreSource: "Terrain fictif" }),
});

function Hote() {
  const [site, setSite] = useState<EtatSite>({ etat: "ok", lieu: { lon: 1, lat: 2, libelle: "Lieu fictif" }, lecture: vide(1, 2) });
  return (
    <div className="geodata-page" style={{ height: "100vh" }}><aside className="gd-volet gd-ouvert" data-gd-volet-ouvert="site">
      <div className="gd-ligne-titre"><h2>Que sait-on d'ici ?</h2></div>
      <VoletSite site={site} rayonM={500} onLire={(l) => setSite({ etat: "ok", lieu: l, lecture: remplie(l.lon, l.lat) })}
        onCopierReference={async () => "Référence copiée."} />
    </aside></div>
  );
}
createRoot(document.body.appendChild(document.createElement("main"))).render(<Hote />);
