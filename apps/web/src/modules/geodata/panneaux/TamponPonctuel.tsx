import { useState } from "react";
import { libelleSurface, pointGeographique, type PointGeographique } from "@parcours/geodata-model";
import { SectionEtudes, type Pliage } from "./SectionEtudes";
import { tamponAuPoint, type TamponCarte } from "../etat/selection-mesures";

const nombre = (v: string): number => /^[-+]?\d+(?:[.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(",", ".")) : NaN;

export function TamponPonctuel(p: {
  readonly centreCarte?: PointGeographique | null | undefined;
  readonly tampon: TamponCarte | null;
  onTampon(tampon: TamponCarte | null): void;
  readonly pliage: Pliage;
}) {
  const [lon, definirLon] = useState("");
  const [lat, definirLat] = useState("");
  const [rayon, definirRayon] = useState("");
  const [refus, definirRefus] = useState(false);
  return (
    <SectionEtudes cle="tampon" marque="data-gd-tampon" icone="circle-dashed" titre="Tampon ponctuel" pliage={p.pliage}
      resume={p.tampon ? <><span>Surface indicative</span>{": "}{libelleSurface(p.tampon.surfaceM2)}</> : "Aucun aperçu"}>
      <form onSubmit={(e) => {
        e.preventDefault();
        const centre = pointGeographique(nombre(lon), nombre(lat));
        const t = centre ? tamponAuPoint(centre, nombre(rayon)) : null;
        definirRefus(!t);
        p.onTampon(t);
      }}>
        <p className="gd-discret">Aperçu indicatif, non enregistré. WGS 84 et mètres.</p>
        <label className="gd-champ">Longitude<input inputMode="decimal" required value={lon} onChange={(e) => definirLon(e.target.value)} data-gd-tampon-lon /></label>
        <label className="gd-champ">Latitude<input inputMode="decimal" required value={lat} onChange={(e) => definirLat(e.target.value)} data-gd-tampon-lat /></label>
        <label className="gd-champ">Rayon en mètres<input inputMode="decimal" required value={rayon} onChange={(e) => definirRayon(e.target.value)} data-gd-tampon-rayon /></label>
        <div className="gd-actions">
          <button type="button" disabled={!p.centreCarte} onClick={() => {
            if (!p.centreCarte) return;
            definirLon(String(p.centreCarte.lon)); definirLat(String(p.centreCarte.lat));
          }}>Utiliser le centre de la carte</button>
          <button type="submit" data-gd-tampon-calculer>Calculer le tampon</button>
          <button type="button" disabled={!p.tampon} onClick={() => { definirRefus(false); p.onTampon(null); }}>Retirer l’aperçu</button>
        </div>
        {refus && <p className="gd-alerte" role="alert">Tampon non évalué : vérifiez le centre et le rayon.</p>}
        {p.tampon && <p className="gd-mesure" role="status" data-gd-tampon-resultat><span>Surface indicative</span>{": "}{libelleSurface(p.tampon.surfaceM2)}</p>}
      </form>
    </SectionEtudes>
  );
}
