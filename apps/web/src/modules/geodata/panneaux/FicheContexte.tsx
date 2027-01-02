import { NOMS_CATEGORIES, NOMS_RUBRIQUES, type EntreeCatalogue, type ResultatAnalyse, type RubriqueAnalyse } from "@parcours/geodata-model";
import { PreuveAnalyse, ReferencesAnalyse, sourcesAnalyse } from "./PreuveAnalyse";
import { valeurExacte } from "./diagramme/Valeur";

/** Nombre écrit en français : la traduction de l'affichage le convertit. */
const nombre = (v: number, decimales = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: decimales });
const enNombre = (r: RubriqueAnalyse | undefined) => (typeof r?.valeur === "number" ? r.valeur : null);
/** Part écrite sans jamais annoncer 0 % ni 100 % quand elle ne l'atteint pas. */
const part = (v: number) => nombre(v > 0 && v < 100 ? Math.min(99.9, Math.max(0.1, v)) : v, 1);

function Mesure({ v, unite }: { v: number; unite: string | null }) {
  const km = unite === "m" && v >= 1000;
  return <><span>{unite === "%" ? part(v) : nombre(km ? v / 1000 : v, km ? 1 : 0)}</span>{unite && <span translate="no">{"\u00a0"}{km ? "km" : unite}</span>}</>;
}

/** Catégorie écrite par la source : son nom en clair s'il est connu, sinon la valeur telle quelle. */
function Categorie({ objet }: { objet: string }) {
  const nom = NOMS_CATEGORIES[objet];
  return nom ? <span>{nom}</span> : <span translate="no">{objet.slice(objet.indexOf("=") + 1)}</span>;
}

/** Barres comparées à la plus grande : longueur des voies ou emprise au sol des bâtiments. */
function Barres({ mesures, nombres }: { mesures: readonly RubriqueAnalyse[]; nombres: readonly RubriqueAnalyse[] }) {
  const max = Math.max(...mesures.map((r) => enNombre(r) ?? 0), 1);
  return <ul className="gd-fiche-categories">{mesures.map((r) => {
    const v = enNombre(r) ?? 0, n = enNombre(nombres.find((x) => x.objet === r.objet));
    return <li key={r.objet}>
      <span className="gd-categorie-nom"><Categorie objet={r.objet!} />{n !== null && <small>{" "}<span>{nombre(n)}</span>{" "}<span>{n > 1 ? "bâtiments" : "bâtiment"}</span></small>}</span>
      <b><Mesure v={v} unite={r.unite} /></b>
      <i aria-hidden="true" style={{ width: `${100 * v / max}%` }} />
    </li>;
  })}</ul>;
}

/** « 3 atteints sur 11 ». */
const atteints = (n: number, total: number) => `${nombre(n)} ${n > 1 ? "atteints" : "atteint"} sur ${nombre(total)}`;

/** Une ligne par sous-famille du registre ; le plus proche précise la ligne au-dessus. */
function SousFamille({ nom, rubriques }: { nom: string; rubriques: readonly RubriqueAnalyse[] }) {
  const compte = rubriques.find((r) => ["objets-zone", "zonages-zone", "equipements-atteints"].includes(r.id)), n = enNombre(compte);
  const total = enNombre(rubriques.find((r) => r.id === "equipements-rattaches"));
  const proche = enNombre(rubriques.find((r) => r.id === "plus-proche")), nomProche = rubriques.find((r) => r.id === "plus-proche-nom")?.valeur;
  return <>
    <dt translate={total === null ? undefined : "no"}>{nom}</dt>
    {n === null ? <dd><span>Non évalué</span><br /><small>{compte?.motif}</small></dd>
      : <dd className="gd-analyse-valeur">{total === null ? <><span>{nombre(n)}</span> <span>dans la zone</span></> : <span>{atteints(n, total)}</span>}</dd>}
    {proche !== null && <><dt className="gd-precision">Le plus proche</dt>
      <dd className="gd-precision">{typeof nomProche === "string" && <><span translate="no">{nomProche}</span>{", "}</>}<Mesure v={proche} unite="m" /></dd></>}
    {rubriques.filter((r) => r.id === "part-couverte").map((r, i) => <div className="gd-ligne" key={i}>
      <dt className="gd-precision">{NOMS_RUBRIQUES[r.id]}</dt><dd className="gd-precision"><Mesure v={enNombre(r) ?? 0} unite="%" /></dd></div>)}
  </>;
}

