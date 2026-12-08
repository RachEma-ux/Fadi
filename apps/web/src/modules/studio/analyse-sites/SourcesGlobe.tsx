import { type Dispatch, type SetStateAction } from "react";
import type { EtatGlobe } from "./configuration";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../../../lib/api";

const categories = { bld: "Buildings", geo: "Geography", env: "Environment" } as const;

interface Notice {
  id: string;
  paysId: string;
  fournisseurId: string;
  categories: string[];
  lien: string | null;
  anneeDeclaree: number | null;
  derive: boolean;
  licenceDeclaree: string | null;
}

interface Catalogue {
  reference: { catalogue: { id: string; revision: string }; attribution: string };
  pays: { id: string; nom: string }[];
  fournisseurs: { id: string; nom: string }[];
  notices: Notice[];
}

type Props = { globe: EtatGlobe; setGlobe: Dispatch<SetStateAction<EtatGlobe>> };
export function SourcesGlobe({ globe, setGlobe }: Props) {
  const ref = globe.catalogue;
  const lecture = useQuery({
    queryKey: ["studio05", "catalogue", ref?.id, ref?.revision],
    queryFn: async ({ signal }) => ref
      ? await apiRequest<Catalogue>("/studio05/api/catalogues/" + encodeURIComponent(ref.id) + "/versions/" + encodeURIComponent(ref.revision), { signal })
      : (await apiRequest<{ catalogue: Catalogue | null }>("/studio05/api/catalogues/actif", { signal })).catalogue,
  });
  const catalogue = lecture.data;
  if (lecture.isError) return <button onClick={() => void lecture.refetch()}>Réessayer le catalogue</button>;
  if (lecture.isPending) return <p role="status">Chargement du catalogue…</p>;
  if (!catalogue) return <p>Aucun catalogue disponible.</p>;
  return <Notices catalogue={catalogue} globe={globe} setGlobe={setGlobe} />;
}

function Notices({ catalogue, globe, setGlobe }: Props & { catalogue: Catalogue }) {
  const {categorie, pays} = globe;
  const choisir = (modification: Partial<EtatGlobe>) => setGlobe(g => ({ ...g, catalogue: catalogue.reference.catalogue, ...modification }));
  const notices = catalogue.notices.filter(n => (!pays || n.paysId === pays) && n.categories.includes(categorie));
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
    {notices.map(notice => <details key={notice.id} open={globe.notice === notice.id}>
      <summary onClick={e => { e.preventDefault(); choisir({ notice: globe.notice === notice.id ? "" : notice.id }); }}>{catalogue.fournisseurs.find(f => f.id === notice.fournisseurId)?.nom} · {catalogue.pays.find(p => p.id === notice.paysId)?.nom}</summary>
      <p>{notice.derive ? "Dérivé" : "Référencé"}</p>
      <p>Année déclarée <span>{notice.anneeDeclaree ?? "Non déclaré"}</span></p>
      <p>Licence déclarée <span>{notice.licenceDeclaree ?? "Non déclaré"}</span></p>
      {notice.lien && /^https?:\/\//i.test(notice.lien) && <a href={notice.lien} target="_blank" rel="noreferrer">Consulter la source</a>}
    </details>)}
    <p>{catalogue.reference.attribution}</p>
  </section>;
}
