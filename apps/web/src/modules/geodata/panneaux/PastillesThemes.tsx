/**
 * Pastilles de thème (D-GD-48) : un raccourci par catégorie gérée du catalogue (D-GD-14, lue en base), sur la carte. Une
 * pastille affiche ou masque toutes les couches de son thème ; son badge dit combien d'objets du thème sont dessinés dans
 * la vue (thème affiché) ou combien de couches il compte (thème absent). Les limites administratives n'ont pas de pastille :
 * on y navigue par la barre territoriale. Liste verticale déroulée sous son bouton « Thèmes » (29 novembre 2026, à la demande
 * du maître d'ouvrage : la bande horizontale était coupée sur mobile) : fermée à l'ouverture de la page, elle se replie par
 * ce bouton, Alt+T, Échap ou un clic en dehors, pour ne jamais masquer durablement la carte.
 */
import { IconeTabler } from "./IconeTabler";
import { type ReactNode, useEffect, useRef } from "react";
import { formatNombre, accord } from "@parcours/geodata-model";

export interface PastilleTheme {
  readonly cle: string;
  readonly libelle: string;
  readonly etat: "absent" | "partiel" | "affiche";
  /** Objets dessinés dans la vue (thème affiché) ; null tant que le moteur ne les a pas relevés. */
  readonly objets: number | null;
  readonly couches: number;
}

const THEMES = "M4 6h7v5H4zM13 6h7v5h-7zM4 13h7v5H4zM13 13h7v5h-7z";

export function PastillesThemes(p: { pastilles: readonly PastilleTheme[]; ouverte: boolean; decalee: boolean; onBasculer(): void; onTheme(cle: string): void; apres?: ReactNode }) {
  const racine = useRef<HTMLDivElement | null>(null);
  const basculer = useRef(p.onBasculer);
  basculer.current = p.onBasculer;
  useEffect(() => {
    if (!p.ouverte) return;
    const dehors = (e: PointerEvent) => { if (racine.current && !racine.current.contains(e.target as Node)) basculer.current(); };
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") { basculer.current(); racine.current?.querySelector<HTMLButtonElement>("[data-gd-pastilles-bascule]")?.focus(); } };
    document.addEventListener("pointerdown", dehors, true);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("pointerdown", dehors, true); document.removeEventListener("keydown", echap); };
  }, [p.ouverte]);
  // Le bouton « Sites » (`apres`) suit « Thèmes » ; il reste affiché même quand le catalogue n'a encore aucun thème.
  if (!p.pastilles.length && !p.apres) return null;
  return (
    <div className={`gd-pastilles${p.decalee ? " gd-pastilles-decalee" : ""}`} role="group" aria-label="Thèmes" data-gd-pastilles={p.ouverte ? "ouvertes" : "repliees"}>
      {p.pastilles.length > 0 && <div className="gd-themes" ref={racine}>
        <button type="button" className={`gd-pastilles-bascule${p.ouverte ? " gd-themes-ouverts" : ""}`} aria-expanded={p.ouverte} aria-controls="gd-themes-liste" aria-keyshortcuts="Alt+T" title={p.ouverte ? "Replier les thèmes (Alt+T)" : "Afficher les thèmes (Alt+T)"} onClick={p.onBasculer} data-gd-pastilles-bascule>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false"><path d={THEMES} /></svg>
          <span>Thèmes</span>
          <span aria-hidden="true" className={p.ouverte ? "gd-sites-chevron gd-sites-chevron-ouvert" : "gd-sites-chevron"}><IconeTabler nom="chevron-down" /></span>
        </button>
        {p.ouverte && <div id="gd-themes-liste" className="gd-themes-liste" data-gd-themes-liste>
          {p.pastilles.map((t) => (
            <button key={t.cle} type="button" className={`gd-pastille-theme gd-theme-${t.etat}`} aria-pressed={t.etat === "affiche" ? true : t.etat === "partiel" ? "mixed" : false}
              title={t.etat === "absent" ? `Afficher le thème « ${t.libelle} » (${accord(t.couches, "couche")})` : `Masquer le thème « ${t.libelle} »`} onClick={() => p.onTheme(t.cle)} data-gd-pastille-theme={t.cle}>
              <span translate="no">{t.libelle}</span>
              <span className="gd-pastille-badge" data-gd-pastille-badge>{t.etat !== "absent" && t.objets !== null ? formatNombre(t.objets, 0) : `${t.couches}`}</span>
            </button>
          ))}
        </div>}
      </div>}
      {p.apres}
    </div>
  );
}
