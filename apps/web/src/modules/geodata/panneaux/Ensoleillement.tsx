import { useState } from "react";
import { formatNombre } from "@parcours/geodata-model";
import { bilanSoleil, type SoleilSite } from "../etat/ensoleillement";
import { IconeTabler } from "./IconeTabler";

const motifs: Record<string, string> = {
  "calcul-absent": "Le calcul solaire et son instant ne sont pas fournis.",
  "lieu-incoherent": "Le lieu ne correspond pas à la lecture.",
  "heure-sautee": "Cette heure locale n’existe pas.",
  "heure-repetee": "Cette heure locale correspond à deux instants.",
  "zone-inconnue": "Le fuseau horaire est inconnu.",
  "decalage-indisponible": "Le décalage horaire est indisponible.",
  "masques-absents": "Aucun masque qualifié pour ce lieu.",
  "masques-invalides": "La géométrie des masques est invalide.",
  "date-invalide": "La date est invalide.",
  "heure-invalide": "L’heure est invalide.",
  "repere-invalide": "Le repère géographique est invalide.",
  "periode-invalide": "La période ne correspond pas au jour lu.",
  "couverture-incomplete": "La couverture de la journée est incomplète.",
  "instant-incoherent": "L’instant ne correspond pas à l’intervalle.",
  "position-incoherente": "La position du soleil est incohérente.",
  "jour-non-verifie": "Aucun échantillon diurne, nuit polaire non vérifiée.",
  "source-absente": "Aucune source radiométrique documentée.",
  "source-non-qualifiee": "La source radiométrique n’est pas qualifiée.",
  "methode-non-validee": "La méthode de mesure n’est pas validée.",
  "mesure-absente": "La mesure ou son unité manque.",
};
const deux = (n: number) => String(n).padStart(2, "0");
function horaire(h: number) {
  const s = Math.round(h * 3600);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(deux).join(":");
}
const date = (a: number, m: number, j: number) => [deux(j), deux(m), a].join("/");
const etats = { visible: "Visible", masque: "Masqué", nuit: "Nuit" };
function InstantDefaut({ instant: i }: { instant: { annee: number; mois: number; jour: number; heure?: number } }) {
  return <strong><span translate="no">{date(i.annee, i.mois, i.jour)}</span>{" "}
    {typeof i.heure === "number" && Number.isFinite(i.heure) && i.heure >= 0 && i.heure <= 24
      ? <span translate="no">{horaire(i.heure)}</span> : <span>Heure indisponible</span>}</strong>;
}
function Manque({ motif }: { motif: string }) {
  return <p className="gd-etat"><IconeTabler nom="alert-circle" /> <span>Non évaluée</span><br />
    <span>{motifs[motif] ?? "Données insuffisantes."}</span></p>;
}

