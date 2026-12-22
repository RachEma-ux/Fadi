/**
 * Fiche d'un local choisi dans le plan (IP-4b) : ce que la Planche en déclare, sa surface calculée par Studio et l'écart
 * avec celle de la Planche. Sa déclaration se modifie dans la Planche, puis « Mettre à jour ».
 */
import { useMemo } from "react";
import { studioLocauxMesures, type StudioDocument } from "@parcours/atelier-model";
import { Icon } from "../../../components/Icon";
import { NON_EVALUE } from "../quantites/quantites-vue";
import { ecartM2, m2, metres, ORIGINES_HAUTEUR } from "./locaux-ui";
import "../ouvrages/ouvrages.css";
import "./locaux.css";

export function FicheLocal({ doc, id }: { doc: StudioDocument; id: string }) {
  const l = useMemo(() => studioLocauxMesures({ objects: doc.objects.filter((o) => o.id === id), ...(doc.niveaux ? { niveaux: doc.niveaux } : {}) })[0], [doc, id]);
  if (!l) return null;
  const niveau = doc.niveaux?.find((n) => n.id === l.niveauId);
  return <section className="studio-ouvrage studio-local" aria-labelledby="studio-local-titre" data-studio-fiche-local={id}>
    <h3 id="studio-local-titre"><Icon name="studio-room" size={18} />Local de la Planche</h3>
    <dl>
      <dt>Numéro</dt><dd translate="no">{l.numero}</dd>
      <dt>Nom dans la Planche</dt><dd translate="no">{l.nom}</dd>
      <dt>Usage</dt><dd>{l.usage === null ? "Non déclaré" : <span translate="no">{l.usage}</span>}</dd>
      <dt>Niveau</dt><dd>{niveau ? <span translate="no">{niveau.nom}</span> : NON_EVALUE}</dd>
      <dt>Surface</dt><dd data-studio-local-surface={l.surface ?? ""}>{l.surface === null ? NON_EVALUE : <span translate="no">{m2(l.surface)}</span>}
        {l.vides > 0 && <small>{l.vides > 1 ? `${l.vides} vides déduits` : "1 vide déduit"}</small>}</dd>
      <dt>Surface dans la Planche</dt><dd>{l.surfaceSource === null ? NON_EVALUE : <span translate="no">{m2(l.surfaceSource)}</span>}
        {l.ecart !== null && <small className={l.ecart ? "studio-local-ecart" : undefined}>{l.ecart ? <><span>écart :</span> <span translate="no">{ecartM2(l.ecart)}</span></> : "identique"}</small>}</dd>
      <dt>Hauteur</dt><dd>{l.hauteur === null ? NON_EVALUE : <><span translate="no">{metres(l.hauteur)}</span><small>{ORIGINES_HAUTEUR[l.origineHauteur!]}</small></>}</dd>
      <dt>Dans les quantités</dt><dd>À part, sous « Locaux »</dd>
    </dl>
    <p>Local copié de la Planche. Il se modifie dans la Planche, puis « Mettre à jour ».</p>
  </section>;
}
