/**
 * Volet « Site » (feuille de route équipe A, PR P13 et P14 ; UX-6, carto C3, donnees-1) : « Que sait-on d'ici ? ». Lit,
 * pour un lieu (fiche ouverte, centre de la carte ou coordonnées saisies), ce que la base sait, rubrique par rubrique :
 * valeur avec sa provenance, ou « non évaluée » avec son motif — jamais zéro. La référence du site (renvoi aux versions
 * lues, aucune valeur) se copie pour être transmise.
 *
 * Nombres écrits à la française (`formatNombre`), hors `translate="no"` : le traducteur les écrit à l'anglaise.
 * Sections pliables (pliées à l'ouverture) : chaque rubrique et « Lire un autre lieu » gardent une ligne de résumé
 * (`resumes-site.ts`) ; une erreur de saisie passe dans le résumé et ouvre la section sur le champ en cause.
 */
import { langueNombres } from "../nombres-affiches";
import { TransmissionK1 } from "./TransmissionK1";
import { heureSuisse } from "../contexte-osm-ops";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ContextePoint, type EtatContextePoint } from "./ContextePoint";
import { PliSite } from "./PliSite";
import { resumeEnsemble, resumeLireLieu, resumesSite, type CleRubrique, type ResumeSite } from "./resumes-site";
import { formatNombre, libelleAbsence, libelleNonEvalue, type LectureSite, type Provenance, type Rubrique } from "@parcours/geodata-model";
import { cleReglageGarde } from "../../../lib/saisie-gardee";
import { useBrouillonGarde } from "../../../lib/use-saisie-gardee";

/** Libellé d'un lieu saisi au clavier : texte de l'interface (traduit), à la différence d'un nom lu en base. */
export const LIBELLE_COORDONNEES = "Coordonnées saisies";

export type EtatSite =
  | { etat: "chargement"; lieu: { lon: number; lat: number; libelle: string } }
  | { etat: "ok"; lieu: { lon: number; lat: number; libelle: string }; lecture: LectureSite };


function LigneProvenance({ p }: { p: readonly Provenance[] }) {
  if (!p.length) return null;
  return (
    <ul className="gd-site-provenance" data-gd-site-provenance>
      {p.map((x) => (
        <li key={x.versionId} className="gd-discret">
          <span>Source :</span> <span translate="no">{`${x.titre} — ${x.libelle} · ${x.attribution}`}</span>
          {x.qualification?.etat === "provisoire" && <>{" · "}<span className="gd-badge gd-badge-alerte">Source provisoire</span></>}
        </li>
      ))}
    </ul>
  );
}

interface Plis { ouvert(id: string): boolean; basculer(id: string): void }

function RubriqueSite<T>({ id, titre, r, resume, plis, rendu }: {
  id: CleRubrique; titre: string; r: Rubrique<T>; resume: ResumeSite; plis: Plis; rendu(v: T): ReactNode;
}) {
  return (
    <PliSite id={id} titre={titre} resume={resume} ouvert={plis.ouvert(id)} basculer={() => plis.basculer(id)} classe="gd-site-rubrique" resumeSiPlie={r.etat !== "evaluee" || id === "terrain"}
      attributs={{ "data-gd-site-rubrique": id, "data-gd-site-etat": r.etat }}>
      {r.etat === "evaluee" ? (
        <>
          {rendu(r.valeur)}
          {r.nature === "calcule" && <p className="gd-discret">Fiabilité : non évaluée (valeur calculée)</p>}
          {!!r.lacunes?.length && (
            <ul className="gd-liste-simple" data-gd-site-lacunes>{r.lacunes.map((l) => (
              <li key={l.coucheId} className="gd-etat"><span>Lecture partielle :</span> <span translate="no">{l.titre ?? l.coucheId}</span>{" — "}<span>{libelleNonEvalue(l.motif)}</span></li>
            ))}</ul>
          )}
        </>
      ) : (
        <p className="gd-etat" data-gd-site-motif={r.motif}><span>{libelleNonEvalue(r.motif)}</span>{r.detail && <>{" — "}<span translate="no">{r.detail}</span></>}</p>
      )}
      <LigneProvenance p={r.provenance} />
    </PliSite>
  );
}

