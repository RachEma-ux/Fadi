import { ComparaisonSites } from "./ComparaisonSites";
import { ContraintesSite } from "./ContraintesSite";
import { MobiliteServices } from "./MobiliteServices";
import { ChampEnvironnement } from "./ChampEnvironnement";
import RatiosSpatiaux from "./RatiosSpatiaux";
import { ColorgramEtude } from "./ColorgramEtude";
import { CapacitesGde } from "./CapacitesGde";
import { couleursInitiales, ouvrirPalette, reduirePalette } from "./palette-etude";
import { useRef, useState, useReducer } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PersistanceEtude } from "./PersistanceEtude";
import { SoleilSite } from "./SoleilSite";
import Globe, { lireGeo } from "./Globe";
import { adresseAnalyse, estOnglet, onglets, type Onglet } from "./navigation";
import { TerrainEtContexte } from "./TerrainEtContexte";
import { familles, modes, vues } from "./choix";
import {
  lireConfiguration, globeInitial,
  type Configuration,
  type Reference,
} from "./configuration";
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
  const naviguer = useNavigate();
  const [globe, setGlobe] = useState(globeInitial);
  const [cadre, setCadre] = useState(initial),
    [form, setForm] = useState(initial);
  const [revision, setRevision] = useState(0),
    [famille, setFamille] = useState(8);
  const [mode, setMode] = useState<string>("Environnemental"),
    [vue, setVue] = useState<string>("Perspective");
  const [poids, setPoids] = useState([35, 30, 20, 15]),
    [contraintes, setContraintes] = useState(true);
  const [recherche, setRecherche] = useState(""),
    [references, setReferences] = useState<Reference[]>([]);
  const [recit, setRecit] = useState<
    { titre: string; mode: string; vue: string }[]
  >([]);
  const [palette, agirPalette] = useReducer(reduirePalette, couleursInitiales, ouvrirPalette);
  const couleurs = palette.couleurs;
  const [importation, setImportation] = useState<Configuration | null>(null),
    [erreur, setErreur] = useState("");
  const config: Configuration = {
    schema: "studio05-brouillon/1",
    formulaire: form, famille, globe, onglet,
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
  function appliquerImport(c: Configuration) {
    setCadre(c.cadre);
    setForm(c.formulaire ?? c.cadre);
    setGlobe(c.globe ?? globeInitial);
    setFamille(c.famille ?? 8);
    if (c.onglet && estOnglet(c.onglet)) naviguer(adresseAnalyse(c.onglet));
    setRevision(c.revision);
    setReferences(c.references);
    setPoids(c.poids);
    setContraintes(c.contraintes);
    setMode(c.mode);
    setVue(c.vue);
    agirPalette({ type: "ouvrir", couleurs: c.couleurs });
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
      <select aria-label={titre} value={valeur} onChange={(e) => setter(e.target.value)}>
        {liste.map((v) => (
          <option key={v}>{v}</option>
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
          <Globe globe={globe} setGlobe={setGlobe}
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
                          lireConfiguration(JSON.parse(await file.text())),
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
                      onClick={() => appliquerImport(importation)}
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
              {famille >= 1 && famille <= 4 && <TerrainEtContexte famille={famille} references={references} onChange={setReferences} />}
              {famille === 5 && <RatiosSpatiaux />}
              {(famille === 6 || famille === 7) && <MobiliteServices key={famille} offreSeule={famille === 7} />}
              {(famille === 8 || famille === 9) && <SoleilSite exposition={famille === 9} />}
              {famille === 10 && <ChampEnvironnement />}
              {(famille === 11 || famille === 12) && <ContraintesSite references={references} famille={famille === 12 ? "regles" : "eau-risques"} />}
              {(famille < 1 || famille > 12) && (
                <article>
                  <h3>Résultat indisponible</h3>
                  <p>Aucun calcul qualifié pour cette étude.</p>
                </article>
              )}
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
            <ComparaisonSites criteres={criteres} poids={poids} contraintes={contraintes} />
          </>
        )}
        {onglet === "presenter" && (
          <>
            <h1>Donner une lecture au projet.</h1>
            <div className="as-grid">
              <article>
                {presentation}
                <ColorgramEtude palette={palette} agir={agirPalette} />
                <CapacitesGde vue={vue} />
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
              <button onClick={() => exporter("studio-05.json", config)}>
                Exporter la configuration JSON
              </button>
              <button onClick={() => window.print()}>
                Imprimer le dossier
              </button>
            </div>
            <article className="as-paper">
              <small>STUDIO 05</small>
              <h2>{cadre.nom || "Étude sans titre"}</h2>
              <p>{cadre.question}</p>
              <p>
                {cadre.territoire} · {cadre.phase}
              </p>
              <h3>Sources retenues</h3>
              <ul>
                {references.map((r) => (
                  <li key={r.id}>
                    {r.titre} · {r.id} · {r.empreinte}
                  </li>
                ))}
              </ul>
              <h3>Récit</h3>
              {recit.map((c, i) => (
                <p key={i}>
                  {c.titre} · {c.mode} · {c.vue}
                </p>
              ))}
              <h3>Limites</h3>
              <p>Aucun calcul qualifié pour cette étude.</p>
            </article>
          </>
        )}
      </div>
      <details className="as-persistance"><summary>Ouvrir ou enregistrer une étude</summary>
        <PersistanceEtude configuration={config} restaurer={appliquerImport} />
      </details>
    </section>
  );
}
