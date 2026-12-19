/**
 * Onglet Source (programme « Source universelle », SU-1 ; repris de la PR #688) : registre universel des sources, lu en
 * base par l'API (D-GD-29 : aucune source, aucune taxonomie ni légende dans ce code). La carte reste à gauche ; le
 * catalogue est à droite (en colonne sous la carte sur téléphone). Les filtres sont appliqués par le serveur. Le
 * diagnostic dit pourquoi une acquisition serait bloquée ; rien n'est exécuté. Plans d'acquisition (SU-5) : `PlansAcquisition`.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LIBELLES_MODALITES, LIBELLES_USAGES, USAGES, estModalite, libelleMotif, type MotifBlocage } from "@parcours/geodata-model";
import { api, type CoucheRecue, type DiagnosticSourceRecu, type ProjectionsSourceRecues, type RegistreSourcesRecu } from "../client";
import { FournisseursSource } from "./FournisseursSource";
import { GuideSource } from "./GuideSource";
import { PlansAcquisition } from "./PlansAcquisition";
import { Disponibilite, useDisponibilite, type ZoneDisponibilite } from "./Disponibilite";

const normaliser = (x: string) => x.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const lienHttps = (x: string | null) => { try { return x && new URL(x).protocol === "https:" ? x : null; } catch { return null; } };
const etatDroit = (e: string | undefined) => (e === "autorise" ? "autorisé" : e === "refuse" ? "refusé" : "non qualifié");

type EtatDiagnostic = { etat: "chargement" } | { etat: "erreur" } | { etat: "pret"; d: DiagnosticSourceRecu };

export function SourcePanel({ couches, erreurCatalogue, territoire, zone, onEmprises, onRechargerCatalogue, onCentrer }: {
  couches: CoucheRecue[] | null; erreurCatalogue: string | null; territoire: string | null;
  /** Territoire de la matrice de disponibilité (SU-4) : pays courant, unité choisie s'il y en a une. */
  zone: ZoneDisponibilite | null; onEmprises: (emprises: readonly unknown[] | null) => void;
  onRechargerCatalogue: () => void; onCentrer: (c: CoucheRecue) => void;
}) {
  const [registre, setRegistre] = useState<RegistreSourcesRecu | null>(null);
  const [etat, setEtat] = useState<"chargement" | "pret" | "erreur">("chargement");
  const [reessai, setReessai] = useState(0);
  const [mode, setMode] = useState<"registre" | "disponibilite" | "publie" | "fournisseurs">("disponibilite");
  const [guideOuvert, setGuideOuvert] = useState(false);
  const boutonGuide = useRef<HTMLButtonElement>(null);
  const fermetureGuide = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (guideOuvert) fermetureGuide.current?.focus();
  }, [guideOuvert]);
  function fermerGuide() {
    setGuideOuvert(false);
    boutonGuide.current?.focus({ preventScroll: true });
  }
  useEffect(() => { if (mode === "publie") onRechargerCatalogue(); }, [mode, onRechargerCatalogue]);
  const lecture = useDisponibilite(zone);
  const matrice = lecture.etat.etat === "pret" ? lecture.etat.r.matrice : null;
  const couverture = matrice
    ? (matrice.totaux.publie + matrice.totaux.verifie > 0 ? "Présente" : lecture.etat.etat === "pret" && lecture.etat.r.correspondances ? "Aucune couverture vérifiée" : "Inconnue")
    : lecture.etat.etat === "erreur" ? "Erreur de chargement" : lecture.etat.etat === "chargement" ? "Chargement…" : "Inconnue";
  const [qPublie, setQPublie] = useState("");
  const [publication, setPublication] = useState<string | null>(null);
  const [detailPublication, setDetailPublication] = useState<{ version: string; couches: CoucheRecue[] | null } | null>(null);
  const ciblePublication = mode === "publie" ? publication : null;
  useEffect(() => {
    if (!ciblePublication) return;
    let actif = true;
    setDetailPublication(null);
    api.catalogue("", ciblePublication).then(({ couches }) => {
      if (actif) setDetailPublication({ version: ciblePublication, couches: couches.filter((c) => c.version.id === ciblePublication) });
    }).catch(() => { if (actif) setDetailPublication({ version: ciblePublication, couches: null }); });
    return () => { actif = false; };
  }, [ciblePublication, reessai]);
  const detail = detailPublication?.version === ciblePublication ? detailPublication : null;
  const [source, setSource] = useState<string | null>(null);
  const [famillePubliee, setFamillePubliee] = useState("");
  const [q, setQ] = useState(""), [texte, setTexte] = useState("");
  const [domaine, setDomaine] = useState(""), [famille, setFamille] = useState(""), [sous, setSous] = useState(""), [preuve, setPreuve] = useState("");
  const [tentativeProjections, setTentativeProjections] = useState(0);
  const [projectionsRecues, setProjections] = useState<ProjectionsSourceRecues | "erreur" | null>(null);
  useEffect(() => {
    let vivant = true;
    setProjections(null);
    api.projectionsSource().then((r) => { if (vivant) setProjections(r); })
      .catch(() => { if (vivant) setProjections("erreur"); });
    return () => { vivant = false; };
  }, [reessai, tentativeProjections]);
  const projections = projectionsRecues && projectionsRecues !== "erreur" &&
    projectionsRecues.regroupements?.registreRevision === registre?.empreinte ? projectionsRecues : null;
  const cibleRegistre = mode === "registre" ? source : null;
  const [referencesCible, setReferencesCible] = useState<{ id: string; source: RegistreSourcesRecu["sources"][number] | null; erreur: boolean } | null>(null);
  useEffect(() => {
    if (!cibleRegistre) return;
    let vivant = true;
    setReferencesCible(null);
    api.registreSources().then(({ registre }) => {
      if (vivant) setReferencesCible({ id: cibleRegistre, erreur: false, source: registre?.sources.find((s) => s.id === cibleRegistre) ?? null });
    }).catch(() => { if (vivant) setReferencesCible({ id: cibleRegistre, erreur: true, source: null }); });
    return () => { vivant = false; };
  }, [cibleRegistre, reessai]);
  const referenceCible = referencesCible?.id === cibleRegistre ? referencesCible : null;
  const [regroupement, setRegroupement] = useState<"domaine" | "famille" | "nature">("domaine");
  const [nature, setNature] = useState("");
  const [diagnostics, setDiagnostics] = useState<Record<string, EtatDiagnostic>>({});

  // Recherche envoyée au serveur après une courte pause de saisie.
  useEffect(() => { const t = setTimeout(() => setTexte(q.trim().slice(0, 120)), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    let vivant = true;
    setEtat("chargement");
    api.registreSources({ domaine, famille, sousFamille: sous, niveauPreuve: preuve, texte })
      .then((r) => { if (vivant) { setRegistre(r.registre); setEtat("pret"); } })
      .catch(() => { if (vivant) setEtat("erreur"); });
    return () => { vivant = false; };
  }, [reessai, domaine, famille, sous, preuve, texte]);

  const verifier = (id: string) => {
    setDiagnostics((d) => ({ ...d, [id]: { etat: "chargement" } }));
    api.diagnosticSource(id)
      .then((r) => setDiagnostics((d) => ({ ...d, [id]: { etat: "pret", d: r } })))
      .catch(() => setDiagnostics((d) => ({ ...d, [id]: { etat: "erreur" } })));
  };

  const preuves = new Map((registre?.niveauxPreuve ?? []).map((n) => [n.code, n.libelle]));
  const familles = (registre?.familles ?? []).filter((f) => !domaine || f.domaine === domaine);
  const codesFamilles = new Set(familles.map((f) => f.code));
  const sousFamilles = (registre?.sousFamilles ?? []).filter((s) => codesFamilles.has(s.famille) && (!famille || s.famille === famille));
  const codesCatalogue = useMemo(() => [...new Set(couches?.flatMap((c) => c.familles ?? []))].sort(), [couches]);
  const sourcesFiltrees = useMemo(() => (preuve || texte) && etat === "pret"
    ? new Set(registre?.sources.map((s) => s.id) ?? []) : null, [preuve, texte, etat, registre]);
  // Les résultats Données restent montés pendant la consultation d’une fiche liée.
  const boutonOrigine = useRef<HTMLElement | null>(null);
  const boutonDonnees = useRef<HTMLButtonElement>(null);
  const boutonRetour = useRef<HTMLButtonElement>(null);
  const focusDemande = useRef<"fiche" | "resultat" | null>(null);
  useLayoutEffect(() => {
    if (focusDemande.current === "fiche") boutonRetour.current?.focus();
    if (focusDemande.current === "resultat") {
      const cible = boutonOrigine.current;
      (cible?.isConnected && cible.getClientRects().length ? cible : boutonDonnees.current)?.focus();
      boutonOrigine.current = null;
    }
    focusDemande.current = null;
  }, [mode]);
  const revenirAuxResultats = () => {
    setSource(null);
    setPublication(null);
    focusDemande.current = "resultat";
    setMode("disponibilite");
  };
  const ouvrir = (type: "registre" | "publication", id: string) => {
    const actif = document.activeElement;
    boutonOrigine.current = actif instanceof HTMLButtonElement && actif.closest("[data-gd-dispo-fiche]") ? actif : null;
    focusDemande.current = "fiche";
    if (type === "publication") {
      setSource(null);
      setPublication(id);
      setMode("publie");
    } else {
      setPublication(null);
      setSource(id);
      setMode("registre");
    }
  };
  const recherchePublication = normaliser(qPublie.trim());
  const couchesFiltrees = publication ? detail?.couches ?? [] : (couches ?? []).filter((c) => {
    const texte = [c.titre, c.version.source.producteur, c.version.source.titre].join(" ");
    const familleConforme = famillePubliee === "sans-rattachement"
      ? c.familles?.length === 0 : !famillePubliee || c.familles?.includes(famillePubliee);
    return familleConforme && normaliser(texte).includes(recherchePublication);
  });
  const filtresActifs = !!(domaine || famille || sous || preuve || texte);

  return <aside className="gd-source-panel" aria-label="Source" data-gd-source-panel onKeyDownCapture={(e) => {
    if (guideOuvert && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermerGuide(); }
  }}>
    <div className="gd-source-guide-entete">
      <h2>Source</h2>
      <button type="button" ref={boutonGuide} aria-haspopup="dialog" aria-expanded={guideOuvert}
        onClick={() => guideOuvert ? fermerGuide() : setGuideOuvert(true)}>Guide utilisateur</button>
    </div>
    <dl className="gd-source-synthese">
      <div><dt>Territoire</dt><dd translate={territoire ? "no" : undefined}>{territoire ?? "Aucun territoire sélectionné"}</dd></div>
      <div><dt>Source</dt><dd>{etat === "erreur" ? "Erreur de chargement" : etat === "chargement" ? "Chargement…" : registre?.total ?? "Inconnue"}</dd></div>
      <div><dt>Couverture vérifiée</dt><dd>{couverture}</dd></div>
    </dl>
    <div className="gd-source-modes" role="group" aria-label="Vue de l'onglet Source">
      <button ref={boutonDonnees} type="button" aria-pressed={mode === "disponibilite"} onClick={() => setMode("disponibilite")} data-gd-source-mode="disponibilite">Données</button>
      <button type="button" aria-pressed={mode === "registre"} onClick={() => setMode("registre")} data-gd-source-mode="registre">Sources (registre)</button>
      <button type="button" aria-pressed={mode === "publie"} onClick={() => setMode("publie")}>Couches publiées</button>
      <button type="button" aria-pressed={mode === "fournisseurs"} onClick={() => setMode("fournisseurs")}>Fournisseurs</button>
    </div>
    {guideOuvert && <div className="gd-source-guide-support"><GuideSource key={mode}
      contexte={mode} fermeture={fermetureGuide} onFermer={fermerGuide} /></div>}
    {mode === "fournisseurs" && <FournisseursSource key={JSON.stringify(zone)} pays={zone?.pays ?? null} code={zone?.code ?? null} rang={zone?.rang ?? null} />}
    {mode !== "fournisseurs" && <div className="gd-source-filtres" data-gd-filtres-donnees={mode === "disponibilite" ? "" : undefined}>
      <label>{mode === "disponibilite" ? "Que cherchez-vous ?" : "Rechercher une source"}<input type="search" value={mode === "publie" ? qPublie : q} maxLength={120} onChange={(e) => mode === "publie" ? setQPublie(e.target.value) : setQ(e.target.value)} data-gd-source-recherche /></label>
      {mode === "disponibilite" && <div className="gd-source-regroupements" role="group" aria-label="Regrouper par">
        <span>Regrouper par</span>
        <button type="button" aria-pressed={regroupement === "domaine"} onClick={() => setRegroupement("domaine")}>Domaine et famille</button>
        <button type="button" aria-pressed={regroupement === "famille"} onClick={() => setRegroupement("famille")}>Famille de données</button>
        <button type="button" aria-pressed={regroupement === "nature"} onClick={() => setRegroupement("nature")}>Nature de la source</button>
      </div>}
      {mode !== "publie" && registre && <>
        <label>Domaine<select value={domaine} onChange={(e) => { setDomaine(e.target.value); setFamille(""); setSous(""); }} data-gd-source-domaine><option value="">Tous les domaines</option>{registre.domaines.map((d) => <option key={d.code} value={d.code} translate="no">{d.code} — {d.nom}</option>)}</select></label>
        <label>Famille<select value={famille} onChange={(e) => { setFamille(e.target.value); setSous(""); }}><option value="">Toutes les familles</option>{familles.map((f) => <option key={f.code} value={f.code} translate="no">{f.code} — {f.nom}</option>)}</select></label>

        {mode === "disponibilite" && <label>Nature<select value={nature} onChange={(e) => setNature(e.target.value)} disabled={!projections}>
          <option value="">Toutes les natures</option>
          {projections?.natures?.map((n) => <option key={n.code ?? "inconnue"} value={n.code ?? "inconnue"}>{n.libelle ?? "Nature inconnue"}</option>)}
        </select></label>}
        {mode === "registre" && <label>Sous-famille<select value={sous} onChange={(e) => setSous(e.target.value)}><option value="">Toutes les sous-familles</option>{sousFamilles.map((s) => <option key={s.code} value={s.code} translate="no">{s.code} — {s.nom}</option>)}</select></label>}
        <label>{mode === "disponibilite" ? "Preuve" : "Niveau de preuve"}<select value={preuve} onChange={(e) => setPreuve(e.target.value)} data-gd-source-preuve><option value="">Toutes les preuves</option>{registre.niveauxPreuve.map((n) => <option key={n.code} value={n.code} translate="no">{n.code} — {n.libelle}</option>)}</select></label>
      </>}
    </div>}
    <div hidden={mode !== "disponibilite"}>
      <Disponibilite lecture={lecture} onEmprises={onEmprises} visible={mode === "disponibilite"}
        domaine={domaine} famille={famille} sous="" sources={sourcesFiltrees} rechercheTaxonomie={preuve ? "" : texte} projections={projections}
        relancerProjections={() => setTentativeProjections((n) => n + 1)}
        erreurProjections={projectionsRecues === "erreur"} regroupement={regroupement} nature={nature} onOuvrir={ouvrir} />
    </div>
    {mode === "registre" ? <>
      {source && <button ref={boutonRetour} type="button" onClick={revenirAuxResultats}>Revenir aux résultats</button>}
      {source && !referenceCible && <p role="status">Chargement du registre…</p>}
      {source && referenceCible?.erreur && etat !== "erreur" && <div role="alert"><p>Impossible de lire le registre.</p><button type="button" onClick={() => setReessai((n) => n + 1)}>Réessayer</button></div>}
      {source && referenceCible && !referenceCible.erreur && !referenceCible.source && <p role="status">Référence indisponible.</p>}
      <p>Le registre n’active aucun connecteur.</p>
      {etat === "chargement" && <p role="status">Chargement du registre…</p>}
      {etat === "erreur" && <div role="alert"><p>Impossible de lire le registre.</p><button type="button" onClick={() => setReessai((n) => n + 1)}>Réessayer</button></div>}
      {etat === "pret" && !registre && <div className="gd-source-vide" data-gd-source-vide>
        <p><strong>Registre absent de la base</strong></p>
        <p>Le registre universel des sources n’est pas encore chargé en base. Il y arrive par la chaîne d’import ; l’interface n’en garde aucune copie.</p>
      </div>}
      {etat === "pret" && registre && <>
        {!source && <p role="status" data-gd-source-compte><strong>{registre.sources.length} / {registre.total}</strong> <span>Références</span></p>}
        {!source && !registre.sources.length && <p>{filtresActifs ? "Aucune source ne correspond aux filtres." : "Aucune source dans le registre."}</p>}
        {(source ? referenceCible?.source ? [referenceCible.source] : [] : registre.sources).map((s) => {
          const diag = diagnostics[s.id];
          return <details key={s.id} open={s.id === source || undefined} data-gd-source-id={s.id}><summary><span translate="no">{s.producteur} — {s.jeu_ou_service}</span></summary>
            <p>Source documentaire, sans autorisation d’exploitation.</p>
            <button type="button" onClick={() => verifier(s.id)} data-gd-source-diagnostic>Diagnostiquer les conditions d’acquisition</button>
            {diag?.etat === "chargement" && <p role="status">Diagnostic en cours…</p>}
            {diag?.etat === "erreur" && <p role="alert">Diagnostic indisponible.</p>}
            {diag?.etat === "pret" && <div role="status" className="gd-source-diagnostic" data-gd-source-diagnostic-resultat>
              <p><strong>Diagnostic d’acquisition</strong> — <span>aucune exécution</span></p>
              {diag.d.evaluations.map((e) => <div key={`${e.modalite}-${e.portee}`}>
                <p><strong>{estModalite(e.modalite) ? LIBELLES_MODALITES[e.modalite] : e.modalite}</strong> : <span>{e.admissible ? "admissible" : "bloquée"}</span></p>
                {!!e.motifs.length && <ul>{e.motifs.map((m) => <li key={m}>{libelleMotif(m as MotifBlocage, LIBELLES_USAGES)}</li>)}</ul>}
              </div>)}
              <p>Budget et durée de cache : évalués seulement avec un plan d’acquisition.</p>
            </div>}
            <PlansAcquisition source={s.id} zone={zone} />
            <dl>
              <dt>Identifiant</dt><dd translate="no">{s.id}</dd>
              <dt>Niveau de preuve</dt><dd translate="no">{s.niveau_preuve} — {preuves.get(s.niveau_preuve) ?? s.niveau_preuve}</dd>
              <dt>Territoire déclaré</dt><dd translate="no">{s.territoire_declare}</dd>
              <dt>Preuve documentaire</dt><dd translate="no">{s.preuve}</dd>
              <dt>Accès documentaire</dt><dd translate="no">{s.acces}</dd>
              <dt>Formats</dt><dd translate="no">{s.formats}</dd>
              <dt>Licence indicative</dt><dd translate="no">{s.licence_indicative}</dd>
              <dt>Couverture effective</dt><dd translate="no">{s.couverture_effective}</dd>
              <dt>Vérification du connecteur</dt><dd translate="no">{s.verification_connecteur}</dd>
              <dt>Stockage effectif</dt><dd translate="no">{s.stockage_effectif}</dd>
              <dt>Politique candidate</dt><dd translate="no">{s.politique_candidate.join(", ")}</dd>
              <dt>Droits par usage</dt><dd><ul className="gd-droits">{USAGES.map((u) => <li key={u} data-droit={s.droits[u] ?? "inconnu"}>{LIBELLES_USAGES[u]} : {etatDroit(s.droits[u])}</li>)}</ul></dd>
              <dt>Limites</dt><dd translate="no">{s.limites}</dd>
              <dt>Sous-famille</dt><dd translate="no">{s.taxonomie.join(", ")}</dd>
            </dl>
            {lienHttps(s.url_documentaire) && <a href={lienHttps(s.url_documentaire)!} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Voir la documentation</a>}
          </details>;
        })}
      </>}
    </> : mode === "publie" && <>
      {publication && <button ref={boutonRetour} type="button" onClick={revenirAuxResultats}>Revenir aux résultats</button>}
      <label>Famille<select aria-label="Famille" value={famillePubliee} onChange={(e) => setFamillePubliee(e.target.value)}>
        <option value="">Toutes les familles</option>
        <option value="sans-rattachement">Sans rattachement</option>
        {codesCatalogue.map((code) => {
          const famille = registre?.familles.find((f) => f.code === code);
          return <option key={code} value={code} translate="no">{famille ? `${code} — ${famille.nom}` : code}</option>;
        })}
      </select></label>
      {erreurCatalogue && <div role="alert"><p>Catalogue indisponible</p><p>{erreurCatalogue}</p><button type="button" onClick={onRechargerCatalogue}>Réessayer</button></div>}
      {!publication && !erreurCatalogue && !couches && <p>Chargement du catalogue…</p>}
      {!publication && !erreurCatalogue && couches && !couches.length && <p>Aucune couche publiée accessible.</p>}
      {!publication && !erreurCatalogue && couches?.length && !couchesFiltrees.length ? <p>Aucune couche publiée ne correspond aux filtres.</p> : null}
      {!erreurCatalogue && publication && !detail && <p>Chargement du catalogue…</p>}
      {!erreurCatalogue && publication && detail?.couches === null && <div role="alert"><p>Catalogue indisponible</p><button type="button" onClick={() => setReessai((n) => n + 1)}>Réessayer</button></div>}
      {!erreurCatalogue && publication && detail?.couches?.length === 0 &&
        <p role="status">Version publiée retirée ou inaccessible.</p>}
      {!erreurCatalogue && couchesFiltrees.map((c) => <details key={c.id} data-gd-couche-publiee={c.id} open={c.version.id === publication || undefined}>
        <summary translate="no">{c.titre}</summary>
        <dl>
          <dt>Producteur</dt><dd translate="no">{c.version.source.producteur}</dd>
          <dt>Version de données</dt><dd translate="no">{c.version.libelle}</dd>
          <dt>Identifiant de version</dt><dd translate="no">{c.version.id}</dd>
          <dt>Source</dt><dd translate="no">{c.version.source.titre} ({c.version.source.id})</dd>
          <dt>Attribution</dt><dd translate="no">{c.version.attribution}</dd>
          <dt>Licence</dt><dd translate="no">{c.version.licence}</dd>
          <dt>Territoire déclaré</dt><dd translate="no">{c.version.source.couverture}</dd>
          <dt>Identifiant de couche</dt><dd translate="no">{c.id}</dd>
          <dt>Famille</dt><dd>{c.familles?.length ? <span translate="no">{c.familles.join(", ")}</span> : c.familles ? "Sans rattachement" : "Inconnue"}</dd>
          <dt>Emprise de la version</dt><dd>{c.emprise ? "Disponible" : "Inconnue"}</dd>
          <dt>Droits par usage</dt><dd><ul className="gd-droits">{USAGES.map((u) =>
            <li key={u} data-droit={c.version.droits[u]}>{LIBELLES_USAGES[u]} : {etatDroit(c.version.droits[u])}</li>
          )}</ul></dd>
        </dl>
        <button type="button" disabled={!c.emprise} onClick={() => onCentrer(c)}>Centrer sur l’emprise</button>
      </details>)}
    </>}
  </aside>;
}
