import { verifierRecuProfil, versionDuProfil } from "@parcours/geodata-model";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { apiRequest } from "../../../lib/api";
import { lireTransect, qualifierProfilTerrain, type ProfilTerrainRecu } from "./contexte-terrain";
import { MESSAGES_TERRAIN as M } from "./messages-terrain";

const coordonnees = [
  { nom: "lonA", libelle: M.longitudeDebut, min: -180, max: 180 },
  { nom: "latA", libelle: M.latitudeDebut, min: -90, max: 90 },
  { nom: "lonB", libelle: M.longitudeFin, min: -180, max: 180 },
  { nom: "latB", libelle: M.latitudeFin, min: -90, max: 90 },
] as const;

function datum(source: ProfilTerrainRecu["sources"][number] | null) {
  const verticale = source?.referenceVerticale;
  return verticale?.statut === "declaree"
    ? [verticale.libelle, verticale.code].filter(Boolean).join(" / ")
    : M.nonRenseigne;
}

export function ProfilTerrain() {
  const [profil, setProfil] = useState<ReturnType<typeof qualifierProfilTerrain> | null>(null);
  const [erreur, setErreur] = useState("");
  const [charge, setCharge] = useState(false);
  const action = useRef<AbortController | null>(null);

  useLayoutEffect(() => () => action.current?.abort(), []);

  async function demander(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action.current) return;
    const donnees = lireTransect(new FormData(event.currentTarget));
    if (!donnees) {
      setErreur(M.transectInvalide);
      return;
    }
    const controleur = new AbortController();
    action.current = controleur;
    setErreur("");
    setProfil(null);
    setCharge(true);
    try {
      const [[x,y],[u,v]] = donnees.ligne;
      const parametres = new URLSearchParams({ produit: "MNT", ouest: String(Math.min(x,u)), sud: String(Math.min(y,v)),
        est: String(Math.max(x,u)), nord: String(Math.max(y,v)) });
      const { jeux } = await apiRequest<{ jeux: { versionId: string; empreinte?: string | null; pas: { metres: number } }[] }>(
        "/geodata/api/terrain/jeux?" + parametres, { cache: "no-store", signal: controleur.signal });
      const jeu = jeux.filter(j => j.empreinte).sort((a,b) => a.pas.metres-b.pas.metres || a.versionId.localeCompare(b.versionId))[0];
      // Sans version locale empreinte (fond mondial lu à la demande), la lecture reste possible, sans reçu.
      const version = jeu ? versionDuProfil(jeu) : null;
      const lecture = await apiRequest<ProfilTerrainRecu>("/geodata/api/terrain/profil", {
        method: "POST", cache: "no-store", signal: controleur.signal,
        body: JSON.stringify({ ...donnees, produit: "MNT", ...version }),
      });
      if (version) verifierRecuProfil(lecture, version, "MNT");
      if (!controleur.signal.aborted) setProfil(qualifierProfilTerrain(lecture));
    } catch {
      if (!controleur.signal.aborted) setErreur(M.profilIndisponible);
    } finally {
      if (action.current === controleur) {
        action.current = null;
        if (!controleur.signal.aborted) setCharge(false);
      }
    }
  }

  return (
    <article>
      <h3>{M.profil}</h3>
      <form onSubmit={demander}>
        <fieldset className="as-profile-inputs" disabled={charge}>
          <legend>{M.wgs84}</legend>
          {coordonnees.map(info => (
            <label key={info.nom}>
              {info.libelle}
              <input name={info.nom} type="number" required min={info.min} max={info.max} step="any" />
            </label>
          ))}
          <label>{M.pas}
            <input name="pas" type="number" required min={0.05} max={10_000} step="any" defaultValue={10} />
          </label>
          <button type="submit">{M.lireProfil}</button>
        </fieldset>
      </form>
      {charge && <p role="status">{M.chargement}</p>}
      {erreur && <p role="alert">{erreur}</p>}
      {profil && (
        <>
          <p>{profil.chainage}</p>
          {profil.sources.length === 0 && <p>{M.nonEvalue}</p>}
          {profil.sources.length > 0 && (
            <>
              <h4>{M.sources}</h4>
              <ul>
                {profil.sources.map(source => (
                  <li key={source.versionId}>
                    <span translate="no">{source.titre}</span>{" "}
                    <code>{source.versionId}</code>{" "}
                    <span translate="no">{source.attribution}</span>{" "}
                    {source.etiquette && <small translate="no">{source.etiquette} </small>}
                    {source.pas.metres} m / {datum(source)}
                  </li>
                ))}
              </ul>
            </>
          )}
          {profil.referencesEcartees.length > 0 && (
            <>
              <h4>{M.referencesEcartees}</h4>
              <ul>{profil.referencesEcartees.map((reference, i) => <li key={i}>{reference}</li>)}</ul>
            </>
          )}
          {profil.lacunes.length > 0 && (
            <>
              <h4>{M.lacunes}</h4>
              <ul>{profil.lacunes.map((lacune, i) => <li key={i}>{lacune.debut} m / {lacune.fin} m</li>)}</ul>
            </>
          )}
          {profil.transitions.length > 0 && (
            <>
              <h4>{M.transitions}</h4>
              <ul>
                {profil.transitions.map((transition, i) => (
                  <li key={i}>{transition.chainage} m / {transition.de ?? M.noData} / {transition.vers ?? M.noData}</li>
                ))}
              </ul>
            </>
          )}
          {profil.points.length > 0 && (
            <div className="as-profile-table" role="region" aria-label={M.profil} tabIndex={0}>
              <table>
              <thead>
                <tr>
                  <th scope="col">{M.chainage}</th>
                  <th scope="col">{M.altitude}</th>
                  <th scope="col">{M.pente}</th>
                  <th scope="col">{M.referenceVerticale}</th>
                  <th scope="col">{M.version}</th>
                </tr>
              </thead>
              <tbody>
                {profil.points.map((point, i) => (
                  <tr key={i}>
                    <td>{point.chainage}</td>
                    <td>{point.altitude ?? M.noData} {point.altitude !== null && point.interpolee && <small>{M.interpolee}</small>}</td>
                    <td>{point.pente === null ? M.nonEvalue : point.pente.toFixed(2)}</td>
                    <td>{datum(point.version)}</td>
                    <td>{point.version ? <code>{point.version.versionId}</code> : M.nonRenseigne}</td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </article>
  );
}
