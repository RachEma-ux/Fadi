import { useRef, useState } from "react";
import type { Camera } from "@parcours/geodata-model";
import { adresseMiniature, api, type ResumeCarte } from "../client";
import { heureSuisse } from "../contexte-osm-ops";
import { cadrageValide } from "../etat/vues-enregistrees";
import { IconeTabler } from "./IconeTabler";
import { accord } from "@parcours/geodata-model";

export function VueEnregistree(p: {
  carte: ResumeCarte;
  active: boolean;
  requete: { current: number };
  bloquee: boolean;
  proteger: boolean;
  onReprendre(camera: Camera): void;
  onOuvrir(id: string): void;
}) {
  const c = p.carte;
  const [camera, definirCamera] = useState<Camera | null>();
  const [lecture, lire] = useState(false);
  const [erreur, signaler] = useState<string | null>(null);
  const [confirmation, confirmer] = useState(false);
  const ouvrir = useRef<HTMLButtonElement>(null);
  async function consulter(reprendre: boolean) {
    const numero = ++p.requete.current;
    lire(true);
    signaler(null);
    try {
      // Relire les droits, même si le détail a déjà été affiché.
      const vue = await api.carte(c.id);
      if (numero !== p.requete.current) return;
      if (vue.id !== c.id || vue.etat !== "active" || vue.revision !== c.revision) {
        definirCamera(undefined);
        signaler("Vue modifiée ou indisponible. Rouvrez Mes cartes.");
        return;
      }
      const cible = cadrageValide(vue.composition?.camera);
      definirCamera(cible);
      if (cible && reprendre) p.onReprendre(cible);
    } catch (e) {
      if (numero !== p.requete.current) return;
      definirCamera(undefined);
      signaler(e instanceof Error ? e.message : String(e));
    } finally {
      lire(false);
    }
  }
  function annuler() {
    confirmer(false);
    ouvrir.current?.focus();
  }
  return (
    <li className="gd-carte-couche" data-gd-carte={c.id} aria-busy={lecture}>
      <div className="gd-ligne-style">
      {c.miniature
        ? <img className="gd-miniature" src={adresseMiniature(c.id, c.revision)} alt="" width={104} height={72} loading="lazy" data-gd-miniature />
        : <span className="gd-miniature gd-discret">Pas encore d'image</span>}
      <div>
        <button type="button" translate="no" disabled={lecture || p.bloquee} onClick={() => void consulter(false)} data-gd-detail-vue>{c.nom}</button>
        <p className="gd-discret">{`${accord(c.couches, "couche")} · révision ${c.revision}`}</p>
        <time className="gd-discret" dateTime={c.modifieLe}>{heureSuisse(c.modifieLe)}</time>
      </div>
      </div>
      {lecture && <p role="status">Lecture du cadrage…</p>}
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {camera === null && <p role="status">Cadrage non évalué</p>}
      {camera && <p data-gd-cadrage className="gd-discret">
        <span>Centre WGS 84</span>{" "}<span translate="no">{`lon ${camera.lon}, lat ${camera.lat}`}</span>{" "}
        <span>Zoom</span>{" "}{camera.zoom}{" "}<span>Cap en degrés</span>{" "}{camera.cap}{" "}<span>Inclinaison en degrés</span>{" "}{camera.inclinaison ?? 0}{camera.projection === "globe" && <>{" "}<span>sur le globe</span></>}
      </p>}
      <div className="gd-actions gd-vues-actions">
        <button type="button" data-gd-reprendre disabled={lecture || p.bloquee || camera === null} onClick={() => void consulter(true)}>
          <IconeTabler nom="focus-2" />Reprendre le cadrage
        </button>
        <button type="button" ref={ouvrir} disabled={lecture || p.bloquee} aria-current={p.active ? "true" : undefined}
          data-gd-ouvrir-carte={c.id} onClick={() => p.proteger ? confirmer(true) : p.onOuvrir(c.id)}>
          <IconeTabler nom="map" />Ouvrir la carte
        </button>
      </div>
      {confirmation && <div className="gd-formulaire" onKeyDown={e => {
        if (e.key === "Escape") { e.stopPropagation(); annuler(); }
      }}>
        <p role="alert">Ouvrir cette carte remplacera les modifications non enregistrées.</p>
        <div className="gd-actions">
          <button type="button" autoFocus onClick={annuler}>Garder la carte actuelle</button>
          <button type="button" onClick={() => { confirmer(false); p.onOuvrir(c.id); }}>Ouvrir sans enregistrer</button>
        </div>
      </div>}
    </li>
  );
}
