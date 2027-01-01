/**
 * Panneau « Publier la présentation » (cas 4, lot C2, volet P, étape 5 ; maquette `C2-Presentation/maquettes/p5/`,
 * point 61 validé le 30.11.2026) : contenu repris tel que réglé (plan de vol, ambiance, sons, scène), sortie (lien en
 * lecture seule réservé aux organisations du propriétaire, ou fichier .html hors ligne), nom et échéance, publications
 * du compte (copier le lien, révoquer). Le choix de sortie, le nom et l'échéance sont des réglages du panneau (sans
 * raccourci) ; rien n'est écrit dans la Planche. Lot A17 (maquette `A17-maquette.html`, visée le 20.12.2026) : « Qui peut
 * ouvrir le lien », « Moi seul » par défaut (réglage sans raccourci) ; audience dite sur chaque publication (reprise
 * signalée) ; sur une ligne active, la seule commande d'audience applicable (Restreindre, Maj+M, 5 ; Ouvrir, Maj+M, 6).
 * Contenu, Sortie et Publiées sont pliées au départ (règle du 22.12.2026) : le résumé de Sortie dit toujours qui pourra
 * ouvrir le lien ; une publication faite ouvre la liste.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_PUBLICATION, type Disponibilite, type IdCommandePublication } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { tailleLisible } from "./panneau-scene-presentation";
import { ConfirmationPanneau } from "./confirmation-panneau";
import { AvanceeLumiere } from "./lumiere-pieces";
import { SectionPliable } from "./section-pliable";
import type { AudiencePublication } from "@parcours/sandbox-planche-model";
import type { PresentationPubliee } from "./presentations-client";
import { LOCALE, NOMBRES } from "../../../lib/i18n";
import { cleLigneAbords } from "./panneau-publication-abords";

export type SortiePublication = "lien" | "fichier";

const commande = (id: IdCommandePublication) => COMMANDES_PUBLICATION.find((c) => c.id === id)!;

function Ligne({ titre, valeur, attr, raccourci }: { titre: string; valeur: string; attr: string; raccourci?: string }) {
  return (
    <div className="planche-publication-ligne" data-planche-publication-ligne={attr}>
      <span>
        <b>{titre}</b>
        <small data-planche-publication-valeur={attr}>{valeur}</small>
      </span>
      {raccourci && <kbd>{raccourci}</kbd>}
    </div>
  );
}

function Bouton({ id, executer, disponibilite, principal, libre, ligne }: { id: IdCommandePublication; executer: (id: IdCommandePublication) => void; disponibilite: (id: IdCommandePublication) => Disponibilite; principal?: boolean; libre?: boolean; ligne?: boolean }) {
  const c = commande(id);
  const d = disponibilite(id);
  return (
    <button
      type="button"
      className={principal ? "est-principal" : undefined}
      disabled={!d.disponible && !libre}
      title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`}
      aria-label={t(c.libelle)}
      onClick={() => executer(id)}
      data-planche-commande={id}
    >
      <Pictogramme picto={c.picto} /> {ligne ? <span className="planche-publication-libelle">{t(c.libelle)}</span> : t(c.libelle)}
    </button>
  );
}

/** Dates dans la langue de Fadi, à l'heure suisse. */
export const dateHeure = (iso: string) => new Date(iso).toLocaleString(LOCALE, { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Jour seul, d'un jour « AAAA-MM-JJ » ou d'un instant. */
export const jour = (j: string) => new Date(j.length === 10 ? `${j}T12:00:00Z` : j).toLocaleDateString(LOCALE, { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" });

export function PanneauPublication({
  resume,
  scene,
  tailleFichier,
  sortie,
  onSortie,
  audience,
  onAudience,
  nom,
  onNom,
  echeance,
  onEcheance,
  organisations,
  publiees,
  nombreAvantLecture,
  aujourdhui,
  choisie,
  revocation,
  onChoisir,
  lumiere,
  avancee,
  onAnnulerLumiere,
  issueLumiere,
  calcul,
  erreur,
  apercu,
  executer,
  disponibilite,
  disponibiliteLigne,
  abords,
  onAccordLigne,
}: {
  resume: { readonly plans: number; readonly scenes: number; readonly sautes: number; readonly allumes: number; readonly interrupteurs: number; readonly sons: number; readonly octetsSons: number; readonly sonsCoupes: boolean; readonly soleil: boolean };
  /** Scène préparée : triangles et taille compressée ; `null` = préparée au moment de publier. */
  scene: { readonly complete: number; readonly allegee: number; readonly octets: number } | null;
  /** Taille estimée du fichier hors ligne ; `null` tant que la scène n'est pas préparée. */
  tailleFichier: number | null;
  sortie: SortiePublication;
  onSortie: (s: SortiePublication) => void;
  /** Qui pourra ouvrir le lien publié (lot A17) ; « moi » par défaut. */
  audience: AudiencePublication;
  onAudience: (a: AudiencePublication) => void;
  nom: string;
  onNom: (n: string) => void;
  echeance: string;
  onEcheance: (j: string) => void;
  /** Organisations actives du compte ; `null` = inconnu (hors connexion). */
  organisations: number | null;
  /** Après écriture, garder le titre et le dépliage sans présenter les anciennes lignes. */
  nombreAvantLecture: number | null;
  /** null tant que la dernière lecture des audiences n’a pas abouti. */
  publiees: readonly PresentationPubliee[] | null;
  aujourdhui: string;
  choisie: string | null;
  /** Révocation demandée, en attente de confirmation. */
  revocation: { readonly nom: string; readonly onConfirmer: () => void; readonly onAnnuler: () => void } | null;
  onChoisir: (jeton: string) => void;
  /** Lumière des pièces : ce que la publication en fera. */
  lumiere: "oui" | "prete" | "non" | "nuit";
  avancee: number | null;
  onAnnulerLumiere: () => void;
  /** Lumière demandée et non publiée : la raison. */
  issueLumiere: string | null;
  calcul: boolean;
  erreur: string | null;
  apercu: { readonly picto: (typeof COMMANDES_PUBLICATION)[number]["picto"]; readonly motif: string | null; readonly raccourci: string; readonly onLire: () => void };
  /** `jeton` : publication de la ligne (bouton de ligne) ; sinon la publication choisie. */
  executer: (id: IdCommandePublication, jeton?: string) => void;
  disponibilite: (id: IdCommandePublication) => Disponibilite;
  /** Disponibilité d'une commande d'audience pour la publication d'une ligne. */
  disponibiliteLigne: (id: IdCommandePublication, p: PresentationPubliee) => Disponibilite;
  /** X-360 : section « Autour du bâtiment », présente quand la Planche porte des abords. */
  abords?: ReactNode;
  /** X-360 : retirer ou donner l'accord de montrer le site sur un lien déjà envoyé (réglage de la ligne, sans raccourci). */
  onAccordLigne?: (jeton: string, accord: boolean) => void;
}) {
  // La section « Publiées » reste pliée à l'arrivée ; elle s'ouvre seulement sur une publication faite depuis ce panneau.
  const avantCalcul = useRef<{ readonly choisie: string | null } | null>(null);
  const [publieeIci, setPublieeIci] = useState<string>();
  useEffect(() => {
    if (calcul) avantCalcul.current ??= { choisie };
    else if (avantCalcul.current) {
      if (choisie && choisie !== avantCalcul.current.choisie) setPublieeIci(choisie);
      avantCalcul.current = null;
    }
  }, [calcul, choisie]);
  const r = resume;
  const n = (x: number) => x.toLocaleString(NOMBRES);
  const etat = (p: PresentationPubliee) =>
    p.revoqueLe
      ? t("planche.publication.etat.revoquee", { date: dateHeure(p.creeLe), revoque: jour(p.revoqueLe) })
      : p.echeance && p.echeance < aujourdhui
        ? t("planche.publication.etat.echue", { date: dateHeure(p.creeLe), echeance: jour(p.echeance) })
        : p.echeance
          ? t("planche.publication.etat.jusqua", { date: dateHeure(p.creeLe), echeance: jour(p.echeance) })
          : t("planche.publication.etat.active", { date: dateHeure(p.creeLe) });
  const active = (p: PresentationPubliee) => p.revoqueLe === null && (p.echeance === null || p.echeance >= aujourdhui);
  const nombrePubliees = publiees?.length ?? nombreAvantLecture;
  const actives = publiees?.filter(active).length ?? 0;
  const sansOrganisation = organisations === 0;
  const plans = `${r.plans === 0 ? t("planche.publication.plan.aucun") : r.plans === 1 ? t("planche.publication.plan.un") : t("planche.publication.plan.valeur", { n: n(r.plans) })}${r.scenes === 0 ? "" : `, ${r.scenes === 1 ? t("planche.publication.plan.scenes.un") : t("planche.publication.plan.scenes", { n: n(r.scenes) })}`}`;
  const resumeSortie = sortie === "lien" ? t(audience === "moi" ? "planche.publication.resume.lien.moi" : "planche.publication.resume.lien.organisations") : t("planche.publication.resume.fichier");
  const picto = (id: IdCommandePublication) => commande(id).picto;
  const pictoAudience = (a: AudiencePublication) => picto(a === "moi" ? "restreindre-presentation" : "ouvrir-presentation-organisations");
  return (
    <div className="planche-controle planche-publication" data-planche-publication={calcul ? "calcul" : "prete"}>
      <p className="inspecteur-aide">{t("planche.publication.aide")}</p>
      <SectionPliable nom="publication-contenu" titre={t("planche.publication.contenu")} resume={<span className="est-abregeable">{plans}</span>}>
        <Ligne
          attr="plan"
          titre={t("planche.publication.plan")}
          valeur={`${plans} · ${r.sautes === 0 ? t("planche.publication.plan.sautes.aucun") : r.sautes === 1 ? t("planche.publication.plan.sautes.un") : t("planche.publication.plan.sautes", { n: n(r.sautes) })}`}
          raccourci={afficherRaccourci("Maj+M, F")}
        />
        <Ligne
          attr="ambiance"
          titre={t("planche.publication.ambiance")}
          valeur={`${t("planche.publication.ambiance.valeur", { n: n(r.allumes), total: n(r.interrupteurs) })} · ${t(r.soleil ? "planche.publication.soleil" : "planche.publication.soleil.aucun")}`}
          raccourci={afficherRaccourci("Maj+M, G")}
        />
        <Ligne
          attr="sons"
          titre={t("planche.publication.sons")}
          valeur={r.sonsCoupes ? t("planche.publication.sons.coupes") : r.sons === 0 ? t("planche.publication.sons.aucun") : `${t("planche.publication.sons.valeur", { n: n(r.sons), total: n(r.plans), taille: tailleLisible(r.octetsSons) })} · ${t("planche.publication.sons.detail")}`}
          raccourci={afficherRaccourci("Maj+M, G")}
        />
        <Ligne attr="scene" titre={t("planche.publication.scene")} valeur={scene ? t("planche.publication.scene.valeur", { complete: n(scene.complete), allegee: n(scene.allegee), taille: tailleLisible(scene.octets) }) : t("planche.publication.scene.attente")} />
        <Ligne attr="lumiere" titre={t("planche.publication.lumiere")} valeur={`${t(`planche.publication.lumiere.${lumiere}`)}${sortie === "lien" && (lumiere === "oui" || lumiere === "prete") ? ` · ${t("planche.publication.lumiere.copie")}` : ""}`} raccourci={afficherRaccourci("Maj+M, G")} />
      </SectionPliable>
      {abords}
      <SectionPliable nom="publication-sortie" titre={t("planche.publication.sortie")} resume={resumeSortie}>
        <div role="radiogroup" aria-label={t("planche.publication.sortie")}>
          <button type="button" role="radio" aria-checked={sortie === "lien"} className="planche-publication-choix" onClick={() => onSortie("lien")} data-planche-publication-sortie="lien">
            <span className="planche-publication-radio" aria-hidden="true" />
            <span>
              <b>{t("planche.publication.lien")}</b>
              <small>{t("planche.publication.lien.detail")}</small>
            </span>
          </button>
          {sortie === "lien" && (
            <div className="planche-publication-audience" role="radiogroup" aria-label={t("planche.publication.audience")} data-planche-publication-audience>
              <small>{t("planche.publication.audience")}</small>
              {(["moi", "organisations"] as const).map((a) => {
                const grise = a === "organisations" && sansOrganisation;
                return (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={audience === a}
                    disabled={grise}
                    className="planche-publication-choix"
                    onClick={() => onAudience(a)}
                    data-planche-publication-audience-choix={a}
                  >
                    <span className="planche-publication-radio" aria-hidden="true" />
                    <span>
                      <b>
                        <Pictogramme picto={pictoAudience(a)} /> {t(a === "moi" ? "planche.publication.audience.moi" : "planche.publication.audience.organisations")}
                      </b>
                      {grise ? (
                        <small className="planche-publication-motif" data-planche-publication-seul>
                          {t("planche.publication.audience.sans-organisation")}
                        </small>
                      ) : (
                        <small>{t(a === "moi" ? "planche.publication.audience.moi.detail" : "planche.publication.audience.organisations.detail")}</small>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <button type="button" role="radio" aria-checked={sortie === "fichier"} className="planche-publication-choix" onClick={() => onSortie("fichier")} data-planche-publication-sortie="fichier">
            <span className="planche-publication-radio" aria-hidden="true" />
            <span>
              <b>{t("planche.publication.fichier")}</b>
              <small>{t("planche.publication.fichier.detail", { taille: tailleFichier === null ? "—" : tailleLisible(tailleFichier) })}</small>
            </span>
          </button>
        </div>
        <label className="planche-publication-champ">
          <span>{t("planche.publication.nom")}</span>
          <input type="text" value={nom} maxLength={120} onChange={(e) => onNom(e.target.value)} data-planche-publication-nom />
        </label>
        {sortie === "lien" && (
          <label className="planche-publication-champ">
            <span>{t("planche.publication.echeance")}</span>
            <input type="date" value={echeance} min={aujourdhui} onChange={(e) => onEcheance(e.target.value)} title={t("planche.publication.echeance.aide")} data-planche-publication-echeance />
          </label>
        )}
      </SectionPliable>
      {nombrePubliees !== null && <SectionPliable nom="publication-publiees" titre={t("planche.publication.publiees", { n: n(nombrePubliees) })} resume={publiees === null ? null : t(actives === 0 ? "planche.publication.resume.actives.aucune" : actives === 1 ? "planche.publication.resume.actives.un" : "planche.publication.resume.actives", { n: n(actives) })} resultat={publieeIci}>
        {publiees?.length === 0 && <p className="inspecteur-aide">{t("planche.publication.publiees.aucune")}</p>}
        <ul className="planche-publication-liste">
          {publiees?.map((p) => (
            <li key={p.jeton} className={active(p) ? undefined : "est-inactive"} data-planche-publication-item={p.jeton} data-actif={active(p) ? "oui" : "non"} aria-current={choisie === p.jeton ? "true" : undefined}>
              <span>
                <b translate="no">{p.nom}</b>{" "}
                <span className={`planche-publication-audience-badge${p.audience === "organisations" ? " est-organisations" : ""}`} data-planche-publication-audience-ligne={p.audience}>
                  <Pictogramme picto={pictoAudience(p.audience)} /> {t(p.audience === "organisations" ? "planche.publication.audience.badge.organisations" : active(p) && p.dansProjet ? "planche.publication.audience.badge.projet" : "planche.publication.audience.badge.moi")}
                </span>
                <small>{etat(p)}</small>
                {active(p) && p.dansProjet && p.audience === "organisations" && <small data-planche-publication-projet>{t("planche.publication.audience.projet")}</small>}
                {p.abords && (
                  <small data-planche-publication-abords-ligne={p.abords.montre ? "montre" : p.abords.accord ? "accord" : "cache"}>{t(cleLigneAbords(p.abords))}</small>
                )}
                {active(p) && p.audienceReprise && p.audience === "moi" && (
                  <small data-planche-publication-reprise>
                    <i>{t("planche.publication.audience.reprise")}</i>
                  </small>
                )}
              </span>
              {active(p) && (
                <span className="planche-publication-actions">
                  {(["copier-lien-presentation", p.audience === "moi" ? "ouvrir-presentation-organisations" : "restreindre-presentation", "revoquer-presentation"] as const).map((id) => {
                    const audienceLigne = id === "ouvrir-presentation-organisations" || id === "restreindre-presentation";
                    return (
                      <Bouton
                        key={id}
                        id={id}
                        ligne
                        libre={!audienceLigne}
                        disponibilite={audienceLigne ? (x) => disponibiliteLigne(x, p) : disponibilite}
                        executer={(x) => {
                          onChoisir(p.jeton);
                          executer(x, p.jeton);
                        }}
                      />
                    );
                  })}
                  {p.abords && onAccordLigne && (
                    <button
                      type="button"
                      disabled={calcul}
                      aria-pressed={p.abords.accord}
                      onClick={() => {
                        onChoisir(p.jeton);
                        onAccordLigne(p.jeton, !p.abords!.accord);
                      }}
                      data-planche-publication-abords-accord={p.abords.accord ? "retirer" : "montrer"}
                    >
                      <Pictogramme picto={picto(p.abords.accord ? "restreindre-presentation" : "ouvrir-presentation-organisations")} />{" "}
                      <span className="planche-publication-libelle">{t(p.abords.accord ? "planche.publication.abords.ligne.retirer" : "planche.publication.abords.ligne.montrer")}</span>
                    </button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      </SectionPliable>}
      {revocation && <ConfirmationPanneau nom="revocation" texte={t("planche.publication.revoquer.confirmer", { nom: revocation.nom })} confirmer={t("planche.publication.revoquer-presentation")} onConfirmer={revocation.onConfirmer} onAnnuler={revocation.onAnnuler} />}
      <p className="inspecteur-aide" role="status" data-planche-publication-note>
        {erreur ?? t(calcul ? "planche.publication.calcul" : "planche.publication.note")}
      </p>
      {issueLumiere && !calcul && (
        <p className="inspecteur-aide" role="status" data-planche-lumiere-issue>
          {issueLumiere}
        </p>
      )}
      <AvanceeLumiere avancee={calcul ? avancee : null} onAnnuler={onAnnulerLumiere} />
      <div className="planche-debit-barre planche-scene-p-barre" role="toolbar" aria-label={t("planche.publication.barre")}>
        <button type="button" disabled={apercu.motif !== null} title={apercu.motif ?? `${t("planche.publication.apercu")} (${afficherRaccourci(apercu.raccourci)})`} onClick={apercu.onLire} data-planche-commande="lire-presentation">
          <Pictogramme picto={apercu.picto} /> {t("planche.publication.apercu")}
        </button>
        <Bouton id="envoyer-publication" principal executer={executer} disponibilite={disponibilite} />
      </div>
    </div>
  );
}
