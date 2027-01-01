import { Icon } from "../../../components/Icon";
import { IconeRecit } from "./IconeRecit";
import { MESSAGES_OMBRES as O, MOTIFS_OMBRES } from "./messages-ombres";
import { CHAMPS_OBSTACLE, OBSTACLES_MAX, nouvelObstacle, type LectureOmbres, type ObstacleSaisi, type SaisieOmbres } from "./ombres";
import { SectionPliee } from "./SectionPliee";

const LIBELLES: Readonly<Record<(typeof CHAMPS_OBSTACLE)[number], string>> = {
  est: O.est, nord: O.nordMetres, largeur: O.largeur, profondeur: O.profondeur, rotation: O.rotation, bas: O.bas, haut: O.haut,
};
const vide = (t: string) => !t.trim();

/** Saisie du point récepteur et des obstacles. Aucune valeur n'est proposée ; un champ vide reste « non évalué ». */
export function SaisieObstacles({ saisie, lecture, modifier }: {
  saisie: SaisieOmbres; lecture: LectureOmbres; modifier: (s: SaisieOmbres) => void;
}) {
  const changer = (id: string, partie: Partial<ObstacleSaisi>) =>
    modifier({ ...saisie, obstacles: saisie.obstacles.map(o => o.id === id ? { ...o, ...partie } : o) });
  const recepteurVide = [saisie.repereVertical, saisie.est, saisie.nord, saisie.altitude].every(vide);
  const motif = lecture.etat === "refusee" ? MOTIFS_OMBRES[lecture.motif] : null;
  const fautif = lecture.etat === "refusee" ? lecture.obstacle : undefined;
  return (
    <>
      <SectionPliee titre={O.recepteur} resume={recepteurVide ? O.nonSaisi : [saisie.est, saisie.nord, saisie.altitude].map(t => t.trim() || "…").join(" ; ") + " m"}>
        <p>{O.nordOuest}</p>
        <fieldset className="as-soleil-saisie">
          {([["est", O.est], ["nord", O.nordMetres], ["altitude", O.altitudeRecepteur]] as const).map(([cle, texte]) => (
            <label key={cle}>{texte}<input inputMode="decimal" translate="no" value={saisie[cle]} onChange={e => modifier({ ...saisie, [cle]: e.target.value })} /></label>
          ))}
          <label>{O.repere}<input translate="no" maxLength={120} value={saisie.repereVertical} onChange={e => modifier({ ...saisie, repereVertical: e.target.value })} /></label>
        </fieldset>
        <p className="as-soleil-aide">{O.repereAide}</p>
      </SectionPliee>
      <SectionPliee titre={O.obstacles} resume={saisie.obstacles.length ? <span translate="no">{saisie.obstacles.map(o => o.nom.trim() || "…").join(", ")}</span> : O.nonSaisi}>
        {saisie.obstacles.map((o, i) => (
          <fieldset key={o.id} className="as-obstacle" aria-label={O.obstacle.replace("{0}", String(i + 1))}>
            <div className="as-obstacle-tete">
              <label>{O.nom}<input translate="no" maxLength={120} value={o.nom} onChange={e => changer(o.id, { nom: e.target.value })} /></label>
              <button type="button" aria-label={O.supprimer} title={O.supprimer}
                onClick={() => modifier({ ...saisie, obstacles: saisie.obstacles.filter(({ id }) => id !== o.id) })}><IconeRecit nom="trash" /></button>
            </div>
            <div className="as-soleil-saisie">
              {CHAMPS_OBSTACLE.map(cle => (
                <label key={cle}>{LIBELLES[cle]}<input inputMode="decimal" translate="no" value={o[cle]} onChange={e => changer(o.id, { [cle]: e.target.value })} /></label>
              ))}
            </div>
            {fautif === o.id && <p role="alert">{motif}</p>}
          </fieldset>
        ))}
        <button type="button" className="as-obstacle-ajouter" disabled={saisie.obstacles.length >= OBSTACLES_MAX}
          onClick={() => modifier({ ...saisie, obstacles: [...saisie.obstacles, nouvelObstacle()] })}><Icon name="plus" size={18} />{O.ajouter}</button>
        {saisie.obstacles.length >= OBSTACLES_MAX && <p role="status">{O.limite}</p>}
      </SectionPliee>
      {motif && !fautif && <p role="status">{motif}</p>}
    </>
  );
}
