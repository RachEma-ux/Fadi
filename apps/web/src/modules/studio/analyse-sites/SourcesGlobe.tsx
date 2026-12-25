import { Fragment, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "../../../components/Icon";
import { apiRequest, ApiError } from "../../../lib/api";
import { LOCALE } from "../../../lib/i18n";
import { adresseVersion, ABSENT, attributsDuVolet, libelleTheme, voletsDeclares, VOLETS_GLOBE, type Catalogue, type CatalogueActif, type NoticeGlobe } from "./catalogue-globe";
import type { EtatGlobe } from "./etat-globe";
import { VersionCatalogue } from "./VersionCatalogue";
import "./section-pliee.css";

const categories = { bld: "Buildings", geo: "Geography", env: "Environment" } as const;

/**
 * Une seule reprise, et seulement sur un échec passager : une réponse 4xx (route absente, droit refusé) est la réponse du
 * serveur, la redemander ne fait qu'ajouter un aller-retour à l'ouverture de l'onglet (première ouverture au téléphone).
 * Un 429 qui donne un délai ne se reprend pas seul : l'écran dit d'attendre ce délai.
 */
export function reprendreLectureCatalogue(echecs: number, erreur: unknown): boolean {
  const definitive = erreur instanceof ApiError && erreur.status >= 400 && erreur.status < 500 && erreur.status !== 408
    && (erreur.status !== 429 || !!erreur.attendreSecondes);
  return echecs < 1 && !definitive;
}

const motifs = {
  aucun_import: "Aucune source n’a encore été chargée sur ce serveur.",
  en_cours: "Les sources arrivent sur ce serveur : la liste s’affichera d’elle-même.",
  non_consultable: "Les sources du catalogue ne sont pas consultables pour le moment.",
} as const;
/** Pendant l'import du serveur, la liste se complète seule. */
const RELECTURE_IMPORT = 10_000;

const cleActif = ["studio05", "catalogue-actif"];

interface Choix { etat: EtatGlobe; modifier: (changement: Partial<EtatGlobe>) => void }

/** Pourquoi le catalogue ne se lit pas. Un nouvel essai attend le délai que le serveur demande. */
function CatalogueNonLu({ erreur, reessayer }: { erreur: unknown; reessayer: () => void }) {
  const statut = erreur instanceof ApiError ? erreur.status : null;
  const delai = erreur instanceof ApiError ? erreur.attendreSecondes ?? 0 : 0;
  const [attend, definirAttend] = useState(delai > 0);
  useEffect(() => {
    if (!delai) return;
    const minuterie = setTimeout(() => definirAttend(false), delai * 1000);
    return () => clearTimeout(minuterie);
  }, [delai]);
  return <section>
    <h3>Sources du catalogue</h3>
    <p role="alert">{statut === 403 ? "Ce compte n’a pas le droit de lire le catalogue."
      : statut === 404 ? "Le catalogue est absent de ce serveur."
        : statut === 429 ? "Trop de demandes en peu de temps : le serveur demande d’attendre."
          : "Le catalogue n’a pas pu être lu."}</p>
    {delai > 0 && <p role="status">{attend ? `Nouvel essai possible dans ${delai} s.` : "Vous pouvez réessayer."}</p>}
    {statut !== 403 && <button disabled={attend} onClick={reessayer}>Réessayer le catalogue</button>}
  </section>;
}

/** L'étude relit la version du catalogue où ses choix ont été faits ; sans choix, le catalogue actif. */
export function SourcesGlobe({ etat, modifier }: Choix) {
  const epingle = etat.catalogue;
  const cache = useQueryClient();
  const lecture = useQuery({
    queryKey: epingle ? ["studio05", "catalogue", epingle.id, epingle.revision] : cleActif,
    // Un choix dans le catalogue affiché l'épingle : la version est déjà lue, l'écran ne repasse pas par un chargement.
    initialData: () => {
      const actif = cache.getQueryData<CatalogueActif>(cleActif);
      const reference = actif?.catalogue?.reference.catalogue;
      return epingle && reference?.id === epingle.id && reference.revision === epingle.revision ? actif : undefined;
    },
    initialDataUpdatedAt: () => cache.getQueryState(cleActif)?.dataUpdatedAt,
    queryFn: ({ signal }): Promise<CatalogueActif> => epingle
      ? apiRequest<Catalogue>(adresseVersion(epingle), { signal })
        .then(catalogue => ({ catalogue }))
      : apiRequest<CatalogueActif>("/studio05/api/catalogues/actif", { signal }),
    retry: reprendreLectureCatalogue,
    refetchInterval: ({ state: { data } }) =>
      data && (data.catalogue ? data.chargement : data.motif === "en_cours") ? RELECTURE_IMPORT : false,
  });
  if (epingle && lecture.error instanceof ApiError && lecture.error.status === 404) return <section>
    <h3>Sources du catalogue</h3>
    <p role="status">La version du catalogue retenue par l’étude n’est plus disponible.</p>
    <button onClick={() => modifier({ catalogue: null, pays: "", notice: "" })}>Passer au catalogue actuel</button>
  </section>;
  if (lecture.isError) return <CatalogueNonLu key={lecture.errorUpdatedAt} erreur={lecture.error} reessayer={() => void lecture.refetch()} />;
  if (lecture.isPending) return <p role="status">Chargement du catalogue…</p>;
  const { catalogue } = lecture.data;
  if (!catalogue) return <section>
    <h3>Sources du catalogue</h3>
    <p role="status">Aucun catalogue du globe disponible.</p>
    <p>{motifs[lecture.data.motif]}</p>
  </section>;
  return <Notices catalogue={catalogue} chargement={lecture.data.chargement} etat={etat} modifier={modifier} />;
}

const nombre = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/** Ce que la source déclare des bâtiments, des parcelles et de la voirie ; rien n'est déduit de ses autres champs. */
function Attributs({ notice }: { notice: NoticeGlobe }) {
  const declares = voletsDeclares(notice);
  const [choisi, setChoisi] = useState(declares[0]);
  if (!choisi) return <p>Aucun attribut de bâtiment, de parcelle ou de voirie déclaré par cette source.</p>;
  const attributs = attributsDuVolet(notice, choisi), absents = attributs.filter(a => a.etat === ABSENT);
  return <>
    <div className="as-tools as-volets" role="group" aria-label="Attributs déclarés par la source">
      {(Object.keys(VOLETS_GLOBE) as (keyof typeof VOLETS_GLOBE)[]).map(v =>
        <button key={v} aria-pressed={choisi === v} onClick={() => setChoisi(v)}>{VOLETS_GLOBE[v]}</button>)}
    </div>
    {declares.includes(choisi)
      ? <dl>
        {attributs.filter(a => a.etat !== ABSENT).map(a => <Fragment key={a.nom}><dt>{a.nom}</dt><dd>{a.etat}</dd></Fragment>)}
        {absents.length > 0 && <><dt>{ABSENT}</dt><dd>{absents.map((a, i) => <Fragment key={a.nom}>{i > 0 && ", "}<span>{a.nom}</span></Fragment>)}</dd></>}
      </dl>
      : <p>Aucun attribut déclaré par cette source dans ce volet.</p>}
  </>;
}

function Notices({ catalogue, chargement, etat, modifier }: Choix & { catalogue: Catalogue; chargement?: { chargees: number; total: number } | undefined }) {
  const { categorie, pays } = etat;
  const [theme, setTheme] = useState("");
  const { id, revision } = catalogue.reference.catalogue;
  const choisir = (changement: Partial<EtatGlobe>) => modifier({ catalogue: { id, revision }, ...changement });
  // Les filtres ne proposent que ce que les notices déclarent : ni catégorie ni thème deviné.
  const retirees = new Set(catalogue.retirees);
  const categorisees = Boolean(categorie) || catalogue.notices.some(n => n.categories.length > 0);
  const themes = [...new Set(catalogue.notices.flatMap(n => n.theme ?? []))];
  const rangement = useQuery({
    queryKey: ["studio05", "rangement"],
    enabled: themes.length > 0,
    queryFn: ({ signal }) => apiRequest<{ categories: { libelle: string; themes: string[] }[] }>("/geodata/api/categories", { signal }),
  });
  // Rangement du catalogue GeoData, lu en base : le tourisme et le patrimoine y partagent un libellé.
  const libelleDe = (cle: string) => libelleTheme(rangement.data?.categories, cle);
  const libelles = [...new Set(themes.flatMap(cle => libelleDe(cle) ?? []))].sort((a, b) => a.localeCompare(b, LOCALE));
  const themeChoisi = libelles.includes(theme) ? theme : "";
  const sansSource = Boolean(etat.code) && !pays && !catalogue.pays.some(p => p.id === etat.code);
  const notices = sansSource ? [] : catalogue.notices.filter(n => (!pays || n.paysId === pays)
    && (!categorie || n.categories.includes(categorie))
    && (!themeChoisi || (n.theme !== undefined && libelleDe(n.theme) === themeChoisi)));
  return <section>
    <h3>Sources du catalogue</h3>
    <p>{nombre(catalogue.pays.length, "pays", "pays")}, {nombre(catalogue.notices.length - retirees.size, "source", "sources")}</p>
    {chargement && <p role="status">{`Chargement en cours : ${chargement.chargees} sources sur ${chargement.total} sont déjà là. La liste se complète d’elle-même.`}</p>}
    {retirees.size > 0 && <p>{nombre(retirees.size, "source retirée du catalogue depuis ce choix", "sources retirées du catalogue depuis ce choix")}</p>}
    <label>Pays du catalogue
      <select value={pays} onChange={event => choisir({ pays: event.target.value, notice: "" })}>
        <option value="">Tous les pays</option>
        {catalogue.pays.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
      </select>
    </label>
    {libelles.length > 0 && <label>Thème du catalogue
      <select value={themeChoisi} onChange={event => setTheme(event.target.value)}>
        <option value="">Tous les thèmes</option>
        {libelles.map(l => <option key={l} value={l}>{l}</option>)}
      </select>
    </label>}
    {categorisees && <div className="as-tools" role="group" aria-label="Catégories du catalogue">
      {(Object.keys(categories) as (keyof typeof categories)[]).map(id =>
        <button key={id} translate="no" aria-pressed={categorie === id} onClick={() => choisir({ categorie: id, notice: "" })}>{categories[id]}</button>)}
    </div>}
    {sansSource ? <p role="status">Aucune source au catalogue pour ce territoire.</p>
      : notices.length === 0 && <p>Aucune notice pour cette sélection.</p>}
    <div className="as-sections-pliees">{notices.map(notice => {
      const producteur = catalogue.fournisseurs.find(f => f.id === notice.fournisseurId)?.nom;
      const nomPays = catalogue.pays.find(p => p.id === notice.paysId)?.nom;
      return <details key={notice.id} className="as-section-pliee" open={etat.notice === notice.id}>
        <summary onClick={event => {
          event.preventDefault();
          choisir({ notice: etat.notice === notice.id ? "" : notice.id });
        }}>
          <Icon name="chevron-right" size={16} />
          <span className="as-section-titre">{notice.titre ? <span translate="no">{notice.titre}</span> : <>{producteur} · {nomPays}</>}</span>
          {retirees.has(notice.id) && <span className="as-section-ligne">Retirée du catalogue</span>}
        </summary>
        <div className="as-section-corps">
        <dl>
          {notice.titre && <>
            <dt>Producteur</dt><dd translate="no">{producteur}</dd>
            <dt>Pays</dt><dd translate="no">{nomPays}</dd>
          </>}
          {notice.theme && libelleDe(notice.theme) && <><dt>Thème</dt><dd>{libelleDe(notice.theme)}</dd></>}
          {notice.periodeDeclaree && notice.anneeDeclaree === null
            ? <><dt>Période déclarée</dt><dd translate="no">{notice.periodeDeclaree}</dd></>
            : <><dt>Année déclarée</dt><dd>{notice.anneeDeclaree ?? "Non déclaré"}</dd></>}
          <dt>Licence déclarée</dt><dd translate={notice.licenceDeclaree ? "no" : undefined}>{notice.licenceDeclaree ?? "Non déclaré"}</dd>
        </dl>
        <p>{notice.derive === null ? "Caractère dérivé non renseigné" : notice.derive ? "Dérivé" : "Référencé"}</p>
        <Attributs notice={notice} />
        {notice.lien && /^https?:\/\//i.test(notice.lien)
          ? <a href={notice.lien} target="_blank" rel="noreferrer">Consulter la source</a>
          : <p>Lien non renseigné</p>}
        </div>
      </details>;
    })}
    <VersionCatalogue key={id + " " + revision} catalogue={catalogue} choisir={version => modifier({ catalogue: version, categorie: undefined, pays: "", notice: "" })} />
    </div>
    <p>{catalogue.reference.attribution}</p>
  </section>;
}
