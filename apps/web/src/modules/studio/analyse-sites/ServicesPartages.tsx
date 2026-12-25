import { MESSAGES_SERVICES as M } from "./messages";
import { SectionPliee } from "./SectionPliee";

/** Rôle de chaque service commun, sous l'en-tête de l'étude (STU-169) : plié par défaut. */
export function ServicesPartages() {
  return (
    <div className="as-services" data-services-partages>
      <SectionPliee titre={M.titre} resume={M.resume}>
        <dl>
          <div><dt>{M.moteur3d}</dt><dd>{M.moteur3dTexte}</dd></div>
          <div><dt>{M.compute}</dt><dd>{M.computeTexte}</dd></div>
          <div><dt>{M.gde}</dt><dd>{M.gdeTexte}</dd></div>
        </dl>
      </SectionPliee>
    </div>
  );
}
