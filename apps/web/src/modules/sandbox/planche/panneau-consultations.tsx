/**
 * Panneau « Liens de consultation » (cas 4 du catalogue des extensions, étape 7d : D11-F18-018 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/etape-7-hote.png`, quart 7d) : une copie figée de la Planche, en lecture
 * seule, ouvrable sans compte sur téléphone (navigation, scènes et mesure). Échéance et mesure choisies avant de créer ;
 * liste des versions figées : copier, révoquer. Le modèle n'est jamais modifié par le lien.
 */
import { ChoisirDossier, RetourDossier, type PartageDossier } from "./planche-c3-consultation";
import { Fragment, type ReactNode } from "react";
import { dateHeure, dateJour } from "./date-heure";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_CONSULTATION, type Disponibilite, type IdCommandeConsultation } from "./commandes-objets";
import { adresseLien, lienActif, type LienConsultation } from "./consultations-client";
import { AvisCopieLongue, copieAuDela } from "./avis-copie-longue";
import { afficherRaccourci, attributsRaccourci } from "./outils-planche";
import { SectionPliable } from "./section-pliable";
import { COPIE_HEURES_MAX } from "@parcours/sandbox-planche-model";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const dateCourte = (j: string | null): string => (j ? dateJour(j) : "—");
/** Date et heure de la copie figée, au même format que la page publique. */
export const versionFigee = dateHeure;

