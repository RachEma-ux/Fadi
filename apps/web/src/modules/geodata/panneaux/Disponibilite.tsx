/**
 * Vue « Disponibilité » de l'onglet Source (programme « Source universelle », SU-4) : matrice territoire × sous-famille
 * calculée par le serveur à partir de la base (D-GD-29 : aucune taxonomie, source ni correspondance dans ce code).
 * Domaine → famille → sous-famille, repliables ; légende des états (motif + couleur + texte) ; fiche détaillée d'une
 * sous-famille (sources ordonnées, producteur, millésime, licence, droits, exploitation commerciale) ; emprises des
 * versions publiées concernées envoyées à la carte. Un état « inconnu » n'est jamais présenté comme une absence.
 */
import { SommaireSimple } from "./SommairePliable";
import { useEffect, useMemo, useState } from "react";
import {
  ETATS_DISPONIBILITE, LIBELLES_ETATS_DISPONIBILITE, LIBELLES_EXPLOITATION_COMMERCIALE, LIBELLES_MOTIFS_DISPONIBILITE, LIBELLES_USAGES, USAGES,
  type CelluleDisponibilite, type ComptesEtats, type EtatDisponibilite, type MatriceDisponibilite,
} from "@parcours/geodata-model";
import { Pastille } from "./source/PastilleEtat";
import { api, type DisponibiliteRecue, type ProjectionsSourceRecues } from "../client";

export interface ZoneDisponibilite { readonly pays: string; readonly code: string | null; readonly rang: number | null }

const etatDroit = (e: string | undefined) => (e === "autorise" ? "autorisé" : e === "refuse" ? "refusé" : "non qualifié");
const lienHttps = (x: string | null) => { try { return x && new URL(x).protocol === "https:" ? x : null; } catch { return null; } };

/** Compteurs d'un niveau : nombre de sous-familles par état, jamais un pourcentage. */
function compterCellules(cellules: readonly CelluleDisponibilite[]): ComptesEtats {
  const comptes = { publie: 0, verifie: 0, declare: 0, candidat: 0, aucun: 0 };
  for (const cellule of cellules) comptes[cellule.etat]++;
  return comptes;
}

function Comptes({ comptes }: { comptes: ComptesEtats }) {
  return <span className="gd-dispo-comptes">{ETATS_DISPONIBILITE.filter((e) => comptes[e] > 0).map((e) =>
    <span key={e} className="gd-dispo-compte" data-etat={e} title={LIBELLES_ETATS_DISPONIBILITE[e]}><Pastille etat={e} /><span className="sr-only">{LIBELLES_ETATS_DISPONIBILITE[e]}</span> <span>{comptes[e]}</span></span>)}</span>;
}

type Etat = { etat: "attente" } | { etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "pret"; r: DisponibiliteRecue };

export function useDisponibilite(zone: ZoneDisponibilite | null) {
  const [lecture, setLecture] = useState<{ cle: string; etat: Etat } | null>(null);
  const [reessai, setReessai] = useState(0);

  const pays = zone?.pays ?? null, code = zone?.code ?? null, rang = zone?.rang ?? null;
  const cle = JSON.stringify([pays, code, rang, reessai]);
  useEffect(() => {
    if (!pays) return;
    const setEtat = (etat: Etat) => setLecture({ cle, etat });
    let vivant = true;
    setEtat({ etat: "chargement" });
    api.disponibilite(pays, code, rang)
      .then((r) => { if (vivant) setEtat({ etat: "pret", r }); })
      .catch((e: unknown) => { if (vivant) setEtat({ etat: "erreur", message: e instanceof Error ? e.message : "Erreur" }); });
    return () => { vivant = false; };
  }, [pays, code, rang, cle]);
  const etat: Etat = !pays ? { etat: "attente" } : lecture?.cle === cle ? lecture.etat : { etat: "chargement" };
  return { etat, relancer: () => setReessai((n) => n + 1) };
}

