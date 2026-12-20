import { useState } from "react";
import type { Color } from "./colorgram/Colorgram";
import { IconeTabler } from "./IconeTabler";

export function PaletteCouche(p: {
  couleurs: readonly Color[];
  onOuvrir(): void;
  onAppliquer?: (couleur: string) => void;
}) {
  // Le brouillon reste local à cette couche. Seul le choix explicite modifie son style.
  const [choix, choisir] = useState<Color | null>(null);
  const apercu = p.couleurs.find(c => c.id === choix?.id && c.hex === choix.hex);
  return (
    <div className="gd-palette-couche">
      <span>Palette appliquée à la carte</span>
      {p.couleurs.length === 0 ? <p role="status">Palette indisponible. Aucune couleur reçue.</p> : (
        <div className="gd-nuancier">
          {p.couleurs.map(c => p.onAppliquer ? (
            <button key={c.id} type="button" aria-label={c.hex} title={c.hex}
              aria-pressed={apercu?.id === c.id} onClick={() => choisir(c)}>
              <span style={{ backgroundColor: c.hex }} />
            </button>
          ) : <span key={c.id} title={c.hex} style={{ backgroundColor: c.hex }} />)}
        </div>
      )}
      {apercu && p.onAppliquer && (
        <div className="gd-actions">
          <span role="status" className="gd-case"><span className="gd-pastille" style={{ backgroundColor: apercu.hex }} /><span>Aperçu</span> <span translate="no">{apercu.hex}</span></span>
          <button type="button" onClick={() => { p.onAppliquer?.(apercu.hex); choisir(null); }}>Appliquer</button>
          <button type="button" onClick={() => choisir(null)}>Annuler le choix</button>
        </div>
      )}
      <button type="button" className="gd-action-style" onClick={p.onOuvrir} data-gd-ouvrir-palette>
        <IconeTabler nom="palette" />Choisir dans Colorgram
      </button>
    </div>
  );
}