export function PanneauConsultations({
  liens,
  charge,
  choisi,
  echeance,
  mesure,
  aujourdhui,
  origine,
  onEcheance,
  onMesure,
  onChoisir,
  executer,
  disponibilite,
  erreur,
  note,
  dossier,
  avisTextures,
}: {
  liens: readonly LienConsultation[];
  charge: boolean;
  choisi: LienConsultation | null;
  echeance: string;
  mesure: boolean;
  aujourdhui: string;
  origine: string;
  onEcheance: (v: string) => void;
  onMesure: (v: boolean) => void;
  onChoisir: (jeton: string) => void;
  executer: (id: IdCommandeConsultation, jeton?: string) => void;
  disponibilite: (id: IdCommandeConsultation, jeton?: string) => Disponibilite;
  erreur: string | null;
  note: string | null;
  /** (F12, lot 6) Relevé des textures manquantes avant de créer un lien (il prévient, il ne bloque rien). */
  dossier?: PartageDossier;
  avisTextures?: ReactNode;
}) {
  const bouton = (id: IdCommandeConsultation, classe = "", ligne?: LienConsultation) => {
    const c = COMMANDES_CONSULTATION.find((x) => x.id === id)!;
    const d = disponibilite(id, ligne?.jeton);
    // Le raccourci agit sur le lien choisi : une autre ligne ne l'annonce pas.
    const vise = !ligne || ligne.jeton === choisi?.jeton;
    return (
      <button key={id} type="button" className={classe} disabled={!d.disponible} {...(vise ? attributsRaccourci(c.raccourci) : {})}
        title={`${t(c.libelle)}${vise ? ` (${afficherRaccourci(c.raccourci)})` : ""}${d.motif ? ` — ${t(d.motif)}` : ""}`}
        aria-label={ligne ? `${t(c.court)} · ${versionFigee(ligne.creeLe)}` : t(c.libelle)}
        onClick={(e) => { if (ligne) e.stopPropagation(); executer(id, ligne?.jeton); }} data-planche-commande={id}>
        <Pictogramme picto={c.picto} /> {t(c.court)}
      </button>
    );
  };
  const actifs = liens.filter((l) => lienActif(l, aujourdhui));
  const longue = actifs.some(copieAuDela);
  const rubriques = dossier?.choix.rubriques.length ?? 0;
  const choisiActif = choisi && lienActif(choisi, aujourdhui) ? choisi : null;
  const exemple = choisi ?? actifs[0] ?? null;
  return (
    <div className="planche-controle planche-reserves planche-consultations" data-planche-consultations={liens.length}>
      <p className="inspecteur-aide">{t("planche.consultation.intro")}</p>
      <SectionPliable nom="consultation-nouveau" titre={t("planche.consultation.section.nouveau")} resume={t("planche.consultation.section.nouveau.resume")} resultat={true}>
      <div className="planche-consultations-reglages">
        <label className="planche-reserves-champ">
          <span>{t("planche.consultation.champ.echeance")}</span>
          <input type="date" value={echeance} min={aujourdhui} onKeyDown={arreter} onChange={(e) => onEcheance(e.target.value)} data-planche-consultation-champ="echeance" />
        </label>
        <label className="planche-reserves-champ">
          <span>{t("planche.consultation.champ.mesure")}</span>
          <select value={mesure ? "oui" : "non"} onKeyDown={arreter} onChange={(e) => onMesure(e.target.value === "oui")} data-planche-consultation-champ="mesure">
            <option value="oui">{t("planche.consultation.mesure.oui")}</option>
            <option value="non">{t("planche.consultation.mesure.non")}</option>
          </select>
        </label>
      </div>
      {dossier && (
        <SectionPliable nom="consultation-dossier" titre="Dossier de consultation" resume={t(`planche.consultation.section.dossier.${rubriques === 0 ? "aucune" : rubriques === 1 ? "une" : "plusieurs"}`, { n: String(rubriques) })}>
          <ChoisirDossier {...dossier} />
        </SectionPliable>
      )}
      {avisTextures}
      <div className="planche-enveloppe-actions">{bouton("creer-lien", "est-principal")}</div>
      </SectionPliable>
      <SectionPliable nom="consultation-liens" titre={t("planche.consultation.section.liens")} resultat={choisi?.jeton} alerte={longue}
        resume={!charge ? t("planche.consultation.chargement") : <span className="est-texte">{t(`planche.consultation.section.liens.${actifs.length === 0 ? "aucun" : actifs.length === 1 ? "un" : "plusieurs"}`, { n: String(actifs.length) })}{longue && <> · {t("planche.consultation.section.liens.longue", { jours: String(COPIE_HEURES_MAX / 24) })}</>}</span>}>
      {!charge ? (
        <p className="inspecteur-aide">{t("planche.consultation.chargement")}</p>
      ) : liens.length === 0 ? (
        <p className="inspecteur-aide" data-planche-consultations-vide>{t("planche.consultation.vide")}</p>
      ) : (
        <table className="planche-reserves-table planche-consultations-table">
          <thead>
            <tr><th>{t("planche.consultation.col.version")}</th><th>{t("planche.consultation.col.echeance")}</th><th /></tr>
          </thead>
          <tbody>
            {liens.map((l) => {
              const actif = lienActif(l, aujourdhui);
              const est = l.jeton === choisi?.jeton;
              return (
                <Fragment key={l.jeton}>
                  <tr className={est ? "est-choisi" : ""} onClick={() => onChoisir(l.jeton)} data-planche-consultation={l.jeton} data-etat={l.revoqueLe ? "revoque" : actif ? "actif" : "echu"}>
                    <td><button type="button" onClick={() => onChoisir(l.jeton)} aria-pressed={est}>{versionFigee(l.creeLe)}</button></td>
                    <td>{dateCourte(l.echeance)}</td>
                    <td>
                      {!actif && <span className="planche-reserves-etat">{t(l.revoqueLe ? "planche.consultation.revoque" : "planche.consultation.echu")}</span>}
                    </td>
                  </tr>
                  {actif && (
                    <tr><td colSpan={3}>
                      <div className="planche-consultations-actions">
                        {bouton("copier-lien", "", l)}
                        {bouton("revoquer-lien", "", l)}
                      </div>
                    </td></tr>
                  )}
                  {actif && <AvisCopieLongue lien={l} />}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      </SectionPliable>
      {dossier && (
        <SectionPliable nom="consultation-decision" titre="Rapprocher une décision" resume={choisiActif ? versionFigee(choisiActif.creeLe) : "Choisissez un lien actif."}>
          <RetourDossier key={choisi?.jeton} {...dossier} lien={choisiActif} />
        </SectionPliable>
      )}
      {erreur && <p className="planche-message" role="alert" data-planche-consultations-erreur>{erreur}</p>}
      {note && <p className="inspecteur-aide" data-planche-consultations-note>{note}</p>}
      <p className="inspecteur-aide" data-planche-consultation-adresse>
        {t("planche.consultation.aide", { adresse: exemple ? `${adresseLien(exemple.jeton, origine).slice(0, origine.length + 18)}…` : `${origine}/consultation/…` })}
      </p>
    </div>
  );
}
