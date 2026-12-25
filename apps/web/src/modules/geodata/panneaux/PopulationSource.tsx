/**
 * Vue « Population » de l'onglet Source (PLA-130) : jeux HCP/RGPH, WorldPop et GHSL, chacun publié avec sa source ou
 * refusé avec son motif ; comparaison des quatre niveaux du recensement ; lecture par nom d'unité ou à un point.
 * L'estimation d'une cellule est affichée à part : elle ne remplace ni ne complète une population légale.
 */
import { useEffect, useState } from "react";
import {
  CONTOUR_NON_DISPONIBLE, libelleAbsence, libelleRefusPopulation, LIBELLES_USAGES, lireCoordonnees, lireCouverture, NIVEAUX_POPULATION,
  nomJeuPopulation, phraseSansContour, type CouvertureCommunes, type EstimationPopulation, type JeuPopulation, type JeuxPopulationRecus, type NiveauPopulation, type RapprochementPopulation,
  type UnitePopulation,
} from "@parcours/geodata-model";
import { api } from "../client";

// Effectifs et estimations sans décimale : le modèle d'une cellule n'a pas cette précision.
const NOMBRE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const NIVEAUX = Object.keys(NIVEAUX_POPULATION) as NiveauPopulation[];

export function JeuxPopulation({ jeux }: { jeux: readonly JeuPopulation[] }) {
  return <ul className="gd-population-jeux">
    {jeux.map((j) => <li key={j.cle} data-gd-population-jeu={j.cle} data-etat={j.etat}>
      <strong>{nomJeuPopulation(j)}</strong>{" · "}<span>{j.etat === "publie" ? "Publié" : "Refusé"}</span>
      {j.source ? <dl>
        <dt>Source</dt><dd translate="no">{j.source.fournisseur}</dd>
        <dt>Version</dt><dd translate="no">{j.source.version}</dd>
        <dt>Licence</dt><dd translate="no">{j.source.licence}</dd>
        <dt>Attribution</dt><dd translate="no">{j.source.attribution}</dd>
      </dl> : <p data-gd-population-motif={j.motif}>
        <span>{libelleRefusPopulation(j.motif ?? "source-absente")}</span>
        {j.usage && <>{" · "}<span>{LIBELLES_USAGES[j.usage]}</span></>}
      </p>}
    </li>)}
  </ul>;
}

export function ComparaisonNiveaux({ r }: { r: RapprochementPopulation }) {
  if (r.etat === "refuse") return <p data-gd-population-rapprochement="refuse">{libelleRefusPopulation(r.motif)}</p>;
  return <div data-gd-population-rapprochement="publie">
    <table>
      <thead><tr><th scope="col">Niveau</th><th scope="col">Unités</th><th scope="col">Effectif</th></tr></thead>
      <tbody>{NIVEAUX.map((n) => <tr key={n}>
        <th scope="row">{NIVEAUX_POPULATION[n]}</th>
        <td>{NOMBRE.format(r.niveaux[n].unites)}</td>
        <td>{r.niveaux[n].effectif === null ? <span>Somme non évaluée : des unités sont sans valeur</span> : <span>{NOMBRE.format(r.niveaux[n].effectif)}</span>}</td>
      </tr>)}</tbody>
    </table>
    <p>{r.concordance === null ? "Concordance non évaluée." : r.concordance
      ? "Le Royaume, les régions et les provinces donnent le même effectif."
      : "Les effectifs du Royaume, des régions et des provinces diffèrent."}</p>
    {r.ecartCommunes === null ? <p data-gd-population-ecart="non-evalue">Écart entre le Royaume et la somme des communes : non évalué.</p> : r.ecartCommunes !== 0 && <p>
      <span>{`Écart entre le Royaume et la somme des communes, non réparti : ${NOMBRE.format(r.ecartCommunes)}`}</span>
    </p>}
  </div>;
}

export function UnitesPopulation({ unites, tronque }: { unites: readonly UnitePopulation[]; tronque: boolean }) {
  if (unites.length === 0) return <p>Aucune unité du recensement publié ne correspond.</p>;
  return <>
    <ul className="gd-population-unites">
      {unites.map((u) => <li key={`${u.versionId}:${u.code}`} data-gd-population-unite={u.code}>
        <strong translate="no">{u.nom}</strong>{" · "}<span>{NIVEAUX_POPULATION[u.niveau]}</span>
        {u.ancetres[0] && <small translate="no">{` (${u.ancetres[0].nom})`}</small>}
        <br />
        {u.population === null ? <span>{libelleAbsence(u.motifAbsence ?? "non-evaluee")}</span>
          : <><span>{NOMBRE.format(u.population)}</span>{" "}<span>{u.unite}</span><span translate="no">{`, ${u.periode}`}</span></>}
      </li>)}
    </ul>
    {tronque && <p>Liste incomplète : précisez le nom.</p>}
  </>;
}

