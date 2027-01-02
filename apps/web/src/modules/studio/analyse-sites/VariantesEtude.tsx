import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { LANGUE, NOMBRES } from "../../../lib/i18n";
import { DessinerVariante } from "./DessinerVariante";
import { MComparaison, MESSAGES_PERSISTANCE } from "./messages";
import { VARIANTES_MAX, type SaisieCriteres, type VarianteChoisie } from "./saisie-criteres";
import { SectionPliee } from "./SectionPliee";
import {
  placerVariante, varianteDeZone, type ErreurVariante, type LectureSources, type ZoneChoisissable, type ZoneEtude,
} from "./variantes-client";
import "./variantes-etude.css";

const M = MComparaison.choixVariantes;
const entier = new Intl.NumberFormat(NOMBRES);
const avecNombre = (message: string, n: number) => message.replace("{0}", entier.format(n));

export function resumeVariantes(
  variantes: SaisieCriteres["variantes"], erreurs: readonly (ErreurVariante | null)[], zoneEtude: ZoneEtude | null,
): string {
  // Une zone révisée depuis ne rend rien faux dans la comparaison gardée : elle se dit à part des vraies corrections.
  const revisees = erreurs.filter(erreur => erreur?.motif === "revisee").length;
  const aCorriger = erreurs.filter(erreur => erreur !== null).length - revisees;
  if (aCorriger) return avecNombre(M.aCorriger, aCorriger);
  if (revisees) return revisees === 1 ? M.zoneRevisee : avecNombre(M.zonesRevisees, revisees);
  if (!zoneEtude) return M.zoneAbsente;
  if (!variantes.length) return M.aucune;
  return variantes.length === 1 ? M.choisie : avecNombre(M.choisies, variantes.length);
}

/** Une option ne porte qu'un texte : le nom de la zone n'est pas traduit, le mot « révision » suit la langue affichée. */
const REVISION = LANGUE === "en" ? "revision" : "révision";
const libelleZone = (zone: ZoneChoisissable | undefined, revision: string | number) =>
  `${zone?.nom.trim() || MESSAGES_PERSISTANCE.zoneSansNom} · ${REVISION} ${revision}`;

/** Pied commun aux variantes et aux critères : un seul enregistrement les porte tous. */
export function PiedEnregistrement({ statut, modifiee, pret, occupe, revenir, enregistrer }: {
  statut: string;
  modifiee: boolean;
  pret: boolean;
  occupe: boolean;
  revenir: () => void;
  enregistrer: () => void;
}) {
  return <div className="as-criteres-pied">
    <span role="status">{statut}</span>
    {modifiee && <button type="button" disabled={occupe} onClick={revenir}>{MComparaison.criteres.revenir}</button>}
    <button type="button" className="as-primary" disabled={!pret || occupe} onClick={enregistrer}>
      {MESSAGES_PERSISTANCE.enregistrer}
    </button>
  </div>;
}