function Table({ lignes }: { lignes: readonly { heure: number; hauteur: number; azimut: number; etat: string }[] }) {
  return <div className="gd-course" tabIndex={0} role="region" aria-label="Course du soleil">
    <table>
      <thead><tr><th>Heure</th><th>Hauteur</th><th>Azimut</th><th>Visibilité</th></tr></thead>
      <tbody>{lignes.map(l => <tr key={l.heure}>
        <td translate="no">{horaire(l.heure)}</td>
        <td translate="no">{formatNombre(l.hauteur, 1)}°</td>
        <td translate="no">{formatNombre(l.azimut, 1)}°</td>
        <td>{l.etat}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

type Props = { lieu: { lon: number; lat: number; libelle: string }; soleil?: SoleilSite };
function Lecture({ lieu, soleil }: Props) {
  const bilan = bilanSoleil(lieu, soleil);
  if (bilan.etat === "non-evaluee") return <Manque motif={bilan.motif} />;
  const { jour, heure, position, courbes, extrait, diagnostics, controle, duree, irradiation, periode, pasMinutes, erreur } = bilan.valeur;
  const h = jour.horloge;
  const lignes = extrait.flatMap(({ heure, position: p }) => p.etat === "evaluee"
    ? [{ heure, ...p.valeur.soleil, etat: "Non évaluée" }] : []);
  const selection = (c: { mois: number; jour: number }) => c.mois === jour.mois && c.jour === jour.jour;
  return <>
    <div className="gd-instant">
      <IconeTabler nom="map-pin" /> <strong translate="no">{lieu.libelle}</strong>
      <p translate="no">{formatNombre(lieu.lat, 6)}°, {formatNombre(lieu.lon, 6)}°, WGS 84</p>
      <IconeTabler nom="calendar" /> <span translate="no">{date(jour.annee, jour.mois, jour.jour)}</span>{" "}
      <IconeTabler nom="clock" /> <span translate="no">{horaire(heure)}</span>{" "}
      {h.mode === "legale" ? <span translate="no">{h.fuseau}</span> : <span>{h.mode === "utc" ? "UTC" : "Heure solaire"}</span>}
    </div>
    <h4><IconeTabler nom="sunrise" /> Course du soleil</h4>
    <p className="gd-discret"><span>Nord vrai depuis l’axe +Y</span>{" "}<span translate="no">{formatNombre(jour.nord, 1)}°</span>
      {Number.isInteger(pasMinutes) && pasMinutes > 0 && pasMinutes <= 1440 && <><br /><span>Pas de la course</span>{" "}<span translate="no">{pasMinutes} min</span></>}
    </p>
    {position.etat === "evaluee" ? <p><span>Hauteur</span>{" "}
      <span translate="no">{formatNombre(position.valeur.soleil.hauteur, 1)}°</span>, <span>Azimut</span>{" "}
      <span translate="no">{formatNombre(position.valeur.soleil.azimut, 1)}°</span></p> : <Manque motif={position.motif} />}
    {!!lignes.length && <Table lignes={lignes} />}
    {extrait.map(e => e.position.etat === "non-evaluee" && <div key={e.heure}>
      <span translate="no">{date(jour.annee, jour.mois, jour.jour)} {horaire(e.heure)}</span>
      <Manque motif={e.position.motif} /></div>)}
    {erreur && !diagnostics.length && <div>
      <InstantDefaut instant={erreur.instant ?? jour} /><Manque motif={erreur.motif} />
    </div>}
    {[...courbes].sort((a, b) => Number(selection(b)) - Number(selection(a))).map(c =>
      <div key={date(jour.annee, c.mois, c.jour)}>
        {c.points.length || (selection(c) && controle) ? <strong translate="no">{date(jour.annee, c.mois, c.jour)}</strong>
          : <InstantDefaut instant={{ annee: jour.annee, mois: c.mois, jour: c.jour }} />}
        {c.points.length ? <Table lignes={c.points.map(p => ({ ...p, etat: p.masque ? etats.masque : etats.visible }))} />
          : selection(c) && controle ? <p>Nuit polaire vérifiée</p> : <Manque motif="jour-non-verifie" />}
      </div>)}
    {diagnostics.map(({ instant: i, motif }) => <div key={date(i.annee, i.mois, i.jour)}>
      <InstantDefaut instant={i} /><Manque motif={motif} />
    </div>)}
    <h4><IconeTabler nom="shadow" /> Visibilité</h4>
    {position.etat === "non-evaluee" ? <Manque motif={position.motif} /> :
      position.valeur.visibilite.etat === "evaluee" ? <p>{etats[position.valeur.visibilite.valeur]}</p>
        : <Manque motif={position.valeur.visibilite.motif} />}
    {jour.masques && <p className="gd-discret"><span>Source des masques</span><br />
      {soleil?.provenanceMasques?.sourceId.trim() && soleil.provenanceMasques.versionId.trim()
        ? <span translate="no">{soleil.provenanceMasques.sourceId}, {soleil.provenanceMasques.versionId}</span>
        : <span>Provenance non fournie</span>}</p>}
    <h4><IconeTabler nom="clock" /> Durée au soleil</h4>
    {duree.etat === "non-evaluee" ? <Manque motif={duree.motif} /> : <>
      <p translate="no">{formatNombre(duree.valeur.minutes, 1)} min</p>
      {controle ? <p><span>Nuit polaire vérifiée</span><br /><span translate="no">{controle.methode}</span></p>
        : <p><span>Estimation au milieu des intervalles, pas maximal</span>{" "}
          <span translate="no">{formatNombre(duree.valeur.pasMaxMinutes!, 1)} min</span></p>}
    </>}
    <h4><IconeTabler nom="solar-panel" /> Irradiation</h4>
    {irradiation.etat === "non-evaluee" ? <Manque motif={irradiation.motif} /> :
      <p translate="no">{irradiation.valeur.valeur} {irradiation.valeur.unite}<br />
        {irradiation.valeur.sourceId}, {irradiation.valeur.versionId}, {irradiation.valeur.methode}</p>}
    {periode && (irradiation.etat === "evaluee" || duree.etat === "evaluee") &&
      <p className="gd-discret" translate="no">{new Date(periode.debutUtc).toISOString()} – {new Date(periode.finUtc).toISOString()}</p>}
  </>;
}

export function Ensoleillement(p: Props) {
  const [ouvert, ouvrir] = useState(false);
  return <details className="gd-site-rubrique gd-soleil" onToggle={e => ouvrir(e.currentTarget.open)}>
    <summary><IconeTabler nom="sun" /> Ensoleillement</summary>
    <div aria-live="polite">{ouvert && <Lecture {...p} />}</div>
  </details>;
}
