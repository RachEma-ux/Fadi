/** Donnée dont on lit le relief, commune aux modes 3D et Profil : les autres retenues restent nommées avec leur motif. */
import { useState } from "react";
import { modeTroisD as m } from "./messages";
import type { SurfaceOuvrable, SurfacesSource } from "./surfaces-source";

export interface ChoixDeSurface { readonly surface: SurfaceOuvrable | null; choisir(cle: string): void }

export function useChoixSurface({ ouvertes }: SurfacesSource): ChoixDeSurface {
  const [cle, choisir] = useState<string | null>(null);
  return { surface: ouvertes.find((s) => s.cle === cle) ?? ouvertes[0] ?? null, choisir };
}

export function ChoixSurface({ surfaces: { ouvertes, refusees }, choix }: { readonly surfaces: SurfacesSource; readonly choix: ChoixDeSurface }) {
  return <>
    {ouvertes.length > 1 && <label className="gd-source-relief-choix"><span>{m.donnee}</span>
      <select value={choix.surface?.cle ?? ""} onChange={(e) => choix.choisir(e.target.value)}>
        {ouvertes.map((s) => <option key={s.cle} value={s.cle} translate="no">{s.titre}</option>)}
      </select></label>}
    {refusees.length > 0 && <ul className="gd-liste gd-discret" data-gd-source-3d-refusees>
      {refusees.map((r) => <li key={r.cle}><span translate="no">{r.titre}</span>{" : "}<span>{r.motif}</span></li>)}
    </ul>}
  </>;
}
