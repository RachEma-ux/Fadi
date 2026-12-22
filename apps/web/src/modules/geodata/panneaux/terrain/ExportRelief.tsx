import { useEffect, useRef, useState } from "react";
import { heureSuisse } from "../../contexte-osm-ops";
import { nombreSeul } from "../../terrain-ops";
import { api, ErreurGeoData, type ExportTerrainRecu, type FormatExportTerrain, type JeuTerrainRecu, type ZoneRecue } from "../../client";
import { telecharger } from "../../export-png";
import { IconeTabler } from "../IconeTabler";
import { ATTENTES, demandeExport, LIBELLES_FORMAT, lignesExport, lireSuivi, metres, motifErreurExport, motifExport, nomFichierRelief, tailleFichier, TITRES_SUIVI } from "./export-relief-ops";

/** Seul l'identifiant de la demande est gardé dans le navigateur, pour la retrouver après fermeture ; ni zone, ni source. */
const CLE = "geodata.export-relief";
const lire = () => { try { return window.localStorage.getItem(CLE); } catch { return null; } };
const garder = (id: string | null) => { try { if (id) window.localStorage.setItem(CLE, id); else window.localStorage.removeItem(CLE); } catch { /* navigation privée : suivi le temps de la page */ } };

/** B6. Section pliée « Exporter le relief » : informations avant le clic, demande, suivi borné dans le temps, téléchargement. */
export function ExportRelief({ jeu, equidistances, zones, zoneActiveId }: {
  jeu: JeuTerrainRecu; equidistances: readonly number[]; zones: readonly ZoneRecue[]; zoneActiveId: string | null;
}) {
  const possibles = zones.filter(z => z.nature === "zone");
  const [choix, choisir] = useState<string | null>(null);
  const zone = possibles.find(z => z.id === (choix ?? zoneActiveId));
  const [format, formater] = useState<FormatExportTerrain>("geotiff");
  const [pas, espacer] = useState<number | null>(null);
  const equidistance = pas !== null && equidistances.includes(pas) ? pas : equidistances[0] ?? null;

  const [id, suivre] = useState<string | null>(() => (typeof window === "undefined" ? null : lire()));
  const [recu, recevoir] = useState<ExportTerrainRecu | null>(null);
  const [erreur, signaler] = useState<string | null>(null);
  const [envoi, envoyer] = useState(false);
  const [remise, remettre] = useState(false);
  /** Rang de la prochaine lecture ; au-delà de la liste d'attentes, la page ne relit plus d'elle-même. */
  const [tour, avancer] = useState(0);
  const monte = useRef(true);
  useEffect(() => { monte.current = true; return () => { monte.current = false; }; }, []);

  const etat = recu && recu.id === id ? recu : null;
  const suivi = etat ? lireSuivi(etat) : null;
  const enCours = suivi === null || suivi === "attente" || suivi === "preparation";
  const arrete = enCours && tour > ATTENTES.length;
  useEffect(() => {
    if (!id || !enCours || arrete || erreur) return;
    let actif = true;
    const minuterie = setTimeout(() => {
      api.exportTerrain(id).then(e => { if (actif) { recevoir(e); avancer(n => n + 1); } }, (e: unknown) => {
        if (!actif) return;
        // Demande d'un autre compte ou effacée : le navigateur l'oublie.
        if (e instanceof ErreurGeoData && e.statut === 404) garder(null);
        signaler(motifErreurExport(e, "suivi"));
      });
    }, tour === 0 ? 0 : ATTENTES[tour - 1]);
    return () => { actif = false; clearTimeout(minuterie); };
  }, [id, tour, enCours, arrete, erreur]);

  const motif = motifExport(jeu, zone, format, equidistance);
  const oublier = () => { garder(null); suivre(null); recevoir(null); signaler(null); avancer(0); };
  async function demander() {
    const demande = zone && !motif && !envoi ? demandeExport(jeu, zone, format, equidistance) : null;
    if (!demande) return;
    envoyer(true);
    signaler(null);
    try {
      const r = await api.demanderExportTerrain(demande);
      garder(r.id);
      if (monte.current) { recevoir(null); avancer(0); suivre(r.id); }
    } catch (e) {
      if (monte.current) signaler(motifErreurExport(e, "demande"));
    } finally { if (monte.current) envoyer(false); }
  }
  async function remettreFichier(e: ExportTerrainRecu) {
    if (remise) return;
    remettre(true);
    signaler(null);
    try {
      telecharger(await api.fichierExportTerrain(e.id), nomFichierRelief(e.format, e.nomFichier));
    } catch (x) {
      if (monte.current) signaler(motifErreurExport(x, "fichier"));
    } finally { if (monte.current) remettre(false); }
  }
  const taille = etat && tailleFichier(etat.taille);
  const resume = id ? (suivi ? TITRES_SUIVI[suivi] : erreur ? "Demande à vérifier" : "Lecture de la demande") : "Altitude ou courbes de niveau d'une zone";
  return <details className="gd-terrain-details gd-export-relief" data-gd-export-relief={id ? suivi ?? "lecture" : "aucun"}>
    <summary><IconeTabler nom="file-export" /> <span>Exporter le relief</span> <span className="gd-discret">{resume}</span> <IconeTabler nom="chevron-down" /></summary>
    {!id ? <>
      {possibles.length === 0 ? <p className="gd-discret">Aucune zone enregistrée : dessinez-en une dans Études.</p>
        : <label className="gd-champ"><span>Zone à exporter</span>
          <select value={zone?.id ?? ""} onChange={e => choisir(e.target.value)} data-gd-export-relief-zone="">
            <option value="" disabled>Zone à choisir</option>
            {possibles.map(z => <option key={z.id} value={z.id} translate="no">{z.nom}</option>)}
          </select></label>}
      <label className="gd-champ"><span>Contenu du fichier</span>
        <select value={format} onChange={e => formater(e.target.value as FormatExportTerrain)} data-gd-export-relief-format="">
          {(Object.keys(LIBELLES_FORMAT) as FormatExportTerrain[]).map(f => <option key={f} value={f}>{LIBELLES_FORMAT[f]}</option>)}
        </select></label>
      {format !== "geotiff" && equidistance !== null && <label className="gd-champ"><span>Équidistance</span>
        <select value={equidistance} onChange={e => espacer(Number(e.target.value))} data-gd-export-relief-equidistance="">
          {equidistances.map(e => <option key={e} value={e}>{metres(e)}</option>)}
        </select></label>}
      <dl className="gd-terrain-sources" data-gd-export-relief-avant="">
        {lignesExport(jeu, zone).map(l => <div key={l.libelle} className="gd-terrain-ligne-source">
          <dt>{l.libelle}</dt><dd translate={l.libre && !nombreSeul(l.valeur) ? "no" : undefined}>{l.valeur}</dd></div>)}
      </dl>
      <p className="gd-discret">Le fichier couvre le rectangle qui entoure la zone, pas son contour exact. Il reste disponible 24 heures, pour vous seul.</p>
      <p data-gd-export-relief-position=""><IconeTabler nom="map-pin" /> <span>Ce fichier contient la position de la zone.</span></p>
      {motif && <p className="gd-alerte" data-gd-export-relief-motif="">{motif}</p>}
      <button type="button" disabled={!!motif || envoi} aria-busy={envoi} onClick={() => void demander()} data-gd-export-relief-demander="">
        <IconeTabler nom="file-export" /> {envoi ? "Envoi de la demande" : "Demander le fichier"}</button>
    </> : <div role="status">
      <p><strong>{suivi ? TITRES_SUIVI[suivi] : erreur ? "Demande à vérifier" : "Lecture de la demande"}</strong></p>
      {etat && <p>{LIBELLES_FORMAT[etat.format]}</p>}
      {suivi === "attente" && <p>Votre demande est enregistrée, mais le service d'export ne l'a pas encore prise.</p>}
      {arrete && <p className="gd-discret">La page ne vérifie plus d'elle-même. Vous pouvez fermer ce panneau et revenir plus tard.</p>}
      {suivi === "echec" && <p>Le service d'export n'a pas pu préparer ce fichier. Faites une autre demande.</p>}
      {suivi === "expire" && <p>Les 24 heures sont passées. Faites une autre demande.</p>}
      {etat && suivi === "pret" && <>
        {taille && <p>{taille}</p>}
        <p><span>Disponible jusqu'au</span> <time dateTime={etat.expireLe} translate="no">{heureSuisse(etat.expireLe)}</time></p>
      </>}
    </div>}
    {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
    {id && <div className="gd-actions">
      {etat && suivi === "pret" && <button type="button" disabled={remise} aria-busy={remise} onClick={() => void remettreFichier(etat)} data-gd-export-relief-telecharger="">
        <IconeTabler nom="file-download" /> {remise ? "Téléchargement en cours" : "Télécharger"}</button>}
      {(arrete || (erreur && enCours)) && <button type="button" onClick={() => { signaler(null); avancer(0); }} data-gd-export-relief-verifier="">
        <IconeTabler nom="rotate-clockwise" /> Vérifier maintenant</button>}
      <button type="button" onClick={oublier} data-gd-export-relief-autre=""><IconeTabler nom="plus" /> Faire une autre demande</button>
    </div>}
  </details>;
}
