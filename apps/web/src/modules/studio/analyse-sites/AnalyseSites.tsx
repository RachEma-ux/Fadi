import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { lireConfigurationStudio05, type ConfigurationStudio05 } from "@parcours/domain-model";
import Globe, { lireGeo } from "./Globe";
import { lireRevisionExportable, PersistanceEtude, type VersionLiee } from "./PersistanceEtude";
import { MESSAGES_PERSISTANCE as M } from "./messages";
import { adresseAnalyse, onglets, type Onglet } from "./navigation";
import { familles, modes, vues } from "./choix";
import type { Configuration, Reference } from "./configuration";
import "./analyse-sites.css";

const initial = {
  nom: "",
  question: "",
  territoire: "",
  phase: "Opportunité",
  scenario: "A",
};
const criteres = ["Exposition", "Accessibilité", "Paysage", "Terrassement"];
interface Source {
  id: string;
  producteur: string;
  jeu_ou_service: string;
  niveau_preuve: string;
  licence_indicative: string;
}

function exporter(nom: string, objet: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(objet, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SelecteurFamille({
  famille,
  choisir,
}: {
  famille: number;
  choisir: (index: number) => void;
}) {
  const [famillesOuvertes, setFamillesOuvertes] = useState(false);
  const boutonFamilles = useRef<HTMLButtonElement>(null);
  function fermerFamilles() {
    setFamillesOuvertes(false);
    if (boutonFamilles.current?.getClientRects().length)
      boutonFamilles.current.focus();
  }
  return (
    <aside
      className="as-familles"
      onKeyDown={(e) => {
        if (e.key === "Escape" && famillesOuvertes) fermerFamilles();
      }}
    >
      <button
        ref={boutonFamilles}
        className="as-familles-bascule"
        aria-expanded={famillesOuvertes}
        aria-controls="as-liste-familles"
        onClick={() => setFamillesOuvertes((v) => !v)}
      >
        Familles d’analyse{" "}
        <span aria-hidden="true">{famillesOuvertes ? "▴" : "▾"}</span>
      </button>
      <div id="as-liste-familles" data-ouvert={famillesOuvertes}>
        <h2>Familles d’analyse</h2>
        {familles.map((f, i) => (
          <button
            key={f}
            aria-pressed={i === famille}
            onClick={() => {
              choisir(i);
              fermerFamilles();
            }}
          >
            {String(i + 1).padStart(2, "0")} · {f}
          </button>
        ))}
      </div>
    </aside>
  );
}

export default function AnalyseSites({ onglet }: { onglet: Onglet }) {
  const [cadre, setCadre] = useState(initial),
    [form, setForm] = useState(initial);
  const [revision, setRevision] = useState(0),
    [familleChoisie, setFamille] = useState<number>();
  const famille = familleChoisie ?? 8;
  const [mode, setMode] = useState<string>("Environnemental"),
    [vue, setVue] = useState<string>("Perspective");
  const [poids, setPoids] = useState([35, 30, 20, 15]),
    [contraintes, setContraintes] = useState(true);
  const [recherche, setRecherche] = useState(""),
    [references, setReferences] = useState<Reference[]>([]);
  const [recit, setRecit] = useState<
    { titre: string; mode: string; vue: string }[]
  >([]);
  const [couleurs, setCouleurs] = useState({
    Bâti: "#c8c0b4",
    Végétation: "#a1b59a",
    Eau: "#b5d3d6",
    Voirie: "#e5e2db",
  });
  const [importation, setImportation] = useState<ConfigurationStudio05 | null>(null),
    [erreur, setErreur] = useState("");
  const [clePersistance, setClePersistance] = useState(0);
  const [versionLiee, setVersionLiee] = useState<VersionLiee | null>(null);
  const [exportEnCours, definirExportEnCours] = useState(false);
  const [erreurExport, setErreurExport] = useState("");
  const [impression, setImpression] = useState<Configuration | null>(null);
  const requeteExport = useRef<AbortController | null>(null);
  const config: Configuration = {
    schema: "studio05-brouillon/1",
    cadre,
    revision,
    references,
    poids,
    contraintes,
    mode,
    vue,
    couleurs,
    recit,
  };
  const brouillon = {
    ...config,
    formulaire: form,
    ...(familleChoisie === undefined ? {} : { famille: familleChoisie }),
  };
  const dossier = impression ?? config;

  useLayoutEffect(() => {
    definirExportEnCours(false);
    setErreurExport("");
    setImpression(null);
    return () => {
      requeteExport.current?.abort();
      requeteExport.current = null;
    };
  }, [onglet, versionLiee]);

  useEffect(() => {
    if (onglet !== "livrer" || !impression) return;
    const terminer = () => setImpression(null);
    window.addEventListener("afterprint", terminer, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", terminer);
  }, [onglet, impression]);

  function exporterBrouillon() {
    const liees = new Set(versionLiee?.sources.map(source => source.id));
    exporter("studio-05-brouillon.json", {
      ...brouillon,
      references: brouillon.references.filter(reference => !liees.has(reference.id)),
      statut: M.brouillonNonExporte,
    });
  }

  async function transmettreRevision(action: "exporter" | "imprimer") {
    if (!versionLiee || requeteExport.current) return;
    const controleur = new AbortController();
    requeteExport.current = controleur;
    definirExportEnCours(true);
    setErreurExport("");
    try {
      const revision = await lireRevisionExportable(versionLiee, controleur.signal);
      if (controleur.signal.aborted) return;
      if (action === "imprimer") {
        setImpression(revision.configuration);
      } else {
        exporter("studio-05-revision-" + revision.revision + ".json", revision);
      }
    } catch {
      if (!controleur.signal.aborted) setErreurExport(M.erreurExport);
    } finally {
      if (requeteExport.current === controleur) {
        requeteExport.current = null;
        definirExportEnCours(false);
      }
    }
  }

  function appliquerImport(c: Configuration, formulaire = c.cadre) {
    setCadre(c.cadre);
    setForm(formulaire);
    setRevision(c.revision);
    setReferences(c.references);
    setPoids(c.poids);
    setContraintes(c.contraintes);
    setMode(c.mode);
    setVue(c.vue);
    setCouleurs(c.couleurs);
    setRecit(c.recit);
    setImportation(null);
  }
  const registre = useQuery({
    queryKey: ["studio05", "registre"],
    enabled: onglet === "donnees",
    queryFn: ({ signal }) =>
      lireGeo<{ registre: { empreinte: string; sources: Source[] } | null }>(
        "registre-sources",
        signal,
      ),
  });
  const catalogue = registre.data?.registre;
  const choix = (
    titre: string,
    valeur: string,
    liste: readonly string[],
    setter: (s: string) => void,
  ) => (
    <label>
      {titre}
      <select value={valeur} onChange={(e) => setter(e.target.value)}>
        {liste.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  const presentation = (
    <>
      {choix("Mode", mode, modes, setMode)}
      {choix("Vue", vue, vues, setVue)}
    </>
  );
  return (
    <section className="analyse-sites">
      <header>
        <Link to={adresseAnalyse("analyser")} className="as-brand">
          FADI
        </Link>
        <span>Studio 05</span>
        <Link to={adresseAnalyse("cadrer")}>
          {cadre.nom || "Analyse de sites de projets"}
        </Link>
        <Link to="/studio/console">Console</Link>
      </header>
      <nav aria-label="Onglets de l’étude" onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
        const links = Array.from(event.currentTarget.querySelectorAll("a"));
        const active = links.findIndex(link => link === event.target);
        if (active < 0) return;
        const destinations: Record<string, number> = {
          ArrowRight: (active + 1) % links.length,
          ArrowLeft: (active - 1 + links.length) % links.length,
          Home: 0,
          End: links.length - 1,
        };
        const next = destinations[event.key];
        if (next === undefined) return;
        event.preventDefault();
        links[next]?.focus();
        links[next]?.click();
      }}>
        {Object.entries(onglets).map(([id, label], i) => (
          <Link
            key={id}
            aria-current={id === onglet ? "page" : undefined}
            to={adresseAnalyse(id as Onglet)}
          >
            <small>0{i}</small>
            {label}
          </Link>
        ))}
      </nav>
      <div className="as-context">
        {cadre.territoire || "Territoire à définir"} · {cadre.phase}
        <span>Brouillon de session · r{revision}</span>
      </div>
      <div className="as-page" data-onglet={onglet}>
        {onglet === "globe-map" && (
          <Globe
            choisir={(territoire) => setForm((f) => ({ ...f, territoire }))}
          />
        )}
        {onglet === "cadrer" && (
          <>
            <h1>Une étude, un contexte clair.</h1>
            <div className="as-grid">
              <section>
                <h2>Contexte et usages du site</h2>
                {[
                  "Parcelle juridique",
                  "Zone d’étude",
                  "Contexte",
                  "Zone de comparaison",
                ].map((t) => (
                  <article key={t}>
                    <strong>{t}</strong>
                    <p>Géométrie à référencer</p>
                  </article>
                ))}
              </section>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!form.nom.trim()) return;
                  setCadre({ ...form, nom: form.nom.trim() });
                  setRevision((r) => r + 1);
                }}
              >
                <h2>Cadrage de l’étude</h2>
                <label>
                  Importer une configuration
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      setImportation(null);
                      setErreur("");
                      if (!file) return;
                      try {
                        if (file.size > 2_000_000)
                          throw Error("Fichier trop volumineux.");
                        setImportation(
                          lireConfigurationStudio05(JSON.parse(await file.text())),
                        );
                      } catch {
                        setErreur(
                          "Configuration invalide. Le brouillon est conservé.",
                        );
                      }
                    }}
                  />
                </label>
                {erreur && <p role="alert">{erreur}</p>}
                {importation && (
                  <article>
                    <p>Remplacer le brouillon par cette configuration ?</p>
                    <strong>{importation.cadre.nom}</strong>
                    <button
                      type="button"
                      onClick={() => {
                        appliquerImport(importation, importation.formulaire ?? importation.cadre);
                        setFamille(importation.famille);
                        setVersionLiee(null);
                        setClePersistance(cle => cle + 1);
                      }}
                    >
                      Remplacer le brouillon
                    </button>
                    <button type="button" onClick={() => setImportation(null)}>
                      Annuler
                    </button>
                  </article>
                )}
                <label>
                  Nom de l’étude
                  <input
                    required
                    pattern=".*\S.*"
                    maxLength={150}
                    value={form.nom}
                    onChange={(e) => setForm({ ...form, nom: e.target.value })}
                  />
                </label>
                <label>
                  Question
                  <textarea
                    maxLength={1500}
                    value={form.question}
                    onChange={(e) =>
                      setForm({ ...form, question: e.target.value })
                    }
                  />
                </label>
                <label>
                  Territoire
                  <input
                    maxLength={150}
                    value={form.territoire}
                    onChange={(e) =>
                      setForm({ ...form, territoire: e.target.value })
                    }
                  />
                </label>
                {choix(
                  "Phase",
                  form.phase,
                  ["Opportunité", "Faisabilité", "Conception", "Évaluation"],
                  (phase) => setForm({ ...form, phase }),
                )}
                {choix("Scénario", form.scenario, ["A", "B", "C"], (scenario) =>
                  setForm({ ...form, scenario }),
                )}
                <button className="as-primary">Enregistrer le cadrage</button>{" "}
                <Link to={adresseAnalyse("donnees")}>Données →</Link>
              </form>
            </div>
          </>
        )}
        {onglet === "donnees" && (
          <>
            <h1>Savoir sur quoi repose l’étude.</h1>
            <label>
              Rechercher une source
              <input
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
              />
            </label>
            <p>{references.length} références retenues</p>
            {registre.isError ? (
              <button onClick={() => void registre.refetch()}>
                Réessayer le chargement
              </button>
            ) : registre.isPending ? (
              <p>Chargement du registre…</p>
            ) : !catalogue?.sources.length ? (
              <p>Aucune source disponible dans le registre.</p>
            ) : null}
            <div className="as-cards">
              {catalogue?.sources
                .filter((s) =>
                  (s.jeu_ou_service + " " + s.producteur)
                    .toLocaleLowerCase()
                    .includes(recherche.toLocaleLowerCase()),
                )
                .map((s) => (
                  <article key={s.id}>
                    <small>{s.producteur}</small>
                    <h3>{s.jeu_ou_service}</h3>
                    <p>
                      {s.niveau_preuve} · {s.licence_indicative}
                    </p>
                    <label>
                      <input
                        type="checkbox"
                        checked={references.some((r) => r.id === s.id)}
                        onChange={(e) =>
                          setReferences(
                            e.target.checked
                              ? [
                                  ...references,
                                  {
                                    id: s.id,
                                    titre: s.jeu_ou_service,
                                    empreinte: catalogue.empreinte,
                                  },
                                ]
                              : references.filter((r) => r.id !== s.id),
                          )
                        }
                      />{" "}
                      Retenir la référence
                    </label>
                  </article>
                ))}
            </div>
          </>
        )}
        {onglet === "analyser" && (
          <div className="as-analysis">
            <SelecteurFamille
              famille={famille}
              choisir={(i) => {
                setFamille(i);
                if (i === 2) setVue("Plan 2D");
                if (i === 8) setVue("Perspective");
              }}
            />
            <section>
              <small>03 / ANALYSER</small>
              <h1>{familles[famille]}</h1>
              <div className="as-controls">{presentation}</div>
              <article>
                <h3>Résultat indisponible</h3>
                <p>Aucun calcul qualifié pour cette étude.</p>
              </article>
            </section>
            <aside>
              <h2>Paramètres</h2>
              <p>{references.length} références retenues</p>
              <Link to={adresseAnalyse("donnees")}>Examiner les sources</Link>
            </aside>
          </div>
        )}
        {onglet === "comparer" && (
          <>
            <h1>Trois variantes. Les mêmes questions.</h1>
            <div className="as-cards">
              {[
                "A — Volume compact",
                "B — Barre orientée",
                "C — Programme mixte",
              ].map((s) => (
                <article key={s}>
                  <h3>{s}</h3>
                  <p>Résultats à qualifier</p>
                </article>
              ))}
            </div>
            <h2>Critères de comparaison</h2>
            {criteres.map((c, i) => (
              <label key={c}>
                {c} · {poids[i]}
                <input
                  type="range"
                  value={poids[i]}
                  min={0}
                  max={100}
                  onChange={(e) =>
                    setPoids((p) =>
                      p.map((x, j) => (j === i ? Number(e.target.value) : x)),
                    )
                  }
                />
              </label>
            ))}
            <p>Total : {poids.reduce((a, b) => a + b, 0)} points</p>
            <label>
              <input
                type="checkbox"
                checked={contraintes}
                onChange={(e) => setContraintes(e.target.checked)}
              />{" "}
              Afficher les contraintes impératives
            </label>
            {contraintes && <p>Conformité à vérifier</p>}
          </>
        )}
        {onglet === "presenter" && (
          <>
            <h1>Donner une lecture au projet.</h1>
            <div className="as-grid">
              <article>
                {presentation}
                <h2>Colorgram</h2>
                {Object.entries(couleurs).map(([role, color]) => (
                  <label key={role}>
                    {role}
                    <input
                      type="color"
                      value={color}
                      onChange={(e) =>
                        setCouleurs({ ...couleurs, [role]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </article>
              <section>
                <h2>Récit</h2>
                {!recit.length && <p>Commencez par une vue.</p>}
                <ol>
                  {recit.map((c, i) => (
                    <li key={i}>
                      {c.titre} · {c.mode} · {c.vue}{" "}
                      <button
                        onClick={() =>
                          setRecit(recit.filter((_, j) => i !== j))
                        }
                      >
                        Retirer
                      </button>
                    </li>
                  ))}
                </ol>
                <button
                  disabled={
                    recit.length >= 24 ||
                    recit.some(
                      (c) =>
                        c.titre === familles[famille] &&
                        c.mode === mode &&
                        c.vue === vue,
                    )
                  }
                  onClick={() =>
                    setRecit([
                      ...recit,
                      { titre: familles[famille]!, mode, vue },
                    ])
                  }
                >
                  Ajouter la vue au récit
                </button>
              </section>
            </div>
          </>
        )}
        {onglet === "livrer" && (
          <>
            <h1>Un dossier que l’on peut relire.</h1>
            <div className="as-tools">
              <button type="button" onClick={exporterBrouillon}>
                {M.exporterBrouillon}
              </button>
              {versionLiee && (
                <>
                  <span>{M.revision} {versionLiee.revision}</span>
                  <button type="button" disabled={exportEnCours} onClick={() => void transmettreRevision("exporter")}>
                    {M.exporterRevision}
                  </button>
                  <button type="button" disabled={exportEnCours || impression !== null} onClick={() => void transmettreRevision("imprimer")}>
                    {M.imprimer}
                  </button>
                </>
              )}
            </div>
            {erreurExport && <p role="alert">{erreurExport}</p>}
            {impression === null && <p>{M.brouillonNonExporte}</p>}
            <article className="as-paper" data-impression-revision={impression ? "" : undefined} translate="no">
              <small>STUDIO 05</small>
              <h2>{dossier.cadre.nom || "Étude sans titre"}</h2>
              <p>{dossier.cadre.question}</p>
              <p>
                {dossier.cadre.territoire} · {dossier.cadre.phase}
              </p>
              <h3>Sources retenues</h3>
              <ul>
                {dossier.references.map((r) => (
                  <li key={r.id}>
                    {r.titre} · {r.id} · {r.empreinte}
                  </li>
                ))}
              </ul>
              <h3>Récit</h3>
              {dossier.recit.map((c, i) => (
                <p key={i}>
                  {c.titre} · {c.mode} · {c.vue}
                </p>
              ))}
              <h3>Limites</h3>
              <p>Aucun calcul qualifié pour cette étude.</p>
            </article>
          </>
        )}
        <PersistanceEtude
          key={clePersistance}
          visible={onglet === "cadrer"}
          configuration={brouillon}
          lier={setVersionLiee}
          restaurer={c => {
            appliquerImport(c, c.formulaire ?? c.cadre);
            setFamille(c.famille);
          }}
        />
      </div>
    </section>
  );
}
