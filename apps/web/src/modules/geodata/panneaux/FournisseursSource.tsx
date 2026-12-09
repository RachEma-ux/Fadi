import { useEffect, useState } from "react";
import { api, type FournisseursRecus } from "../client";

export function FournisseursSource({ pays, code, rang }: { pays: string | null; code: string | null; rang: number | null }) {
  const [catalogue, setCatalogue] = useState<FournisseursRecus | null>(null);
  const [erreur, setErreur] = useState(false);
  const [relecture, setRelecture] = useState(0);
  const [categorie, setCategorie] = useState("");
  const [enCours, setEnCours] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let vivant = true;
    setErreur(false);
    api.fournisseurs(pays, code, rang).then((r) => { if (vivant) setCatalogue(r); })
      .catch(() => { if (vivant) setErreur(true); });
    return () => { vivant = false; };
  }, [pays, code, rang, relecture]);

  async function enregistrer(id: string, actif: boolean, types: string[], revision: number) {
    setEnCours(id);
    setMessage("");
    try {
      const { preference } = await api.reglerFournisseur(id, { actif, types, revision });
      setCatalogue((courant) => courant && ({
        ...courant,
        categories: courant.categories.map((c) => ({ ...c, fournisseurs: c.fournisseurs.map((f) =>
          f.id === id ? { ...f, actif: preference.actif, revision: preference.revision,
            types: f.types.map((t) => ({ ...t, selectionne: preference.types.includes(t.id) })) } : f) })),
      }));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Impossible d’enregistrer la préférence fournisseur.");
    } finally {
      setEnCours(null);
    }
  }

  return <section aria-label="Fournisseurs">
    {erreur && <div role="alert"><p>Impossible de lire les fournisseurs.</p><button type="button" onClick={() => setRelecture((n) => n + 1)}>Réessayer</button></div>}
    {!erreur && !catalogue && <p role="status">Chargement des fournisseurs…</p>}
    {catalogue && !catalogue.categories.length && <p>Aucun fournisseur chargé en base.</p>}
    {!!catalogue?.categories.length && <label>Catégorie<select value={categorie} onChange={(e) => setCategorie(e.target.value)}>
      <option value="">Toutes les catégories</option>
      {catalogue.categories.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
    </select></label>}
    {message && <div role="alert"><p>{message}</p><button type="button" onClick={() => { setMessage(""); setRelecture((n) => n + 1); }}>Recharger les réglages</button></div>}
    {catalogue?.categories.filter((c) => !categorie || c.id === categorie).map((c) =>
      <section key={c.id}>
        <h3>{c.libelle}</h3>
        {c.fournisseurs.map((f) => {
          const selection = f.types.filter((t) => t.selectionne).map((t) => t.id);
          const toutDocumentaire = f.types.every((t) => !t.jeux.length);
          return <fieldset key={f.id} disabled={!catalogue.modifiable || enCours !== null} className="gd-source-fournisseur">
            <legend translate="no">{f.libelle}</legend>
            <label><input type="checkbox" checked={f.actif} onChange={(e) => void enregistrer(f.id, e.target.checked, selection, f.revision)} /> Fournisseur actif</label>
            <div className="gd-source-types-fournisseur">
            {f.types.map((t) => <div key={t.id}>
              <label><input type="checkbox" checked={t.selectionne} onChange={(e) => void enregistrer(f.id, f.actif,
                e.target.checked ? [...selection, t.id] : selection.filter((id) => id !== t.id), f.revision)} /> {t.libelle}</label>
              {!!t.references.length && <ul aria-label="Références documentaires">
                {t.references.map((r) => <li key={r.id} translate="no">{r.id} · {r.titre} — {r.producteur}</li>)}
              </ul>}
              {!toutDocumentaire && !t.jeux.length && <p>Offre documentaire sans jeu qualifié rattaché.</p>}
              {t.jeux.map((j) => <div key={`${j.source}:${j.type}:${j.fiche}`}>
                <p><span translate="no">{j.fiche}</span> · <strong>{j.motifs.length || !f.actif || !t.selectionne ? "Inutilisable" : "Conditions documentaires réunies"}</strong></p>
                <ul>
                  {(!f.actif || !t.selectionne) && <li>Le fournisseur ou le type n’est pas sélectionné pour cet espace.</li>}
                  {j.motifs.map((motif) => <li key={motif}>{motif}</li>)}
                </ul>
              </div>)}
            </div>)}
            </div>
            {!!f.types.length && toutDocumentaire &&
              <p><strong>Inutilisable</strong> · <span>Offre documentaire sans jeu qualifié rattaché.</span></p>}
          </fieldset>;
        })}
      </section>
    )}
  </section>;
}