const TITRES: Partial<Record<ResultatAnalyse["analyse"], string>> = {
  "hiérarchie routière": "Longueur dans la zone, par catégorie écrite par la source",
  "usages des bâtiments": "Emprise au sol dans la zone, par usage écrit par la source",
};
/** Motif écrit par le serveur quand une sous-famille n'a aucune source (`objets-sources.ts`). */
const SANS_SOURCE = "Aucune source publiée et autorisée ne touche la zone.";
const BARRES = ["voies-categorie", "batiments-usage-emprise"], SANS_LIGNE = [...BARRES, "batiments-usage"];

/** Corps commun : catégories comparées en barres, lignes par sous-famille ou catégorie, totaux, puis preuve. */
export function CorpsContexte({ analyse }: { analyse: ResultatAnalyse }) {
  const sources = sourcesAnalyse(analyse);
  const notes = [...new Set(analyse.rubriques.flatMap((r) => r.manques))];
  const de = (id: string) => analyse.rubriques.filter((r) => r.id === id);
  const mesures = BARRES.flatMap(de);
  const familles = [...new Set(analyse.rubriques.filter((r) => r.objet && !SANS_LIGNE.includes(r.id)).map((r) => r.objet!))];
  const totaux = analyse.rubriques.filter((r) => !r.objet);
  // Les sous-familles sans aucune source tiennent sur une ligne : le même motif n'est pas répété.
  const sansSource = familles.filter((f) => analyse.rubriques.filter((r) => r.objet === f).every((r) => r.motif === SANS_SOURCE));
  return <>
    {mesures.length > 0 && <><p>{TITRES[analyse.analyse]}</p><Barres mesures={mesures} nombres={de("batiments-usage")} /></>}
    <dl>
      {analyse.mention && <><dt>Portée juridique</dt><dd>Non réglementaire</dd></>}
      {familles.filter((f) => !sansSource.includes(f)).map((f) => <div className="gd-ligne" key={f}><SousFamille nom={f} rubriques={analyse.rubriques.filter((r) => r.objet === f)} /></div>)}
      {sansSource.length > 0 && <><dt>Non évalué<br /><small>Sans source publiée sur la zone</small></dt><dd>{sansSource.map((f) => <div key={f}>{f}</div>)}</dd></>}
      {totaux.map((r) => r.id !== "equipements-rattaches" && <div className="gd-ligne" key={r.id}><dt>{NOMS_RUBRIQUES[r.id]}</dt>
        {r.etat === "non évalué" ? <dd><span>Non évalué</span><br /><small>{r.motif}</small></dd>
          : <dd className="gd-analyse-valeur">{r.id === "equipements-atteints" ? <span>{atteints(enNombre(r) ?? 0, enNombre(totaux.find((t) => t.id === "equipements-rattaches")) ?? 0)}</span>
            : <Mesure v={enNombre(r) ?? 0} unite={r.unite} />}</dd>}</div>)}
      <dt>Portée</dt><dd>{analyse.portee?.genre === "point" ? "Depuis un point à l’intérieur de la zone" : "Contour exact de la zone"}</dd>
      <PreuveAnalyse analyse={analyse} sources={sources} />
      <dt>Droits</dt><dd>Usages vérifiés</dd>
    </dl>
    {notes.map((n) => <p key={n}>{n}</p>)}
    <ReferencesAnalyse analyse={analyse} sources={sources}>
      {analyse.rubriques.map((r, i) => typeof r.valeur === "number" && r.unite && !Number.isInteger(r.valeur) && <p key={i}>
        <span>{NOMS_RUBRIQUES[r.id]}</span>{r.objet && <>{", "}{r.objet.includes("=") ? <Categorie objet={r.objet} /> : <span>{r.objet}</span>}</>}<br />
        <span>Valeur exacte</span> <span translate="no">{typeof r.valeur === "number" ? valeurExacte(r.valeur) : String(r.valeur)} {r.unite}</span></p>)}
    </ReferencesAnalyse>
  </>;
}

/** Fiches du contexte, lues sans saisie. */
export function FicheContexte({ ligne, analyse }: { ligne: EntreeCatalogue; analyse: ResultatAnalyse }) {
  return <aside data-gd-analyse={analyse.analyse}>
    <strong>{ligne.domaine}</strong>
    <h3>{ligne.famille}</h3>
    <CorpsContexte analyse={analyse} />
  </aside>;
}