export function Disponibilite({ lecture, onEmprises, visible, domaine, famille, sous, sources, restriction = null, rechercheTaxonomie, projections, erreurProjections, relancerProjections, regroupement, nature, onOuvrir }: {
  lecture: ReturnType<typeof useDisponibilite>;
  onEmprises: (emprises: readonly unknown[] | null) => void;
  visible: boolean;
  domaine: string;
  famille: string;
  sous: string;
  sources: ReadonlySet<string> | null;
  /** Restriction obligatoire (axes croisés de Source) : une recherche de taxonomie ne la lève jamais. */
  restriction?: ReadonlySet<string> | null;
  rechercheTaxonomie: string;
  projections: ProjectionsSourceRecues | null;
  erreurProjections: boolean;
  relancerProjections: () => void;
  regroupement: "domaine" | "famille" | "nature";
  nature: string;
  onOuvrir: (type: "registre" | "publication", id: string) => void;
}) {
  const { etat, relancer } = lecture;
  const [filtre, setFiltre] = useState<"" | EtatDisponibilite>("");
  const [choisie, setChoisie] = useState<{ code: string; matrice: MatriceDisponibilite } | null>(null);

  const [projectionMetier, setProjectionMetier] = useState(false);
  const [survol, setSurvol] = useState<CelluleDisponibilite | null>(null);
  const [focus, setFocus] = useState<CelluleDisponibilite | null>(null);
  const metier = projections?.metier?.statut === "validee" ? projections.metier : null;
  const matrice = etat.etat === "pret" ? etat.r.matrice : null;
  const cellules = useMemo(() => new Map((matrice?.domaines ?? []).flatMap((d) => d.familles.flatMap((f) => f.cellules)).map((c) => [c.code, c])), [matrice]);
  const natures = new Map(projections?.references?.map((r) => [r.id, r.natures]));
  const aPourNature = (cellule: CelluleDisponibilite, code: string) => cellule.entrees.some((e) =>
    e.type === "registre" && (!sources || sources.has(e.ref)) && natures.get(e.ref)?.some((n) => (n.code ?? "inconnue") === code));
  const normaliser = (texte: string) => texte.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const terme = normaliser(rechercheTaxonomie);
  const familles = (matrice?.domaines ?? []).filter((d) => !domaine || d.code === domaine).map((d) => ({
    ...d,
    familles: d.familles.filter((f) => !famille || f.code === famille).map((f) => ({
      ...f,
      cellules: f.cellules.filter((c) => (!sous || c.code === sous) && (!filtre || c.etat === filtre)
        && (!nature || aPourNature(c, nature))
        && (!restriction || c.entrees.some((e) => e.type === "registre" && restriction.has(e.ref)))
        && (!sources || c.entrees.some((e) => e.type === "registre" && sources.has(e.ref))
          || (terme && normaliser([d.code, d.nom, f.code, f.nom, c.code, c.nom].join(" ")).includes(terme)))),
    })).filter((f) => f.cellules.length),
  })).filter((d) => d.familles.length);
  const resultats = familles.flatMap((d) => d.familles.flatMap((f) => f.cellules));
  const entrees = resultats.flatMap((c) => c.entrees);
  const references = new Set(entrees.filter((e) => e.type === "registre" && (!sources || sources.has(e.ref))
    && (!nature || natures.get(e.ref)?.some((n) => (n.code ?? "inconnue") === nature))).map((e) => e.ref));
  const publications = new Set(entrees.filter((e) => e.type === "publication" && e.etat === "publie").map((e) => e.ref));
  const celluleComplete = choisie && choisie.matrice === matrice && resultats.some((c) => c.code === choisie?.code)
    ? cellules.get(choisie.code) ?? null : null;
  // Axes croisés : la fiche d'une cellule mixte n'ouvre que les références retenues ; les autres restent comptées.
  // Mémorisée : une nouvelle cellule à chaque rendu relancerait l'effet des emprises sans fin (P1 Codex, #823).
  const cellule = useMemo(() => celluleComplete && restreindreCellule(celluleComplete, restriction), [celluleComplete, restriction]);
  const horsSelection = celluleComplete && cellule ? celluleComplete.entrees.length - cellule.entrees.length : 0;

  // Les objets de la matrice changent avec le territoire. Un ancien aperçu ne peut donc
  // afficher une emprise du territoire précédent après une réponse asynchrone.
  const apercu = [survol, focus].find((c) => c && resultats.includes(c)) ?? cellule;
  const totaux = compterCellules(resultats);
  useEffect(() => {
    if (!visible || !apercu || etat.etat !== "pret") { onEmprises(null); return; }
    const emprises = apercu.entrees.filter((e) => e.type === "publication" && e.etat === "publie").map((e) => etat.r.emprises?.[e.ref]).filter((g) => !!g);
    onEmprises(emprises.length ? emprises : null);
  }, [apercu, etat, onEmprises, visible]);
  useEffect(() => () => onEmprises(null), [onEmprises]);

  if (etat.etat === "attente") return <div className="gd-source-vide" data-gd-dispo-sans-territoire><p><strong>Aucun territoire sélectionné</strong></p><p>Choisissez un pays ou une unité dans la barre territoriale : la matrice se calcule pour ce territoire.</p></div>;
  if (etat.etat === "chargement") return <p role="status">Calcul de la matrice…</p>;
  if (etat.etat === "erreur") return <div role="alert"><p>Impossible de calculer la matrice.</p><p>{etat.message}</p><button type="button" onClick={relancer}>Réessayer</button></div>;
  if (!matrice) return <div className="gd-source-vide" data-gd-dispo-vide><p><strong>Registre absent de la base</strong></p><p>La matrice se calcule à partir du registre universel chargé en base par la chaîne d’import ; l’interface n’en garde aucune copie.</p></div>;

  return <div className="gd-dispo" data-gd-dispo>
    <span className="sr-only" translate="no" data-gd-dispo-territoire>{matrice.territoire.nom}</span>
    {!etat.r.correspondances && <p role="note" data-gd-dispo-sans-correspondances>Correspondances des fiches absentes de la base : aucune donnée publiée n’est rattachée, aucun territoire déclaré n’est interprété.</p>}
    <ul className="gd-dispo-legende" aria-label="Légende des états">
      {ETATS_DISPONIBILITE.map((e) => <li key={e} data-etat={e}><Pastille etat={e} /> <span>{LIBELLES_ETATS_DISPONIBILITE[e]}</span> <span className="gd-dispo-nombre" data-gd-dispo-total={e}>{totaux[e]}</span></li>)}
    </ul>
    <label>Afficher<select value={filtre} onChange={(e) => setFiltre(e.target.value as typeof filtre)} data-gd-dispo-filtre>
      <option value="">Tous les états</option>
      {ETATS_DISPONIBILITE.map((e) => <option key={e} value={e}>{LIBELLES_ETATS_DISPONIBILITE[e]}</option>)}
    </select></label>
    {!resultats.length && <p>Aucune sous-famille ne correspond aux filtres.</p>}
    <p role="status" data-gd-dispo-comptes>{references.size} <span>{references.size === 1 ? "Référence" : "Références"}</span> · {resultats.length} <span>{resultats.length === 1 ? "Sous-famille" : "Sous-familles"}</span> · {publications.size} <span>{publications.size === 1 ? "Version publiée" : "Versions publiées"}</span></p>
    {erreurProjections && <div role="alert"><p>Impossible de lire les regroupements.</p>
      <button type="button" onClick={relancerProjections}>Réessayer</button></div>}
    {regroupement !== "domaine" && !projections && !erreurProjections && <p role="status">Regroupements indisponibles pour ce registre.</p>}
    {regroupement === "domaine" && metier && <label>Classement des domaines
      <select value={projectionMetier ? "metier" : "natif"} onChange={(e) => setProjectionMetier(e.target.value === "metier")}>
        <option value="natif">Taxonomie native</option><option value="metier">Domaines métier</option>
      </select>
    </label>}
    {cellule && <FicheSousFamille cellule={cellule} horsSelection={horsSelection} matrice={matrice} onFermer={() => setChoisie(null)} onOuvrir={onOuvrir} natures={natures} />}
    <div className={regroupement === "domaine" ? "gd-dispo-arbre gd-dispo-domaines" : "gd-dispo-arbre"}>
      {regroupement === "domaine" && metier && projectionMetier ? metier.domaines.map((d) => {
        const liens = new Map(d.rattachements.map((lien) => [lien.sousFamille, lien]));
        const correspondances = resultats.filter((c) => liens.has(c.code));
        return correspondances.length > 0 && <details key={d.code} data-gd-dispo-metier={d.code}>
          <SommaireSimple><strong translate="no">{d.code} — {d.nom}</strong> <Comptes comptes={compterCellules(correspondances)} /></SommaireSimple>
          {rendreCellules(correspondances, liens)}
        </details>;
      }) : regroupement === "domaine" ? familles.map((d) =>
        <details key={d.code} data-gd-dispo-domaine={d.code}>
          <SommaireSimple><strong translate="no">{d.code} — {d.nom}</strong>
            <span className="gd-dispo-aperçu-familles" translate="no">{d.familles.map((f) => f.code + " " + f.nom).join(" · ")}</span>
            <Comptes comptes={compterCellules(d.familles.flatMap((f) => f.cellules))} />
          </SommaireSimple>
          {d.familles.map(rendreFamille)}
        </details>
      ) : regroupement === "famille" ? projections?.referentiels?.map((r) =>
        <details key={r.nom}><SommaireSimple><span translate="no">{r.nom}</span></SommaireSimple>
          <p translate="no">{r.referentiel}</p>
          {rendreCellules(resultats.filter((c) => r.sousFamilles.includes(c.code)))}
        </details>
      ) : projections?.natures?.filter((n) => !nature || nature === (n.code ?? "inconnue")).map((n) =>
        <details key={n.code ?? "inconnue"}><SommaireSimple>{n.libelle ?? "Nature inconnue"}</SommaireSimple>
          {rendreCellules(resultats.filter((c) => aPourNature(c, n.code ?? "inconnue")))}
        </details>
      )}
    </div>
  </div>;

  function rendreFamille(f: (typeof familles)[number]["familles"][number]) {
    return <details key={f.code} className="gd-dispo-famille" data-gd-dispo-famille={f.code}>
      <SommaireSimple><span translate="no">{f.code} — {f.nom}</span> <Comptes comptes={compterCellules(f.cellules)} /></SommaireSimple>
      {rendreCellules(f.cellules)}
    </details>;
  }

  function rendreCellules(liste: readonly CelluleDisponibilite[], liens?: ReadonlyMap<string, { famille: string; regle: string; etat: string }>) {
    return <ul className="gd-dispo-cellules">{liste.map((c) => {
      const lien = liens?.get(c.code);
      return <li key={c.code}>
        <button type="button" aria-pressed={cellule?.code === c.code} onClick={() => { if (matrice) setChoisie({ code: c.code, matrice }); }}
          onPointerEnter={(e) => { if (e.pointerType !== "touch") setSurvol(c); }} onPointerLeave={() => setSurvol(null)}
          onFocus={() => { setSurvol(null); setFocus(c); }} onBlur={() => setFocus(null)}
          data-gd-dispo-sous-famille={c.code} data-etat={c.etat}>
          <Pastille etat={c.etat} /> <span translate="no">{c.code} — {c.nom}</span> <span className="gd-dispo-etat">{LIBELLES_ETATS_DISPONIBILITE[c.etat]}</span>
        </button>
        {lien && <small translate="no">{lien.famille} · {lien.regle} · {lien.etat}</small>}
      </li>;
    })}</ul>;
  }

}

