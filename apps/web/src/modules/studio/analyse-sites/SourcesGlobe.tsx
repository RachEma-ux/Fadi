import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, ApiError } from "../../../lib/api";
import type { EtatGlobe } from "./etat-globe";

const categories = { bld: "Buildings", geo: "Geography", env: "Environment" } as const;

interface Notice {
  id: string;
  paysId: string;
  fournisseurId: string;
  categories: string[];
  lien: string | null;
  anneeDeclaree: number | null;
  derive: boolean | null;
  licenceDeclaree: string | null;
}

interface Catalogue {
  reference: { catalogue: { id: string; revision: string }; attribution: string };
  pays: { id: string; nom: string }[];
  fournisseurs: { id: string; nom: string }[];
  notices: Notice[];
}

type CatalogueActif = { catalogue: Catalogue } | { catalogue: null; motif: "aucun_import" | "non_consultable" };

const motifs = {
  aucun_import: "Aucune source n’a encore été chargée sur ce serveur.",
  non_consultable: "Les sources du catalogue ne sont pas consultables pour le moment.",
} as const;

const cleActif = ["studio05", "catalogue-actif"];

interface Choix { etat: EtatGlobe; modifier: (changement: Partial<EtatGlobe>) => void }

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
      ? apiRequest<Catalogue>(`/studio05/api/catalogues/${encodeURIComponent(epingle.id)}/versions/${encodeURIComponent(epingle.revision)}`, { signal })
        .then(catalogue => ({ catalogue }))
      : apiRequest<CatalogueActif>("/studio05/api/catalogues/actif", { signal }),
    retry: (essais, erreur) => essais < 1 && !(erreur instanceof ApiError && erreur.status === 404),
  });
  if (epingle && lecture.error instanceof ApiError && lecture.error.status === 404) return <section>
    <h3>Sources du catalogue</h3>
    <p role="status">La version du catalogue retenue par l’étude n’est plus disponible.</p>
    <button onClick={() => modifier({ catalogue: null, pays: "", notice: "" })}>Passer au catalogue actuel</button>
  </section>;
  if (lecture.isError) return <section>
    <h3>Sources du catalogue</h3>
    <p role="alert">Le catalogue n’a pas pu être lu.</p>
    <button onClick={() => void lecture.refetch()}>Réessayer le catalogue</button>
  </section>;
  if (lecture.isPending) return <p role="status">Chargement du catalogue…</p>;
  const { catalogue } = lecture.data;
  if (!catalogue) return <section>
    <h3>Sources du catalogue</h3>
    <p role="status">Aucun catalogue du globe disponible.</p>
    <p>{motifs[lecture.data.motif]}</p>
  </section>;
  return <Notices catalogue={catalogue} etat={etat} modifier={modifier} />;
}

function Notices({ catalogue, etat, modifier }: Choix & { catalogue: Catalogue }) {
  const { categorie, pays } = etat;
  const { id, revision } = catalogue.reference.catalogue;
  const choisir = (changement: Partial<EtatGlobe>) => modifier({ catalogue: { id, revision }, ...changement });
  const notices = catalogue.notices.filter(n => (!pays || n.paysId === pays) && (!categorie || n.categories.includes(categorie)));
  return <section>
    <h3>Sources du catalogue</h3>
    <label>Pays du catalogue
      <select value={pays} onChange={event => choisir({ pays: event.target.value, notice: "" })}>
        <option value="">Tous les pays</option>
        {catalogue.pays.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
      </select>
    </label>
    <div className="as-tools" role="group" aria-label="Catégories du catalogue">
      {(Object.keys(categories) as (keyof typeof categories)[]).map(id =>
        <button key={id} translate="no" aria-pressed={categorie === id} onClick={() => choisir({ categorie: id, notice: "" })}>{categories[id]}</button>)}
    </div>
    {notices.length === 0 && <p>Aucune notice pour cette sélection.</p>}
    {notices.map(notice => <details key={notice.id} open={etat.notice === notice.id}>
      <summary onClick={event => {
        event.preventDefault();
        choisir({ notice: etat.notice === notice.id ? "" : notice.id });
      }}>{catalogue.fournisseurs.find(f => f.id === notice.fournisseurId)?.nom} · {catalogue.pays.find(p => p.id === notice.paysId)?.nom}</summary>
      <p>{notice.derive === null ? "Non renseigné" : notice.derive ? "Dérivé" : "Référencé"}</p>
      <p>Année déclarée <span>{notice.anneeDeclaree ?? "Non déclaré"}</span></p>
      <p>Licence déclarée <span>{notice.licenceDeclaree ?? "Non déclaré"}</span></p>
      {notice.lien && /^https?:\/\//i.test(notice.lien) && <a href={notice.lien} target="_blank" rel="noreferrer">Consulter la source</a>}
    </details>)}
    <p>{catalogue.reference.attribution}</p>
  </section>;
}
