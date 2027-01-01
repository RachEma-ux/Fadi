import { useState } from "react";
import { pointGeographique, type PointGeographique } from "@parcours/geodata-model";
import { cleReglageGarde } from "../../../lib/saisie-gardee";
import { useBrouillonGarde } from "../../../lib/use-saisie-gardee";
import { traceDepuisCoordonnees } from "../etat/outils-ops";
import { lireCercleSaisi, type FormeCercle } from "../etat/zone-cercle";
import { IconeTabler } from "./IconeTabler";
import { SectionEtudes, type Pliage } from "./SectionEtudes";

const FORMES = [["rectangle", "rectangle", "Rectangle"], ["cercle", "circle", "Cercle"], ["polygone", "pentagon", "Polygone"]] as const;
type Forme = (typeof FORMES)[number][0];
const BORNES = [["lonMin", "Longitude minimale"], ["latMin", "Latitude minimale"], ["lonMax", "Longitude maximale"], ["latMax", "Latitude maximale"]] as const;

const BORNES_VIDES = { lonMin: "", latMin: "", lonMax: "", latMax: "" };
const CERCLE_VIDE = { lon: "", lat: "", rayon: "", ecart: "" };

/** Zone d'étude saisie au clavier : rectangle, cercle ou polygone. Toute valeur vient de la personne, aucune n'est proposée. */
export function ZoneParCoordonnees(p: {
  nom: string; onNom(nom: string): void; enCours: boolean; centreCarte: PointGeographique | null;
  onPolygone(geometrie: { type: "Polygon"; coordinates: number[][][] }): void;
  onCercle(forme: FormeCercle): void;
  onErreur(message: string): void;
  pliage: Pliage;
}) {
  const [forme, choisir] = useState<Forme>("rectangle");
  // Les coordonnées tapées reviennent quand on rouvre le panneau.
  const [bbox, setBbox] = useBrouillonGarde(cleReglageGarde("geodata", "zone", "bornes"), BORNES_VIDES);
  const [cercle, setCercle] = useBrouillonGarde(cleReglageGarde("geodata", "zone", "cercle"), CERCLE_VIDE);
  const [points, setPoints] = useBrouillonGarde(cleReglageGarde("geodata", "zone", "points"), "");
  const envoyer = () => {
    if (forme === "cercle") {
      const lu = lireCercleSaisi(cercle);
      return "erreur" in lu ? p.onErreur(lu.erreur) : p.onCercle(lu.forme);
    }
    if (forme === "polygone") {
      const lu = traceDepuisCoordonnees("zone", points);
      return "erreur" in lu ? p.onErreur(lu.erreur) : p.onPolygone({ type: "Polygon", coordinates: [[...lu.trace.sommets, lu.trace.sommets[0]!]] });
    }
    const [a, b, c, d] = BORNES.map(([k]) => Number(bbox[k].replace(",", "."))) as [number, number, number, number];
    if (![a, b, c, d].every((x) => Number.isFinite(x)) || a >= c || b >= d || !pointGeographique(a, b) || !pointGeographique(c, d)) return p.onErreur("Longitudes −180 à 180 et latitudes −90 à 90, minimum inférieur au maximum.");
    p.onPolygone({ type: "Polygon", coordinates: [[[a, b], [c, b], [c, d], [a, d], [a, b]]] });
  };
  const champ = (cle: keyof typeof cercle, libelle: string) => <label className="gd-champ">{libelle}
    <input inputMode="decimal" value={cercle[cle]} onChange={(e) => setCercle({ ...cercle, [cle]: e.target.value })} required data-gd-cercle={cle} /></label>;
  return (
    <SectionEtudes cle="coordonnees" marque="data-gd-zone-par-coordonnees" icone="square-rounded" titre="Zone par coordonnées" pliage={p.pliage}
      resume={[...Object.values(bbox), ...Object.values(cercle), points].some((x) => x.trim()) ? "Saisie en cours" : "Rectangle, cercle ou polygone"}>
      <form onSubmit={(e) => { e.preventDefault(); envoyer(); }}>
        <div className="gd-actions gd-formes-zone" role="group" aria-label="Forme de la zone">
          {FORMES.map(([f, icone, libelle]) => <button key={f} type="button" aria-pressed={forme === f} onClick={() => choisir(f)} data-gd-forme-zone={f}><IconeTabler nom={icone} /> {libelle}</button>)}
        </div>
        <p className="gd-discret">{forme === "polygone" ? "WGS 84, en degrés décimaux : un point par ligne, longitude puis latitude." : "WGS 84, en degrés décimaux."}</p>
        {forme === "rectangle" && BORNES.map(([k, libelle]) => <label key={k} className="gd-champ">{libelle}<input inputMode="decimal" value={bbox[k]} onChange={(e) => setBbox({ ...bbox, [k]: e.target.value })} required /></label>)}
        {forme === "cercle" && <>
          {champ("lon", "Longitude du centre")}
          {champ("lat", "Latitude du centre")}
          <button type="button" disabled={!p.centreCarte} data-gd-cercle-centre
            onClick={() => { if (p.centreCarte) setCercle({ ...cercle, lon: String(p.centreCarte.lon), lat: String(p.centreCarte.lat) }); }}>Prendre le centre de la carte</button>
          {champ("rayon", "Rayon (m)")}
          {champ("ecart", "Écart admis entre le cercle et son contour (m)")}
        </>}
        {forme === "polygone" && <label className="gd-champ">Points<textarea rows={4} value={points} onChange={(e) => setPoints(e.target.value)} required data-gd-polygone-points /></label>}
        <label className="gd-champ">Nom<input value={p.nom} onChange={(e) => p.onNom(e.target.value)} maxLength={120} /></label>
        <button type="submit" disabled={p.enCours}><IconeTabler nom={FORMES.find(([f]) => f === forme)![1]} /> Créer la zone</button>
      </form>
    </SectionEtudes>
  );
}