const LIEU_VIDE = { lon: "", lat: "" };
export function VoletSite(p: {
  capacites: readonly string[];
  site: EtatSite | null; rayonM: number;
  onLire(lieu: { lon: number; lat: number; libelle: string }): void;
  /** Copie la référence du site ; rend le message à annoncer. */
  onCopierReference(): Promise<string>;
  /** Sections ouvertes au départ ; aucune sans ce choix. */
  ouvertes?: readonly string[];
}) {
  const [{ lon, lat }, setLieu] = useBrouillonGarde(cleReglageGarde("geodata", "lieu"), LIEU_VIDE);
  const setLon = (v: string) => setLieu((l) => ({ ...l, lon: v })), setLat = (v: string) => setLieu((l) => ({ ...l, lat: v }));
  const [erreur, setErreur] = useState<string | null>(null);
  // Champs en erreur, chacun pour lui : une latitude fausse ne marque pas la longitude.
  const [invalides, setInvalides] = useState<{ lon: boolean; lat: boolean }>({ lon: false, lat: false });
  const [copie, setCopie] = useState<string | null>(null);
  // Sections ouvertes, gardées tant que le volet reste ouvert (une relecture ne les replie pas).
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string>>(() => new Set(p.ouvertes));
  const plis: Plis = {
    ouvert: (id) => ouvertes.has(id),
    basculer: (id) => setOuvertes((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
  };
  // Erreur de saisie : la section s'ouvre et le champ en cause reçoit le focus (saut vers le champ).
  const champLon = useRef<HTMLInputElement>(null);
  const champLat = useRef<HTMLInputElement>(null);
  const [cible, setCible] = useState<{ champ: "lon" | "lat" } | null>(null);
  useEffect(() => {
    if (!cible) return;
    (cible.champ === "lon" ? champLon : champLat).current?.focus();
    setCible(null);
  }, [cible]);
  const [contexte, setContexte] = useState<EtatContextePoint>({ etat: "chargement" });
  const s = p.site;
  const resumes = s?.etat === "ok" ? resumesSite(s.lecture) : null;
  return (
    <div className="gd-site" data-gd-site={s?.etat ?? "vide"}>
      {s && (
        <p className="gd-discret" data-gd-site-lieu>
          <span>Lieu lu :</span> {s.lieu.libelle === LIBELLE_COORDONNEES ? <span data-gd-site-lieu-libelle>{s.lieu.libelle}</span> : <span translate="no" data-gd-site-lieu-libelle>{s.lieu.libelle}</span>}
          {" "}<span translate="no">{`(${s.lieu.lat.toFixed(6)}, ${s.lieu.lon.toFixed(6)}, WGS 84)`}</span>
          {s.etat === "ok" && <>{" · "}<span>lu le</span> <span translate="no">{heureSuisse(s.lecture.lueLe)}</span> <span>(heure suisse)</span></>}
        </p>
      )}
      {!s && <p className="gd-etat">Choisissez un lieu : ouvrez la fiche d'un territoire, centrez la carte, ou saisissez des coordonnées.</p>}
      {s?.etat === "chargement" && <p role="status" className="gd-discret">Lecture de la base…</p>}
      {s?.etat === "ok" && (
        <>
          <p className="gd-site-ensemble" data-gd-site-ensemble>{contexte.etat === "chargement" ? "Lecture de la base…" : resumeEnsemble(s.lecture, contexte.etat === "ok" ? contexte.contexte : null)}</p>
          <RubriqueSite id="unites" titre="Territoires" r={s.lecture.unites} resume={resumes!.unites} plis={plis} rendu={(us) => (
            <ul className="gd-liste-simple">{us.map((u) => <li key={`${u.rang}:${u.code}`}><span translate="no">{u.nom}</span> <span className="gd-discret" translate="no">{`(${u.code})`}</span></li>)}</ul>
          )} />
          <RubriqueSite id="indicateurs" titre="Indicateurs" r={s.lecture.indicateurs} resume={resumes!.indicateurs} plis={plis} rendu={(is) => (
            <dl className="gd-site-valeurs">{is.map((i, k) => (
              <div key={k}><dt translate="no">{`${i.titre}${i.periode ? ` · ${i.periode}` : ""}`}</dt>
                <dd>{i.valeur.valeur === null ? <><span>Valeur absente</span>{" — "}<span>{libelleAbsence(i.valeur.motifAbsence)}</span></> : <><span translate="no" data-gd-site-nombre>{formatNombre(i.valeur.valeur, Math.abs(i.valeur.valeur) >= 100 ? 0 : 2, langueNombres())}</span>{i.unite && <>{" "}<span translate="no">{i.unite}</span></>}</>}</dd></div>
            ))}</dl>
          )} />
          <RubriqueSite id="services" titre={`Équipements à ${formatNombre(p.rayonM, 0)} m`} r={s.lecture.services} resume={resumes!.services} plis={plis} rendu={(ss) => (
            <ul className="gd-liste-simple">{ss.map((x) => (
              <li key={x.coucheId}><strong translate="no">{x.titre}</strong>{" : "}<span translate="no" data-gd-site-nombre>{formatNombre(x.nombre, 0, langueNombres())}</span>
                {x.plusProche && <>{" · "}<span>le plus proche :</span> <span translate="no">{x.plusProche.nom}</span>{" ("}<span translate="no" data-gd-site-nombre>{`${formatNombre(x.plusProche.distanceM, 0, langueNombres())} m`}</span>{")"}</>}
                <br /><span className="gd-discret">Couverture du rayon par la couche : non évaluée</span>{x.couvertureDeclaree && <span className="gd-discret">{" · "}<span>couverture déclarée :</span> <span translate="no">{x.couvertureDeclaree}</span></span>}</li>
            ))}</ul>
          )} />
          <RubriqueSite id="prix" titre="Prix publiés" r={s.lecture.prix} resume={resumes!.prix} plis={plis} rendu={(es) => (
            <ul className="gd-liste-simple">{es.map((e) => <li key={e.versionId}><span translate="no">{`${e.editeur} — ${e.libelle}${e.periode ? ` · ${e.periode}` : ""}`}</span>{e.perimetre && <>{" · "}<span>périmètre :</span> <span translate="no">{`${e.perimetre.nom} (${e.perimetre.code})`}</span></>}</li>)}</ul>
          )} />
          <RubriqueSite id="grilles" titre="Grilles" r={s.lecture.grilles} resume={resumes!.grilles} plis={plis} rendu={(gs) => (
            <dl className="gd-site-valeurs">{gs.map((g) => (
              <div key={g.coucheId} data-gd-site-grille={g.coucheId}><dt translate="no">{`${g.titre} · ${g.grandeur}`}</dt>
                <dd>{g.valeur === null ? <span data-gd-site-motif={g.motif ?? "sans-donnee"}>{libelleNonEvalue(g.motif ?? "sans-donnee")}</span>
                  : g.classe ? <span translate="no">{g.classe}</span>
                  : <><span translate="no" data-gd-site-nombre>{formatNombre(g.valeur, Math.abs(g.valeur) >= 100 ? 0 : 2, langueNombres())}</span>{g.unite && <>{" "}<span translate="no">{g.unite}</span></>}</>}</dd></div>
            ))}</dl>
          )} />
          <RubriqueSite id="terrain" titre="Altitude" r={s.lecture.terrain} resume={resumes!.terrain} plis={plis} rendu={(t) => <p data-gd-site-altitude translate="no" data-gd-site-nombre>{`${formatNombre(t.altitude, 1, langueNombres())} m`}</p>} />
          <RubriqueSite id="parcelle" titre="Parcelle, urbanisme, foncier, risques" r={s.lecture.parcelle} resume={resumes!.parcelle} plis={plis} rendu={() => null} />
          <ContextePoint lon={s.lieu.lon} lat={s.lieu.lat} onEtat={setContexte} />
          <div className="gd-actions">
            <button type="button" onClick={() => p.onLire(s.lieu)} data-gd-site-relire>Relire</button>
            <button type="button" onClick={async () => setCopie(await p.onCopierReference())} data-gd-site-copier-reference>Copier la référence du site</button>
          </div>
          {copie && <p role="status" className="gd-discret" data-gd-site-copie>{copie}</p>}
          <p className="gd-discret">La référence renvoie aux versions lues (identifiant, empreinte, source) : elle ne contient aucune valeur et n'expire pas.</p>
          <TransmissionK1 lecture={s.lecture} capacites={p.capacites} />
        </>
      )}
      <PliSite id="lieu" titre="Lire un autre lieu" resume={resumeLireLieu(erreur)} ouvert={plis.ouvert("lieu")} basculer={() => plis.basculer("lieu")}>
        <form className="gd-formulaire" data-gd-site-coordonnees onSubmit={(e) => {
          e.preventDefault();
          const x = Number(lon.replace(",", ".")), y = Number(lat.replace(",", "."));
          const lonValide = !!lon.trim() && Number.isFinite(x) && x >= -180 && x <= 180;
          const latValide = !!lat.trim() && Number.isFinite(y) && y >= -90 && y <= 90;
          setInvalides({ lon: !lonValide, lat: !latValide });
          if (!lonValide || !latValide) {
            setErreur("Longitude −180 à 180 et latitude −90 à 90, en degrés décimaux.");
            setOuvertes((o) => new Set(o).add("lieu"));
            setCible({ champ: lonValide ? "lat" : "lon" });
            return;
          }
          setErreur(null);
          p.onLire({ lon: x, lat: y, libelle: LIBELLE_COORDONNEES });
        }}>
          <label className="gd-champ">Longitude<input ref={champLon} inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)}
            aria-invalid={invalides.lon || undefined} data-gd-site-lon /></label>
          <label className="gd-champ">Latitude<input ref={champLat} inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)}
            aria-invalid={invalides.lat || undefined} data-gd-site-lat /></label>
          {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
          <button type="submit">Lire ce lieu</button>
        </form>
      </PliSite>
    </div>
  );
}
