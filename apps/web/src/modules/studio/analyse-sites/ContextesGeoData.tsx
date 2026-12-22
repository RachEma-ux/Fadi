/**
 * T12-5 · Studio 05, onglet Données → « Contextes GeoData ». Les jeux préparés dans GeoData sont pliés par défaut ;
 * chaque ouverture recompte l'état des couches sur le serveur. « Importer » demande les seules couches prêtes : le serveur
 * les recompte, et refuse tout (409) si une seule ne l'est plus, avec l'état courant. L'import reste dans la mémoire de
 * l'onglet, avec la provenance de chaque couche. Client API partagé seulement ; aucun import du module GeoData.
 */
import { useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "../../../lib/api";
import { IconeAnalyse } from "../etudes/IconeAnalyse";
import {
  API_JEUX_CONTEXTE, couchesPretes, ligneCouche, lireEtatJeu, lireImport, lireJeux, provenance, sommaireJeu, texteAttribution, texteImporter,
  texteRefusImport, type EtatJeu, type ImportJeu, type JeuListe,
} from "./contextes-geodata";

type Lecture<T> = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; valeur: T };

/** Avertissement de l'import (coordinateur, 22.12.2026) : l'import n'est pas encore retenu par l'étude (plan T12-5b). */
export const IMPORT_DE_SESSION = "Importé pour cette session, non enregistré dans l'étude : il disparaît au rechargement de la page.";

const ICONES_ETAT = { prete: "check", depassement: "alert-triangle", "non-evaluee": "circle-dashed" } as const;

/** Une carte de jeu, pliée ; son état n'est demandé qu'à l'ouverture. Rendu pur, testé sans DOM. */
export function CarteJeu({ jeu, etat, ouvert, enCours, annonce, importe, basculer, importer, relire }: {
  jeu: JeuListe;
  etat: Lecture<EtatJeu> | null;
  ouvert: boolean;
  enCours: boolean;
  annonce: string | null;
  importe: ImportJeu | null;
  basculer: (ouvert: boolean) => void;
  importer: () => void;
  relire: () => void;
}) {
  const e = etat?.etat === "prete" ? etat.valeur : null;
  const pretes = e ? couchesPretes(e).length : 0;
  const attribution = e ? texteAttribution(e) : null;
  return (
    <article aria-label={`Jeu de contexte « ${jeu.nom} »`} className="as-contexte-jeu">
      <details open={ouvert} onToggle={(ev) => basculer(ev.currentTarget.open)}>
        <summary>
          <strong translate="no">{jeu.nom}</strong> <span>{sommaireJeu(jeu, e)}</span>
        </summary>
        {etat?.etat === "chargement" && <p role="status">Recompte des couches…</p>}
        {etat?.etat === "erreur" && (
          <p><span role="alert">État du jeu illisible.</span>{" "}
            <button type="button" onClick={relire}><IconeAnalyse nom="refresh" taille={18} />Recompter</button>
          </p>
        )}
        {e && (
          <>
            <ul className="as-contexte-couches">
              {e.couches.map((c) => (
                <li key={c.coucheId} data-etat={c.etat.etat}>
                  <IconeAnalyse nom={ICONES_ETAT[c.etat.etat]} taille={18} />{ligneCouche(c)}
                </li>
              ))}
            </ul>
            {attribution && <p>{attribution}</p>}
            <p>
              <button type="button" className="as-primary" disabled={pretes === 0 || enCours} onClick={importer}>
                <IconeAnalyse nom="file-import" taille={18} />{texteImporter(pretes)}
              </button>{" "}
              <button type="button" disabled={enCours} onClick={relire}><IconeAnalyse nom="refresh" taille={18} />Recompter</button>
            </p>
          </>
        )}
        <p role="status" aria-live="polite">{annonce ?? ""}</p>
        {importe && (
          <section aria-label="Couches importées">
            <h4>Importé le {new Date(importe.lueLe).toLocaleString()} · révision {importe.jeu.revision}</h4>
            <p className="as-contexte-session"><IconeAnalyse nom="info-circle" taille={18} />{IMPORT_DE_SESSION}</p>
            <ul>
              {importe.couches.map((c) => (
                <li key={c.coucheId}>{provenance(c)}{c.attribution && <> · <span translate="no">{c.attribution}</span></>}</li>
              ))}
            </ul>
          </section>
        )}
      </details>
    </article>
  );
}

