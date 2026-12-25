/** E44 (STU-163) · Sections du dossier : contexte, sources et récit au choix ; les limites restent toujours. */
import { SECTIONS_DOSSIER_STUDIO05, type SectionDossierStudio05 } from "@parcours/domain-model";
import { IconeAnalyse, type NomIconeAnalyse } from "../etudes/IconeAnalyse";

export const SECTIONS: Readonly<Record<SectionDossierStudio05, { nom: string; icone: NomIconeAnalyse }>> = {
  contexte: { nom: "Contexte du site", icone: "map" },
  sources: { nom: "Sources retenues", icone: "database" },
  recit: { nom: "Récit", icone: "list-numbers" },
};

export function SectionsDossier({ retirees, modifier }: {
  retirees: readonly SectionDossierStudio05[]; modifier: (retirees: SectionDossierStudio05[]) => void;
}) {
  return (
    <fieldset className="as-sections-dossier">
      <legend>Sections du dossier</legend>
      {SECTIONS_DOSSIER_STUDIO05.map((s) => (
        <label key={s}>
          <input type="checkbox" checked={!retirees.includes(s)} data-section-dossier={s}
            onChange={(e) => modifier(e.target.checked ? retirees.filter((x) => x !== s) : SECTIONS_DOSSIER_STUDIO05.filter((x) => x === s || retirees.includes(x)))} />
          <IconeAnalyse nom={SECTIONS[s].icone} /><span>{SECTIONS[s].nom}</span>
        </label>
      ))}
      <label>
        <input type="checkbox" checked disabled data-section-dossier="limites" />
        <IconeAnalyse nom="lock" /><span>Limites</span><small>Toujours présentes</small>
      </label>
      <p>Ce choix vaut pour l’aperçu et l’impression. La publication garde toute l’étude.</p>
    </fieldset>
  );
}

/** Le lecteur sait ce qui a été retiré : une section absente n'est jamais prise pour une donnée absente. */
export function SectionsRetirees({ retirees }: { retirees: readonly SectionDossierStudio05[] }) {
  if (!retirees.length) return null;
  return (
    <div data-sections-retirees="">
      <h3>Sections non jointes</h3>
      <ul>{retirees.map((s) => <li key={s}>{SECTIONS[s].nom}</li>)}</ul>
      <p>L’auteur les a retirées de ce dossier. Elles restent dans l’étude.</p>
    </div>
  );
}
