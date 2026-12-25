import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError, apiRequest } from "../../../lib/api";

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

/**
 * Une seule reprise, et seulement sur un échec passager : une réponse 4xx (route absente, droit refusé) est la réponse du
 * serveur, la redemander ne fait qu'ajouter un aller-retour à l'ouverture de l'onglet (première ouverture au téléphone).
 */
export function reprendreLectureCatalogue(echecs: number, erreur: unknown): boolean {
  const definitive = erreur instanceof ApiError && erreur.status >= 400 && erreur.status < 500 && erreur.status !== 408 && erreur.status !== 429;
  return echecs < 1 && !definitive;
}

export function SourcesGlobe() {
  const lecture = useQuery({
    queryKey: ["studio05", "catalogue-actif"],
    queryFn: ({ signal }) => apiRequest<{ catalogue: Catalogue | null }>("/studio05/api/catalogues/actif", { signal }),
    retry: reprendreLectureCatalogue,
  });
  const catalogue = lecture.data?.catalogue;
  if (lecture.isError) return <button onClick={() => void lecture.refetch()}>Réessayer le catalogue</button>;
  if (lecture.isPending) return <p role="status">Chargement du catalogue…</p>;
  if (!catalogue) return <p>Aucun catalogue disponible.</p>;
  return <Notices key={JSON.stringify(catalogue.reference.catalogue)} catalogue={catalogue} />;
}

function Notices({ catalogue }: { catalogue: Catalogue }) {
  const [categorie, setCategorie] = useState<keyof typeof categories>("bld");
  const [pays, setPays] = useState("");
  const notices = catalogue.notices.filter(n => (!pays || n.paysId === pays) && n.categories.includes(categorie));
  return <section>
    <h3>Sources du catalogue</h3>
    <label>Pays du catalogue
      <select value={pays} onChange={event => setPays(event.target.value)}>
        <option value="">Tous les pays</option>
        {catalogue.pays.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
      </select>
    </label>
    <div className="as-tools" role="group" aria-label="Catégories du catalogue">
      {(Object.keys(categories) as (keyof typeof categories)[]).map(id =>
        <button key={id} translate="no" aria-pressed={categorie === id} onClick={() => setCategorie(id)}>{categories[id]}</button>)}
    </div>
    {notices.length === 0 && <p>Aucune notice pour cette sélection.</p>}
    {notices.map(notice => <details key={notice.id}>
      <summary>{catalogue.fournisseurs.find(f => f.id === notice.fournisseurId)?.nom} · {catalogue.pays.find(p => p.id === notice.paysId)?.nom}</summary>
      <p>{notice.derive ? "Dérivé" : "Référencé"}</p>
      <p>Année déclarée <span>{notice.anneeDeclaree ?? "Non déclaré"}</span></p>
      <p>Licence déclarée <span>{notice.licenceDeclaree ?? "Non déclaré"}</span></p>
      {notice.lien && /^https?:\/\//i.test(notice.lien) && <a href={notice.lien} target="_blank" rel="noreferrer">Consulter la source</a>}
    </details>)}
    <p>{catalogue.reference.attribution}</p>
  </section>;
}
