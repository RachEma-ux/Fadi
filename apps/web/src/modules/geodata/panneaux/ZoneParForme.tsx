/**
 * Zone d'étude en cercle ou en rectangle (A04) : centre et dimensions saisis, contour montré sur la carte avant la
 * création. La forme est enregistrée avec la zone, qui garde donc son rayon ou ses côtés. Aucune dimension proposée.
 */
import { aireM2, libelleSurface, validerFormeZone, type FormeZone, type PointGeographique, type ValidationFormeZone } from "@parcours/geodata-model";
import { useEffect, useMemo, useState } from "react";
import { nombreSaisi } from "../etat/selection-mesures";
import { ChevronPli } from "./ChevronPli";

type Contour = Extract<ValidationFormeZone, { ok: true }>["geometrie"];
const VIDE = { lon: "", lat: "", rayon: "", estOuest: "", nordSud: "" };

export function ZoneParForme(p: {
  readonly centreCarte?: PointGeographique | null | undefined;
  readonly enCours: boolean;
  /** Contour à montrer sur la carte, ou rien : section pliée, saisie incomplète ou zone créée. */
  onApercu(contour: Contour | null): void;
  onCentrer(contour: Contour): void;
  /** `true` quand la zone est créée : la saisie se vide. */
  onCreer(forme: FormeZone, nom: string): Promise<boolean>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [type, setType] = useState<FormeZone["type"]>("cercle");
  const [s, setS] = useState(VIDE);
  const [nom, setNom] = useState("");
  const [refus, setRefus] = useState<string | null>(null);
  const lue = useMemo(() => validerFormeZone({
    type, centre: { lon: nombreSaisi(s.lon), lat: nombreSaisi(s.lat) },
    ...(type === "cercle" ? { rayonM: nombreSaisi(s.rayon) } : { estOuestM: nombreSaisi(s.estOuest), nordSudM: nombreSaisi(s.nordSud) }),
  }), [type, s]);
  const contour = ouvert && lue.ok ? lue.geometrie : null;
  const { onApercu } = p;
  useEffect(() => { onApercu(contour); }, [contour, onApercu]);
  useEffect(() => () => onApercu(null), [onApercu]);
  const champ = (libelle: string, cle: keyof typeof VIDE) => <label className="gd-champ">{libelle}
    <input inputMode="decimal" required value={s[cle]} onChange={(e) => { setRefus(null); setS({ ...s, [cle]: e.target.value }); }} data-gd-forme-champ={cle} /></label>;
  return (
    <details className="gd-formulaire gd-zone-forme" data-gd-zone-forme onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary><ChevronPli ouvert={ouvert} /><span>Zone en cercle ou en rectangle</span></summary>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!lue.ok) return setRefus(lue.motif);
        setRefus(null);
        void p.onCreer(lue.forme, nom).then((creee) => { if (creee) { setS(VIDE); setNom(""); } });
      }}>
        <label className="gd-champ">Forme<select value={type} onChange={(e) => { setRefus(null); setType(e.target.value === "rectangle" ? "rectangle" : "cercle"); }} data-gd-forme-type>
          <option value="cercle">Cercle</option><option value="rectangle">Rectangle</option></select></label>
        <p className="gd-discret">Centre en WGS 84, dimensions en mètres.</p>
        {champ("Longitude du centre", "lon")}
        {champ("Latitude du centre", "lat")}
        {type === "cercle" ? champ("Rayon en mètres", "rayon") : <>{champ("Côté est-ouest en mètres", "estOuest")}{champ("Côté nord-sud en mètres", "nordSud")}</>}
        <label className="gd-champ">Nom<input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} data-gd-forme-nom /></label>
        {contour && <p className="gd-mesure" role="status" data-gd-forme-apercu><span>Aperçu sur la carte, non enregistré.</span>{" "}<span>{`Surface indicative : ${libelleSurface(aireM2(contour.coordinates))}`}</span></p>}
        {refus && <p className="gd-alerte" role="alert">{refus}</p>}
        <div className="gd-actions">
          <button type="button" disabled={!p.centreCarte} onClick={() => {
            if (p.centreCarte) { setRefus(null); setS({ ...s, lon: String(p.centreCarte.lon), lat: String(p.centreCarte.lat) }); }
          }} data-gd-forme-centre>Utiliser le centre de la carte</button>
          <button type="button" disabled={!contour} onClick={() => { if (contour) p.onCentrer(contour); }} data-gd-forme-voir>Voir sur la carte</button>
          <button type="submit" disabled={p.enCours} data-gd-forme-creer>Créer la zone</button>
        </div>
      </form>
    </details>
  );
}
