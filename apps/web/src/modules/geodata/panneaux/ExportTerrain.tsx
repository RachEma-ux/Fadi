/**
 * Exporter ce terrain (GWS-409) : altitudes ou courbes de niveau du relief affiché, préparées par le serveur puis
 * téléchargées par le seul demandeur. Section du panneau Terrain, pliée par défaut ; rien n'est lu avant son ouverture.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ErreurGeoData, type ExportTerrainRecu, type FormatExportTerrain, type JeuTerrainRecu } from "../client";
import { heureSuisse } from "../contexte-osm-ops";
import { empriseAExporter, FORMATS_EXPORT_TERRAIN, refusExport, repereFichier, resumeExports, tailleEmprise, tailleFichier, texteEquidistance } from "../export-terrain-ops";
import { empriseGeometrie } from "../terrain-ops";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

type Emprise = readonly [number, number, number, number];
const RELECTURE_MS = 5000;
const message = (e: unknown) => (e instanceof ErreurGeoData || e instanceof Error ? e.message : String(e));

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function LigneExport({ e, onErreur }: { e: ExportTerrainRecu; onErreur(m: string | null): void }) {
  const [occupe, setOccupe] = useState(false);
  const recuperer = async () => {
    setOccupe(true);
    onErreur(null);
    try { telecharger(await api.terrainExportFichier(e.id), e.nomFichier ?? "export"); } catch (x) { onErreur(message(x)); } finally { setOccupe(false); }
  };
  return (
    <li data-gd-export-etat={e.etat}>
      <strong>{FORMATS_EXPORT_TERRAIN[e.format]}</strong>
      <span className="gd-discret"><span translate="no">{e.titre}</span>{" · "}<span>{tailleEmprise(e.emprise)}</span>
        {e.equidistance !== null && <>{" · "}<span>Équidistance</span> <span>{texteEquidistance(e.equidistance)}</span></>}</span>
      <span className="gd-discret"><span>Demandé le</span> <span translate="no">{heureSuisse(e.creeLe)}</span></span>
      {e.etat === "en_attente" && <span role="status">En préparation</span>}
      {e.etat === "pret" && <span><span>Prêt</span>{e.taille !== null && <>{" · "}<span>{tailleFichier(e.taille)}</span></>}{" · "}<span>jusqu'au</span> <span translate="no">{heureSuisse(e.expireLe)}</span> <span>(heure suisse)</span></span>}
      {e.etat === "expire" && <span>Expiré : préparez-le de nouveau.</span>}
      {e.etat === "echec" && <span className="gd-alerte">{e.motif}</span>}
      {e.etat === "pret" && <span className="gd-actions"><button type="button" disabled={occupe} onClick={() => void recuperer()} data-gd-export-telecharger={e.id}><IconeTabler nom="download" /> Télécharger</button></span>}
    </li>
  );
}

export function ExportTerrain({ jeu, equidistances, vue, zoneEtude }: {
  jeu: JeuTerrainRecu | null; equidistances: readonly number[]; vue: Emprise | null; zoneEtude: { nom: string; geometrie: { type: string; coordinates: unknown } } | null;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [format, setFormat] = useState<FormatExportTerrain>("geotiff");
  const [portee, setPortee] = useState<"vue" | "zone">("vue");
  const [choisie, setChoisie] = useState<number | null>(null);
  const [exports, setExports] = useState<ExportTerrainRecu[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const refus = refusExport(jeu);
  const courbes = format !== "geotiff";
  const equidistance = choisie !== null && equidistances.includes(choisie) ? choisie : (equidistances[0] ?? null);
  const parZone = portee === "zone" && zoneEtude !== null;
  const demandee = useMemo(() => (parZone ? empriseGeometrie(zoneEtude!.geometrie) : vue), [parZone, zoneEtude, vue]);
  const repere = jeu && !refus ? repereFichier(format, jeu) : null;
  const cible = jeu && !refus ? empriseAExporter(demandee, jeu, format) : null;

  const lire = useCallback(async () => {
    try { setExports((await api.terrainExports()).exports); setErreurLecture(null); } catch (e) { setErreurLecture(message(e)); }
  }, []);
  useEffect(() => { if (ouvert) void lire(); }, [ouvert, lire]);
  // Relu toutes les cinq secondes tant qu'un export se prépare et que la section est ouverte.
  const enAttente = !!exports?.some((e) => e.etat === "en_attente");
  useEffect(() => {
    if (!ouvert || !enAttente) return;
    const minuterie = setInterval(() => void lire(), RELECTURE_MS);
    return () => clearInterval(minuterie);
  }, [ouvert, enAttente, lire]);

  const preparer = async () => {
    if (!jeu || !cible || !("emprise" in cible)) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await api.demanderExportTerrain({ versionId: jeu.versionId, format, emprise: cible.emprise, ...(courbes && equidistance !== null ? { equidistance } : {}) });
      await lire();
    } catch (e) { setErreur(message(e)); } finally { setEnvoi(false); }
  };

  return (
    <details className="gd-terrain-details" open={ouvert} onToggle={(e) => setOuvert(e.currentTarget.open)} data-gd-export-terrain>
      <SommairePliable titre="Exporter ce terrain" resume={refus ? "Non disponible pour ce relief" : resumeExports(exports)} />
      {refus ? <p className="gd-alerte" role="status" data-gd-export-refus>{refus}</p> : (
        <>
          <label className="gd-champ">Contenu et format
            <select value={format} onChange={(e) => setFormat(e.target.value as FormatExportTerrain)} data-gd-export-format>
              {(Object.keys(FORMATS_EXPORT_TERRAIN) as FormatExportTerrain[]).map((f) => <option key={f} value={f}>{FORMATS_EXPORT_TERRAIN[f]}</option>)}
            </select>
          </label>
          <label className="gd-champ">Emprise à exporter
            <select value={parZone ? "zone" : "vue"} onChange={(e) => setPortee(e.target.value as "vue" | "zone")} data-gd-export-portee>
              <option value="vue">La vue de la carte</option>
              {zoneEtude && <option value="zone">{"Le rectangle autour de la zone d'étude"}</option>}
            </select>
          </label>
          {courbes && (equidistances.length ? (
            <label className="gd-champ">Équidistance
              <select value={equidistance ?? ""} onChange={(e) => setChoisie(Number(e.target.value))} data-gd-export-equidistance>
                {equidistances.map((e) => <option key={e} value={e}>{texteEquidistance(e)}</option>)}
              </select>
            </label>
          ) : <p className="gd-alerte">{"Aucune courbe calculée n'atteint ce seuil : courbes indisponibles pour cette version."}</p>)}
          {cible && "motif" in cible && <p className="gd-alerte" role="status" data-gd-export-motif>{cible.motif}</p>}
          <div className="gd-actions"><button type="button" disabled={envoi || !cible || !("emprise" in cible) || (courbes && equidistance === null)} onClick={() => void preparer()} data-gd-export-preparer><IconeTabler nom="file-export" /> {"Préparer l'export"}</button></div>
          {cible && "emprise" in cible && <p className="gd-discret" data-gd-export-taille>{tailleEmprise(cible.emprise)}</p>}
          {repere && <p className="gd-discret" data-gd-export-repere>{repere}</p>}
          <p className="gd-discret">{"Le fichier porte la source, la version, la référence verticale, la licence et l'attribution. Il reste disponible 24 h, pour vous seul."}</p>
        </>
      )}
      {(erreur ?? erreurLecture) && <p className="gd-alerte" role="alert" data-gd-export-erreur>{erreur ?? erreurLecture}</p>}
      {!!exports?.length && (
        <section aria-label="Mes exports de terrain">
          <h3>Mes exports de terrain</h3>
          <ul className="gd-liste gd-exports-terrain" data-gd-exports-terrain>{exports.map((e) => <LigneExport key={e.id} e={e} onErreur={setErreur} />)}</ul>
        </section>
      )}
    </details>
  );
}
