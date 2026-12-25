/**
 * Panneau des calques : calque actif (où se posent les nouveaux objets), visibilité et verrouillage (réglage immédiat
 * par `studio.calque.modifier`), renommage du calque actif. Les noms de calques sont des données du projet : jamais
 * traduits, sauf le calque implicite nommé par l'interface.
 */
import { useEffect, useRef, useState, type Ref } from "react";
import type { StudioDocument, StudioLayer } from "@parcours/atelier-model";
import { Icon } from "../../../components/Icon";
import { listeCalques } from "./calques";
import "../ouvrages/ouvrages.css";

export interface PanneauCalquesProps {
  doc: StudioDocument;
  actif: string;
  modifiable: boolean;
  nom: string;
  nomRef: Ref<HTMLInputElement>;
  surActif: (id: string) => void;
  surNom: (nom: string) => void;
  surReglage: (calque: StudioLayer) => void;
  /** Renommer le calque actif (même commande que « Régler le calque » de la barre). */
  surRenommer: () => void;
}

export function PanneauCalques({ doc, actif, modifiable, nom, nomRef, surActif, surNom, surReglage, surRenommer }: PanneauCalquesProps) {
  const calques = listeCalques(doc), calqueActif = calques.find((c) => c.id === actif);
  // Repli (I.5-02) : si le calque actif disparaît (annulation, version serveur rechargée), le premier calque devient
  // actif ; le changement est annoncé, jamais silencieux.
  const [annonce, setAnnonce] = useState("");
  const avant = useRef<{ actif: string; ids: string[] } | null>(null);
  const ids = calques.map((c) => c.id);
  const cle = ids.join("|");
  useEffect(() => {
    const p = avant.current;
    avant.current = { actif, ids };
    if (!p || p.actif === actif || ids.includes(p.actif) || !p.ids.includes(p.actif)) return;
    const c = calques.find((x) => x.id === actif);
    if (c) setAnnonce(`Le calque actif a disparu : « ${c.name} » est désormais le calque actif.`);
  }, [actif, cle]);
  const compte = (id: string) => [...doc.objects, ...(doc.dimensions ?? [])].filter((o) => (o.layerId ?? "default") === id).length;
  return (
    <section className="studio-calques" aria-label="Calques" data-studio-calques>
      <details className="studio-repli" data-studio-calques-repli>
      <summary><Icon name="studio-layer-edit" size={18} /><span>Calques{calqueActif && <small><span>actif :</span> {calqueActif.implicite ? <span>{calqueActif.name}</span> : <span translate="no">{calqueActif.name}</span>}{!calqueActif.visible && <span>, masqué</span>}{calqueActif.locked && <span>, verrouillé</span>}</small>}</span><Icon name="chevron-down" size={18} /></summary>
      <ul>
        {calques.map((c) => (
          <li key={c.id} data-studio-calque-ligne={c.id} aria-current={c.id === actif ? "true" : undefined}>
            <label className="studio-calque-nom">
              <input type="radio" name="studio-calque-actif" checked={c.id === actif} onChange={() => surActif(c.id)} />
              {c.implicite ? <span>{c.name}</span> : <span translate="no">{c.name}</span>}
              <small>({compte(c.id)})</small>
            </label>
            <label className="studio-calque-option"><input type="checkbox" checked={c.visible} disabled={!modifiable} onChange={(e) => surReglage({ ...c, visible: e.target.checked })} />Visible</label>
            <label className="studio-calque-option"><input type="checkbox" checked={c.locked} disabled={!modifiable} onChange={(e) => surReglage({ ...c, locked: e.target.checked })} />Verrouillé</label>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); surRenommer(); }}>
        <fieldset disabled={!modifiable}>
          <label>Nom du calque actif<input ref={nomRef} maxLength={80} required value={nom} onChange={(e) => surNom(e.target.value)} /></label>
          <button type="submit" data-studio-renommer-calque><Icon name="studio-layer-edit" size={18} /> Renommer le calque</button>
        </fieldset>
      </form>
      <p className="studio-calques-aide">Un calque masqué n’est pas dessiné ; un calque verrouillé reste visible mais ne se sélectionne ni ne se modifie.</p>
      </details>
      <p className="sr-only" role="status" aria-live="polite" data-studio-calque-repli>{annonce}</p>
    </section>
  );
}
