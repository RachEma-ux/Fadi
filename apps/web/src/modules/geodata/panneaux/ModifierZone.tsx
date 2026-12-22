/**
 * Plan de branchement B2 (audit du 22.12.2026) : modifier le nom et le texte d'une zone enregistrée, par la route
 * `PUT /zones/:id` (révision attendue). Une zone modifiée ailleurs est refusée en 409 : rien n'est écrasé, la liste est
 * relue et la personne voit la révision courante.
 */
import { useEffect, useState } from "react";
import { api, type ZoneRecue } from "../client";

export function ModifierZone({ zone, onModifiee }: { zone: ZoneRecue; onModifiee: () => void }) {
  const [nom, setNom] = useState(zone.nom);
  const [texte, setTexte] = useState(zone.texte ?? "");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  // Les champs repartent de la zone relue à chaque nouvelle révision (jamais à l'ouverture de la section : l'événement
  // « toggle » arrive après coup et effacerait une saisie déjà commencée).
  useEffect(() => { setNom(zone.nom); setTexte(zone.texte ?? ""); }, [zone.revision, zone.nom, zone.texte]);
  const inchange = nom.trim() === zone.nom && texte === (zone.texte ?? "");
  return (
    <details className="gd-formulaire gd-modifier-zone" data-gd-modifier-zone={zone.id}>
      <summary>Modifier le nom ou le texte <span className="gd-discret">{`· révision ${zone.revision}`}</span></summary>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!nom.trim()) return setErreur("Nom de 1 à 120 caractères.");
        setEnCours(true); setErreur(null); setFait(false);
        try {
          await api.modifierZone(zone.id, zone.revision, { nom: nom.trim(), texte });
          setFait(true);
        } catch (err) { setErreur(err instanceof Error ? err.message : String(err)); } finally { setEnCours(false); onModifiee(); }
      }}>
        <p className="gd-discret">La géométrie ne change pas. Les analyses déjà faites gardent la zone telle qu'elle était.</p>
        <label className="gd-champ">Nom<input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} required data-gd-zone-nom /></label>
        <label className="gd-champ">Texte<textarea value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={2000} rows={3} data-gd-zone-texte /></label>
        <div className="gd-actions">
          <button type="submit" disabled={enCours || inchange} data-gd-zone-enregistrer>{enCours ? "Enregistrement…" : "Enregistrer la zone"}</button>
        </div>
        {fait && <p role="status" className="gd-discret" data-gd-zone-modifiee>Zone enregistrée.</p>}
        {erreur && <p role="alert" className="gd-alerte" data-gd-zone-refus>{erreur}</p>}
      </form>
    </details>
  );
}