export function VariantesEtude({ variantes, erreurs, zoneEtude, lecture, relire, lectureSeule, ouverte, adresseCadrer, modifier, mesurerConservees, pied }: {
  variantes: SaisieCriteres["variantes"];
  erreurs: readonly (ErreurVariante | null)[];
  zoneEtude: ZoneEtude | null;
  lecture: LectureSources;
  relire: () => void;
  lectureSeule: boolean;
  ouverte: boolean;
  adresseCadrer: string;
  modifier: (variantes: SaisieCriteres["variantes"]) => void;
  /** Passe les critères à la mesure qui lit les contours gardés ; `null` si elle n'est pas admise ou ne mesurerait rien. */
  mesurerConservees: (() => void) | null;
  pied: ReactNode;
}) {
  const [dessin, setDessin] = useState(false);
  const zones = lecture.etat === "prete" ? lecture.sources.zones : null;
  const zonesLimitees = lecture.etat === "prete" && lecture.sources.zonesLimitees === true;
  const etude = zones?.find(zone => zone.id === zoneEtude?.id);
  const nomEtude = etude?.nom;
  const remplacer = (index: number, choix: VarianteChoisie | null) =>
    modifier(variantes.map((variante, i) => i === index ? choix : variante));

  return <SectionPliee titre={M.titre} resume={resumeVariantes(variantes, erreurs, zoneEtude)} ouverte={ouverte}>
    <div className="as-criteres" data-testid="studio05-variantes">
      {zoneEtude
        ? <p>
          {M.zoneEtude}{" "}{nomEtude && <><b translate="no">{nomEtude}</b>,{" "}</>}
          <span>{M.revision.replace("{0}", String(zoneEtude.revision))}</span>.{" "}<span>{M.aide}</span>
        </p>
        : <>
          <p>{M.zoneAide}</p>
          <p><Link to={adresseCadrer}>{M.ouvrirCadrer}</Link></p>
        </>}
      {lecture.etat === "chargement" && <p role="status">{MComparaison.sources.chargement}</p>}
      {lecture.etat === "erreur" && <p>
        <span role="alert">{MComparaison.sources.erreur}</span>{" "}
        <button type="button" onClick={relire}>{MComparaison.sources.reessayer}</button>
      </p>}
      {variantes.map((variante, index) => {
        const lettre = String.fromCharCode("A".charCodeAt(0) + index);
        const erreur = erreurs[index];
        const scenario = variante?.scenario;
        const zone = zones?.find(({ id }) => id === scenario?.id);
        // La révision retenue reste affichée telle quelle, même quand la zone en a une plus récente.
        const retenue = scenario && String(zone?.revision) === scenario.revision ? undefined : scenario;
        return <div className="as-variante-ligne" key={index}>
          <label>
            {MComparaison.variante.replace("{0}", lettre)}
            <select value={retenue ? "retenue" : scenario?.id ?? ""} disabled={lectureSeule || !zones}
              {...(erreur ? { "aria-invalid": true, "aria-describedby": `as-variante-${lettre}` } : {})}
              onChange={event => {
                const choisie = zones?.find(({ id }) => id === event.target.value);
                remplacer(index, choisie ? varianteDeZone(choisie) : null);
              }}>
              <option value="">{M.choisir}</option>
              {retenue && <option value="retenue" translate="no">{libelleZone(zone, retenue.revision)}</option>}
              {zones?.map(candidate => <option key={candidate.id} value={candidate.id} translate="no">
                {libelleZone(candidate, candidate.revision)}
              </option>)}
            </select>
          </label>
          {!lectureSeule && <>
            {erreur?.motif === "revisee" && zone && <button type="button" onClick={() => remplacer(index, varianteDeZone(zone))}>
              {M.prendre.replace("{0}", String(erreur.courante))}
            </button>}
            {erreur?.motif === "revisee" && scenario && mesurerConservees && <button type="button" onClick={mesurerConservees}>
              {M.mesurer.replace("{0}", scenario.revision)}
            </button>}
            {(!erreur || erreur.motif === "nonConservee") && retenue && zone && <button type="button" onClick={() => remplacer(index, varianteDeZone(zone))}>
              {M.prendre.replace("{0}", String(zone.revision))}
            </button>}
            <button type="button" onClick={() => modifier(variantes.filter((_, i) => i !== index))}>{M.retirer}</button>
          </>}
          {erreur && <small className="as-critere-erreur" id={`as-variante-${lettre}`}>
            {erreur.motif === "revisee" ? M.erreurs.revisee.replace("{0}", String(erreur.courante)) : M.erreurs[erreur.motif]}
          </small>}
          {!erreur && retenue && zone && <small>{M.gardee.replace("{0}", retenue.revision).replace("{1}", String(zone.revision))}</small>}
        </div>;
      })}
      {zonesLimitees && <p role="status">{MESSAGES_PERSISTANCE.zonesLimitees}</p>}
      {!lectureSeule && zoneEtude && <div className="as-dessin-gestes">
        {variantes.length < VARIANTES_MAX && <button type="button" className="as-critere-ajout"
          disabled={!zones} onClick={() => modifier([...variantes, null])}>
          <Icon name="plus" size={16} />{M.ajouter}
        </button>}
        {variantes.filter(v => v !== null).length < VARIANTES_MAX && !dessin && <button type="button" className="as-critere-ajout"
          disabled={!etude || etude.revision !== zoneEtude.revision} onClick={() => setDessin(true)}>
          <Icon name="studio-polyline" size={16} />{MComparaison.dessin.ouvrir}
        </button>}
      </div>}
      {dessin && !lectureSeule && etude && <DessinerVariante key={`${etude.id}/${etude.revision}`} zoneEtude={etude} fermer={() => setDessin(false)}
        creee={zone => { setDessin(false); modifier(placerVariante(variantes, varianteDeZone(zone))); relire(); }} />}
      {zoneEtude && <p className="as-variante-dessin"><Link to="/geodata" target="_blank">{M.dessiner}</Link></p>}
      {!lectureSeule && pied}
    </div>
  </SectionPliee>;
}