/** Communes du recensement sans contour publié : celles du nom cherché, puis leur nombre, sous les résultats. */
export function CouverturePopulation({ c }: { c: CouvertureCommunes }) {
  return <>
    {c.trouvees.length > 0 && <ul className="gd-population-unites">
      {c.trouvees.map((t) => <li key={t.code} data-gd-population-sans-contour={t.code}>
        <strong translate="no">{t.nom}</strong>{" · "}<span>{NIVEAUX_POPULATION.communes}</span>
        {t.parent && <small translate="no">{` (${t.parent})`}</small>}
        <br /><span>{CONTOUR_NON_DISPONIBLE}</span>
      </li>)}
    </ul>}
    {c.sansContour !== null && c.sansContour > 0 && <p data-gd-population-couverture={c.sansContour}>{phraseSansContour(c.sansContour)}</p>}
  </>;
}

export function EstimationPoint({ e }: { e: EstimationPopulation }) {
  return <div data-gd-population-estimation={e.etat}>
    <h4>Estimation de la cellule</h4>
    {e.etat === "refuse" ? <p>{libelleRefusPopulation(e.motif)}</p> : <>
      <p>{e.valeur === null ? <span>Aucune donnée dans cette cellule</span> : <><span>{NOMBRE.format(e.valeur)}</span>{" "}<span>{e.unite}</span></>}</p>
      <p>Estimation d’un modèle : elle ne remplace pas la population légale.</p>
      {e.precision && <p translate="no">{e.precision}</p>}
    </>}
  </div>;
}

type Lecture = { etat: "chargement" } | { etat: "erreur" } | { etat: "pret"; r: JeuxPopulationRecus };
type Resultat = { unites: readonly UnitePopulation[]; tronque: boolean; estimation: EstimationPopulation | null; couverture: CouvertureCommunes };

export function PopulationSource() {
  const [lecture, setLecture] = useState<Lecture>({ etat: "chargement" });
  const [essai, setEssai] = useState(0);
  const [saisie, setSaisie] = useState("");
  const [demande, setDemande] = useState<{ texte: string; n: number } | null>(null);
  const [resultat, setResultat] = useState<Resultat | "chargement" | "erreur" | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    setLecture({ etat: "chargement" });
    api.population().then((r) => { if (vivant) setLecture({ etat: "pret", r }); }).catch(() => { if (vivant) setLecture({ etat: "erreur" }); });
    return () => { vivant = false; };
  }, [essai]);
  useEffect(() => {
    if (!demande) return;
    let vivant = true;
    const lue = lireCoordonnees(demande.texte);
    if (!lue.ok && lue.refus !== "pas-de-coordonnees") { setMotif(lue.message); setResultat(null); return; }
    if (!lue.ok && demande.texte.length < 2) { setMotif("Saisissez au moins deux lettres du nom."); setResultat(null); return; }
    setMotif(null);
    setResultat("chargement");
    const appel: Promise<Resultat> = lue.ok
      ? api.populationAuPoint(lue.point.lon, lue.point.lat).then((r) => ({ unites: r.unites, tronque: false, estimation: r.estimation, couverture: lireCouverture(r.couverture) }))
      : api.populationParNom(demande.texte).then((r) => ({ unites: r.unites, tronque: r.tronque, estimation: null, couverture: lireCouverture(r.couverture) }));
    appel.then((r) => { if (vivant) setResultat(r); }).catch(() => { if (vivant) setResultat("erreur"); });
    return () => { vivant = false; };
  }, [demande]);

  return <section aria-label="Population" data-gd-population>
    <p>Population légale du recensement et estimations. Un jeu sans droit d’usage qualifié reste refusé, avec son motif.</p>
    {lecture.etat === "chargement" && <p role="status">Lecture des jeux de population…</p>}
    {lecture.etat === "erreur" && <div role="alert"><p>Impossible de lire les jeux de population.</p><button type="button" onClick={() => setEssai((n) => n + 1)}>Réessayer</button></div>}
    {lecture.etat === "pret" && <>
      <JeuxPopulation jeux={lecture.r.jeux} />
      <h4>Comparaison des niveaux du recensement</h4>
      <ComparaisonNiveaux r={lecture.r.rapprochement} />
    </>}
    <form className="gd-source-filtres" onSubmit={(e) => { e.preventDefault(); setDemande((d) => ({ texte: saisie.trim(), n: (d?.n ?? 0) + 1 })); }}>
      <div className="gd-population-champ">
        <label>Nom d’une unité ou coordonnées<input type="search" value={saisie} maxLength={80} onChange={(e) => setSaisie(e.target.value)} aria-describedby="gd-population-exemple" data-gd-population-saisie /></label>
        <p id="gd-population-exemple" className="gd-discret" data-gd-population-exemple>Exemple fictif : Ville A, ou lon 1.5 lat 2.5</p>
      </div>
      <button type="submit" data-gd-population-lire>Lire la population</button>
    </form>
    {motif && <p role="alert">{motif}</p>}
    {resultat === "chargement" && <p role="status">Lecture de la population…</p>}
    {resultat === "erreur" && <p role="alert">Impossible de lire la population. Réessayez.</p>}
    {resultat && typeof resultat === "object" && <>
      <UnitesPopulation unites={resultat.unites} tronque={resultat.tronque} />
      <CouverturePopulation c={resultat.couverture} />
      {resultat.estimation && <EstimationPoint e={resultat.estimation} />}
    </>}
  </section>;
}