export function ContextesGeoData() {
  const [liste, definirListe] = useState<Lecture<JeuListe[]>>({ etat: "chargement" });
  const [essai, definirEssai] = useState(0);
  const [ouverts, definirOuverts] = useState<ReadonlySet<string>>(new Set());
  const [etats, definirEtats] = useState<Readonly<Record<string, Lecture<EtatJeu>>>>({});
  const [annonces, definirAnnonces] = useState<Readonly<Record<string, string>>>({});
  const [imports, definirImports] = useState<Readonly<Record<string, ImportJeu>>>({});
  const [enCours, definirEnCours] = useState<string | null>(null);
  const controleurs = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const c = new AbortController();
    definirListe({ etat: "chargement" });
    void apiRequest<unknown>(API_JEUX_CONTEXTE, { cache: "no-store", signal: c.signal }).then((r) => {
      const jeux = lireJeux(r);
      if (!c.signal.aborted) definirListe(jeux ? { etat: "prete", valeur: jeux } : { etat: "erreur" });
    }).catch(() => { if (!c.signal.aborted) definirListe({ etat: "erreur" }); });
    return () => c.abort();
  }, [essai]);

  useEffect(() => () => { for (const c of controleurs.current.values()) c.abort(); }, []);

  const recompter = (id: string) => {
    controleurs.current.get(id)?.abort();
    const c = new AbortController();
    controleurs.current.set(id, c);
    definirEtats((avant) => ({ ...avant, [id]: { etat: "chargement" } }));
    void apiRequest<unknown>(`${API_JEUX_CONTEXTE}/${encodeURIComponent(id)}/etat`, { cache: "no-store", signal: c.signal }).then((r) => {
      const e = lireEtatJeu(r);
      if (!c.signal.aborted) definirEtats((avant) => ({ ...avant, [id]: e ? { etat: "prete", valeur: e } : { etat: "erreur" } }));
    }).catch(() => { if (!c.signal.aborted) definirEtats((avant) => ({ ...avant, [id]: { etat: "erreur" } })); });
  };

  const basculer = (id: string, ouvert: boolean) => {
    definirOuverts((avant) => {
      const s = new Set(avant);
      if (ouvert) s.add(id); else s.delete(id);
      return s;
    });
    if (ouvert) recompter(id);
    else controleurs.current.get(id)?.abort();
  };

  const importer = (j: JeuListe) => {
    const e = etats[j.id];
    if (e?.etat !== "prete") return;
    const pretes = couchesPretes(e.valeur);
    if (pretes.length === 0) return;
    definirEnCours(j.id);
    definirAnnonces((a) => ({ ...a, [j.id]: "Import en cours : le serveur recompte chaque couche…" }));
    void apiRequest<unknown>(`${API_JEUX_CONTEXTE}/${encodeURIComponent(j.id)}/import`, {
      method: "POST", cache: "no-store",
      body: JSON.stringify({ revisionAttendue: e.valeur.revision, couches: pretes.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId })) }),
    }).then((r) => {
      const lu = lireImport(r);
      if (!lu) throw new Error("import illisible");
      definirImports((a) => ({ ...a, [j.id]: lu }));
      const n = lu.couches.reduce((s, c) => s + c.objets.length, 0);
      definirAnnonces((a) => ({ ...a, [j.id]: `Import terminé : ${lu.couches.length === 1 ? "1 couche" : `${lu.couches.length} couches`}, ${n === 1 ? "1 objet" : `${n} objets`}, avec leur provenance.` }));
    }).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 409) {
        const corps = (err.body ?? {}) as Record<string, unknown>;
        const courant = lireEtatJeu(corps);
        const ids = Array.isArray(corps["coucheIds"]) ? corps["coucheIds"].filter((x): x is string => typeof x === "string") : [];
        definirAnnonces((a) => ({ ...a, [j.id]: texteRefusImport(err.code, ids, courant) }));
        if (courant) definirEtats((avant) => ({ ...avant, [j.id]: { etat: "prete", valeur: courant } }));
        else recompter(j.id);
        if (err.code === "revision_conflict") definirEssai((n) => n + 1);
        return;
      }
      definirAnnonces((a) => ({ ...a, [j.id]: err instanceof ApiError && err.status === 404 ? "Ce jeu n'existe plus dans GeoData : rien n'a été importé."
        : "Import impossible pour le moment : rien n'a été importé." }));
    }).finally(() => definirEnCours(null));
  };

  return (
    <section aria-labelledby="as-contextes-geodata" className="as-contextes-geodata">
      <h2 id="as-contextes-geodata"><IconeAnalyse nom="file-import" taille={22} /> Contextes GeoData</h2>
      <p>Jeux de contexte préparés dans GeoData (onglet Cartes). Seules les couches prêtes sont importées, avec leur provenance.</p>
      {liste.etat === "chargement" && <p role="status">Chargement…</p>}
      {liste.etat === "erreur" && (
        <p><span role="alert">Jeux de contexte illisibles.</span>{" "}
          <button type="button" onClick={() => definirEssai((n) => n + 1)}><IconeAnalyse nom="reload" taille={18} />Réessayer</button>
        </p>
      )}
      {liste.etat === "prete" && liste.valeur.length === 0 && <p>Aucun jeu de contexte : préparez-en un dans GeoData, onglet Cartes, rubrique « Mettre à disposition ».</p>}
      {liste.etat === "prete" && liste.valeur.map((j) => (
        <CarteJeu key={j.id} jeu={j} etat={etats[j.id] ?? null} ouvert={ouverts.has(j.id)} enCours={enCours === j.id}
          annonce={annonces[j.id] ?? null} importe={imports[j.id] ?? null}
          basculer={(o) => basculer(j.id, o)} importer={() => importer(j)} relire={() => recompter(j.id)} />
      ))}
    </section>
  );
}