/** Entrées d'une cellule ouvrables sous la restriction des axes croisés (les publications restent visibles). */
export function restreindreCellule(cellule: CelluleDisponibilite, restriction: ReadonlySet<string> | null | undefined): CelluleDisponibilite {
  return restriction ? { ...cellule, entrees: cellule.entrees.filter((e) => e.type !== "registre" || restriction.has(e.ref)) } : cellule;
}

function FicheSousFamille({ cellule, horsSelection, matrice, onFermer, onOuvrir, natures }: { cellule: CelluleDisponibilite; horsSelection: number; matrice: MatriceDisponibilite; onFermer: () => void; onOuvrir: (type: "registre" | "publication", id: string) => void; natures: ReadonlyMap<string, { code: string | null; provenance: string }[]> }) {
  return <section className="gd-dispo-fiche" aria-label="Fiche de la sous-famille" data-gd-dispo-fiche={cellule.code}>
    <h3><span translate="no">{cellule.code} — {cellule.nom}</span></h3>
    <p><Pastille etat={cellule.etat} /> <strong>{LIBELLES_ETATS_DISPONIBILITE[cellule.etat]}</strong></p>
    {horsSelection > 0 && <p data-gd-source-hors-selection>{horsSelection} <span>références hors de la sélection croisée ne sont pas affichées.</span></p>}
    {!cellule.entrees.length && <p>Aucune source n’est répertoriée pour cette sous-famille : sa disponibilité est inconnue, pas absente.</p>}
    {cellule.etat === "aucun" && cellule.entrees.length > 0 && <p>Aucune source répertoriée ne couvre ce territoire : la disponibilité y est inconnue, pas absente.</p>}
    {cellule.entrees.some((e) => e.type === "publication" && e.etat !== "hors-territoire") && <p>Emprises des données publiées affichées sur la carte.</p>}
    <ol className="gd-dispo-sources">
      {cellule.entrees.map((e) => {
        const p = e.type === "publication" ? matrice.publications[e.ref] : undefined;
        const s = e.type === "registre" ? matrice.sources[e.ref] : undefined;
        const droits = p?.droits ?? s?.droits;
        const commercial = p?.commercial ?? s?.commercial;
        const url = lienHttps(s?.urlDocumentaire ?? null);
        return <li key={`${e.type}-${e.ref}`} data-gd-dispo-entree={e.ref} data-etat={e.etat}>
          <p><Pastille etat={e.etat} /> <strong translate="no">{p ? p.titre : s ? `${s.producteur} — ${s.jeuOuService}` : e.ref}</strong></p>
          <dl>
            <dt>Nature</dt><dd>{p ? "Donnée publiée dans Fadi" : "Registre documentaire"}</dd>
            <dt>État</dt><dd>{LIBELLES_ETATS_DISPONIBILITE[e.etat]}</dd>
            <dt>Motif</dt><dd>{LIBELLES_MOTIFS_DISPONIBILITE[e.motif]}</dd>
            <dt>Producteur</dt><dd translate="no">{p?.producteur ?? s?.producteur}</dd>
            <dt>Millésime</dt><dd translate={p?.millesime ? "no" : undefined}>{p?.millesime ?? "non évalué"}</dd>
            {p && <><dt>Version de données</dt><dd translate="no">{p.libelleVersion}</dd></>}
            <dt>Licence</dt><dd translate="no">{p?.licence ?? s?.licenceIndicative}</dd>
            {s && <><dt>Territoire déclaré</dt><dd translate="no">{s.territoireDeclare}</dd><dt>Niveau de preuve</dt><dd translate="no">{s.niveauPreuve}</dd></>}
            {s && !!natures.get(e.ref)?.length && <dt>Provenance du rattachement</dt>}
            {s && natures.get(e.ref)?.map((n) => <dd key={n.code ?? ""} translate="no">{n.provenance}</dd>)}
            {e.justification && <><dt>Rattachement</dt><dd translate="no">{e.justification}</dd></>}
            {commercial && <><dt>Usage commercial</dt><dd data-gd-dispo-commercial={commercial.etat}>{LIBELLES_EXPLOITATION_COMMERCIALE[commercial.motif]}</dd></>}
            {droits && <><dt>Droits par usage</dt><dd><ul className="gd-droits">{USAGES.map((u) => <li key={u} data-droit={droits[u]}>{LIBELLES_USAGES[u]} : {etatDroit(droits[u])}</li>)}</ul></dd></>}
          </dl>
          <button type="button" onClick={() => onOuvrir(e.type, e.ref)}>{e.type === "registre" ? "Ouvrir dans le registre" : "Ouvrir la version publiée"}</button>
          {url && <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Voir la documentation</a>}
        </li>;
      })}
    </ol>
    <button type="button" onClick={onFermer}>Fermer la fiche</button>
  </section>;
}
