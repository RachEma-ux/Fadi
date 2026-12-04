/**
 * Panneaux des outils de la famille F02 « Modification » (lots 0 et 1 ; maquettes `f02-lot1a-pente.png` et
 * `f02-lot1c-coplanaire.png`, validées par le maître d'ouvrage le 29 novembre 2026, point 23) : « Lire la pente » (lecture
 * seule) et « Rendre coplanaire » (plan visé, altitude, aperçu, appliquer ou annuler) ; lot 2 « Étirer » (maquettes
 * `f02-lot2a-etirer-deux-plans.png`, `f02-lot2b-etirer-fenetre.png`, `f02-lot2c-etirer-cible.png`, point 71 du 30 novembre 2026 :
 * mode choisi dans le panneau, cible par deux coins opposés, mur étiré par son axe) ; lot 3 « Copier le long d'un chemin » ;
 * lot 5 « Projeter sur une face » et « Déformer » (point 85). Tout l'état vient de la vue de l'outil.
 */
import { AXES_CIBLE, dixieme, entreeOutil, MODES_ETIRER, outilParId, type VueOutil } from "@parcours/sandbox-planche-model";
import type { ReactNode } from "react";
import { t, type CleMessage } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";
import "./panneau-modification-f02.css";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

function Tete({ id }: { id: string }) {
  const outil = entreeOutil(id);
  const touches = afficherRaccourci(outil.raccourci ?? "")
    .split(", ")
    .map((temps) => temps.split("+"));
  return (
    <header className="canevas-panneau-tete planche-f02-tete">
      <h3>
        <Pictogramme picto={outil.pictogramme} /> {nomOutil(outilParId(id)!)}{" "}
        <span className="planche-f02-raccourci" translate="no" aria-label={afficherRaccourci(outil.raccourci ?? "")}>
          (
          {touches.map((temps, i) => (
            <span key={i}>
              {i > 0 && ", "}
              {temps.map((k, j) => (
                <span key={j}>
                  {j > 0 && "+"}
                  <kbd>{k}</kbd>
                </span>
              ))}
            </span>
          ))}
          )
        </span>
      </h3>
    </header>
  );
}

const degres = (pourcent: number, sep: "." | ",") => `${dixieme((Math.atan(pourcent / 100) * 180) / Math.PI, sep)}°`;

export function PanneauLirePente({ vue, sep }: { vue: VueOutil; sep: "." | "," }) {
  const l = vue.pente ?? null;
  const pente = !l ? "" : l.gauche ? t("planche.f02.pente.plage", { min: `${dixieme(l.gauche.min, sep)} %`, max: `${dixieme(l.gauche.max, sep)} %` }) : l.pente === null ? "—" : `${dixieme(l.pente, sep)} %`;
  const angle = !l ? "" : l.gauche ? t("planche.f02.pente.plage", { min: degres(l.gauche.min, sep), max: degres(l.gauche.max, sep) }) : l.pente === null ? t("planche.f02.pente.verticale", { angle: `${dixieme(90, sep)}°` }) : `${dixieme(l.angle, sep)}°`;
  return (
    <section className="planche-panneau planche-f02" aria-label={t("planche.f02.pente.titre")} data-planche-panneau="lire-pente">
      <Tete id="lire-pente" />
      <div className="canevas-panneau-corps">
        <p className="planche-f02-aide">{t("planche.f02.pente.aide")}</p>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th>{t("planche.f02.pente.survole")}</th>
              <th>{t("planche.f02.pente.pente")}</th>
              <th>{t("planche.f02.pente.angle")}</th>
            </tr>
          </thead>
          <tbody>
            {l ? (
              <tr className="planche-f02-courante" data-planche-pente-lecture={l.genre} data-planche-pente-epinglee={l.epinglee || undefined}>
                <td>
                  {t(`planche.f02.pente.genre.${l.genre}` as CleMessage)}
                  {l.epinglee && <small> · {t("planche.f02.pente.epinglee")}</small>}
                </td>
                <td data-planche-pente-valeur>{pente}</td>
                <td data-planche-pente-angle>{angle}</td>
              </tr>
            ) : (
              <tr>
                <td colSpan={3} className="planche-f02-vide">{t("planche.f02.pente.rien")}</td>
              </tr>
            )}
          </tbody>
        </table>
        {l?.gauche && (
          <p className="planche-f02-encart planche-f02-encart-orange" data-planche-pente-gauche>
            {t("planche.f02.pente.gauche.debut")} <b>{t("planche.f02.pente.gauche.plage", { plage: pente })}</b>
            {t("planche.f02.pente.gauche.fin")}
          </p>
        )}
        <p className="planche-f02-note">{t("planche.f02.pente.note")}</p>
      </div>
    </section>
  );
}

export function PanneauRendreCoplanaire({ vue, configurer, appliquer, lecture }: { vue: VueOutil; configurer: (option: string, valeur: string) => void; appliquer: () => void; lecture: boolean }) {
  const c = vue.coplanaire;
  if (!c) return null;
  const ligne = (mode: "moyen" | "face" | "altitude", contenu: ReactNode) => (
    <tr className={c.mode === mode ? "planche-f02-courante" : undefined}>
      <td>
        <label className="planche-f02-choix">
          <input type="radio" name="planche-f02-plan" checked={c.mode === mode} disabled={lecture} onChange={() => configurer("plan", mode)} data-planche-coplanaire-plan={mode} />
          {t(`planche.f02.coplanaire.plan.${mode}` as CleMessage)}
        </label>
      </td>
      <td>{contenu}</td>
    </tr>
  );
  return (
    <section className="planche-panneau planche-f02" aria-label={t("planche.f02.coplanaire.titre")} data-planche-panneau="rendre-coplanaire">
      <Tete id="rendre-coplanaire" />
      <div className="canevas-panneau-corps">
        <p className="planche-f02-aide">{t("planche.f02.coplanaire.aide")}</p>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.coplanaire.plan-vise")}</th>
            </tr>
          </thead>
          <tbody>
            {ligne("moyen", t("planche.f02.coplanaire.defaut"))}
            {ligne("face", c.faceDesignee ? t("planche.f02.coplanaire.face-designee") : null)}
            {ligne(
              "altitude",
              <label className="planche-f02-altitude">
                <input
                  value={c.altitude}
                  inputMode="decimal"
                  disabled={lecture}
                  aria-label={t("planche.f02.coplanaire.altitude")}
                  onKeyDown={arreter}
                  onChange={(e) => configurer("altitude", e.target.value)}
                  data-planche-coplanaire-altitude
                />
                <span aria-hidden="true">m</span>
              </label>,
            )}
          </tbody>
        </table>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.coplanaire.apercu")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("planche.f02.coplanaire.deplaces")}</td>
              <td data-planche-coplanaire-deplaces>{t("planche.f02.coplanaire.sur", { n: String(c.deplaces), total: String(c.sommets) })}</td>
            </tr>
            <tr>
              <td>{t("planche.f02.coplanaire.maximum")}</td>
              <td className="planche-f02-valeur-forte" data-planche-coplanaire-maximum>{`${Math.round(c.maximum * 1000)} mm`}</td>
            </tr>
            <tr>
              <td>{t("planche.f02.coplanaire.pliees")}</td>
              <td data-planche-coplanaire-pliees>{c.pliees}</td>
            </tr>
          </tbody>
        </table>
        <div className="planche-f02-actions">
          <button type="button" className="planche-f02-appliquer" disabled={!c.pret} onClick={appliquer} data-planche-coplanaire-appliquer>
            {t("planche.f02.coplanaire.appliquer")}
          </button>
          <button type="button" onClick={() => configurer("annuler", "")} data-planche-coplanaire-annuler>
            {t("planche.f02.coplanaire.annuler")}
          </button>
        </div>
        {c.composantPartage && <p className="planche-f02-encart" data-planche-coplanaire-composant>{t("planche.f02.coplanaire.composant")}</p>}
        <p className="planche-f02-note">{t("planche.f02.coplanaire.note")}</p>
      </div>
    </section>
  );
}

const deux = (n: number, sep: "." | ",") => n.toFixed(2).replace(".", sep);

/** « Étirer » (F02, lot 2) : mode, réglages du mode, aperçu, appliquer ou annuler. */
export function PanneauEtirer({ vue, sep, configurer, appliquer, lecture }: { vue: VueOutil; sep: "." | ","; configurer: (option: string, valeur: string) => void; appliquer: () => void; lecture: boolean }) {
  const e = vue.etirer;
  if (!e) return null;
  const champ = (unite: string) => (
    <label className="planche-f02-altitude">
      <input
        value={e.allongement}
        inputMode="decimal"
        disabled={lecture}
        aria-label={t(e.mode === "plans" ? "planche.f02.etirer.allongement" : "planche.f02.etirer.deplacement")}
        onKeyDown={arreter}
        onChange={(ev) => configurer("allongement", ev.target.value)}
        data-planche-etirer-allongement
      />
      <span aria-hidden="true">{unite}</span>
    </label>
  );
  return (
    <section className="planche-panneau planche-f02" aria-label={t("planche.f02.etirer.titre")} data-planche-panneau="etirer" data-planche-etirer-mode={e.mode}>
      <Tete id="etirer" />
      <div className="canevas-panneau-corps">
        <p className="planche-f02-aide">{t(`planche.f02.etirer.aide.${e.mode}` as CleMessage)}</p>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.etirer.mode")}</th>
            </tr>
          </thead>
          <tbody>
            {MODES_ETIRER.map((m) => (
              <tr key={m} className={e.mode === m ? "planche-f02-courante" : undefined}>
                <td>
                  <label className="planche-f02-choix">
                    <input type="radio" name="planche-f02-etirer-mode" checked={e.mode === m} disabled={lecture} onChange={() => configurer("mode", m)} data-planche-etirer-choix={m} />
                    {t(`planche.f02.etirer.mode.${m}` as CleMessage)}
                  </label>
                </td>
                <td className="planche-f02-vide">{m === "plans" ? t("planche.f02.etirer.defaut") : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {e.mode === "plans" && (
          <table className="planche-f02-table">
            <thead>
              <tr>
                <th colSpan={2}>{t("planche.f02.etirer.mode.plans")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("planche.f02.etirer.axe")}</td>
                <td data-planche-etirer-axe={e.axe}>
                  <b className={`planche-f02-axe-${e.axe}`}>{t(`planche.f02.etirer.axe.${e.axe}` as CleMessage)}</b>{" "}
                  <span className="planche-f02-vide">· {t("planche.f02.etirer.fleches")}</span>
                </td>
              </tr>
              <tr>
                <td>{t("planche.f02.etirer.zone")}</td>
                <td data-planche-etirer-zone>{e.zone === null ? "—" : `${deux(e.zone, sep)} m`}</td>
              </tr>
              <tr>
                <td>{t("planche.f02.etirer.allongement")}</td>
                <td>
                  {champ("m")} <span className="planche-f02-vide">{t("planche.f02.etirer.raccourcir")}</span>
                </td>
              </tr>
            </tbody>
          </table>
        )}
        {e.mode === "fenetre" && (
          <table className="planche-f02-table">
            <thead>
              <tr>
                <th colSpan={2}>{t("planche.f02.etirer.mode.fenetre")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("planche.f02.etirer.deplacement")}</td>
                <td>
                  {champ("m")} <span className="planche-f02-vide">· {t("planche.f02.etirer.vers-curseur")}</span>
                </td>
              </tr>
            </tbody>
          </table>
        )}
        {e.mode === "cible" ? (
          <>
            <table className="planche-f02-table">
              <thead>
                <tr>
                  <th>{t("planche.f02.etirer.axe")}</th>
                  <th>{t("planche.f02.etirer.facteur")}</th>
                  <th>{t("planche.f02.etirer.dimension")}</th>
                  <th>{t("planche.f02.etirer.verrou")}</th>
                </tr>
              </thead>
              <tbody>
                {AXES_CIBLE.map((a) => (
                  <tr key={a} data-planche-etirer-ligne={a}>
                    <td className={`planche-f02-axe-${a}`}>{a.toUpperCase()}</td>
                    <td data-planche-etirer-facteur={a}>{e.facteurs ? deux(e.facteurs[a], sep) : "—"}</td>
                    <td>
                      {e.avant && e.apres ? (
                        <>
                          {deux(e.avant[a], sep)} <IconeSandbox nom="vers" className="planche-f02-vers" /> <b>{deux(e.apres[a], sep)} m</b>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={e.verrous.includes(a)}
                        disabled={lecture}
                        aria-label={t("planche.f02.etirer.verrouiller", { axe: a.toUpperCase() })}
                        onChange={() => configurer("verrou", a)}
                        data-planche-etirer-verrou={a}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="planche-f02-note">{t("planche.f02.etirer.verrou-aide")}</p>
          </>
        ) : (
          <table className="planche-f02-table">
            <thead>
              <tr>
                <th colSpan={2}>{t("planche.f02.etirer.apercu")}</th>
              </tr>
            </thead>
            <tbody>
              {e.mode === "plans" ? (
                <>
                  <tr>
                    <td>{t("planche.f02.etirer.sommets")}</td>
                    <td data-planche-etirer-sommets>{`${e.etires} · ${e.deplaces} · ${e.fixes}`}</td>
                  </tr>
                  <tr>
                    <td>{t("planche.f02.etirer.longueur")}</td>
                    <td data-planche-etirer-longueur>
                      {e.longueurAvant === null ? (
                        "—"
                      ) : (
                        <>
                          {deux(e.longueurAvant, sep)} <IconeSandbox nom="vers" className="planche-f02-vers" /> <b>{deux(e.longueurApres ?? e.longueurAvant, sep)} m</b>
                        </>
                      )}
                    </td>
                  </tr>
                </>
              ) : (
                <>
                  <tr>
                    <td>{t("planche.f02.etirer.objets")}</td>
                    <td data-planche-etirer-objets>{`${e.objetsDeplaces} · ${e.objetsEtires}`}</td>
                  </tr>
                  <tr>
                    <td>{t("planche.f02.etirer.murs")}</td>
                    <td data-planche-etirer-murs>
                      {e.murs.length}
                      {e.murs.length > 0 && (
                        <>
                          {" ("}
                          {e.murs.map((m, i) => (
                            <span key={m.id}>
                              {i > 0 && ", "}
                              {deux(m.avant, sep)} <IconeSandbox nom="vers" className="planche-f02-vers" /> <b>{deux(m.apres, sep)} m</b>
                            </span>
                          ))}
                          {")"}
                        </>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td>{t("planche.f02.etirer.baies")}</td>
                    <td data-planche-etirer-baies>{`${e.baiesDeplacees} · ${e.baiesGardees}`}</td>
                  </tr>
                </>
              )}
              <tr>
                <td>{t("planche.f02.etirer.pliees")}</td>
                <td data-planche-etirer-pliees>{e.pliees}</td>
              </tr>
            </tbody>
          </table>
        )}
        <div className="planche-f02-actions">
          <button type="button" className="planche-f02-appliquer" disabled={!e.pret} onClick={appliquer} data-planche-etirer-appliquer>
            {t("planche.f02.etirer.appliquer")}
          </button>
          <button type="button" onClick={() => configurer("annuler", "")} data-planche-etirer-annuler>
            {t("planche.f02.etirer.annuler")}
          </button>
        </div>
        {e.composantPartage && <p className="planche-f02-encart" data-planche-etirer-composant>{t("planche.f02.coplanaire.composant")}</p>}
        <p className="planche-f02-note">{t(`planche.f02.etirer.note.${e.mode}` as CleMessage)}</p>
      </div>
    </section>
  );
}

/** « Copier le long d'un chemin » (F02, lot 3, point 76) : répartition, valeur du mode, orientation, aperçu. */
export function PanneauCopierChemin({ vue, sep, configurer, appliquer, lecture }: { vue: VueOutil; sep: "." | ","; configurer: (option: string, valeur: string) => void; appliquer: () => void; lecture: boolean }) {
  const c = vue.copierChemin;
  if (!c) return null;
  const champ = (unite: string | null) => (
    <label className="planche-f02-altitude">
      <input
        value={c.valeur}
        inputMode={c.repartition === "nombre" ? "numeric" : "decimal"}
        disabled={lecture}
        aria-label={t(`planche.f02.chemin.champ.${c.repartition}` as CleMessage)}
        onKeyDown={arreter}
        onChange={(ev) => configurer("valeur", ev.target.value)}
        data-planche-chemin-valeur
      />
      {unite && <span aria-hidden="true">{unite}</span>}
    </label>
  );
  const copies = c.copies === null ? "—" : String(c.copies);
  return (
    <section className="planche-panneau planche-f02" aria-label={t("planche.f02.chemin.titre")} data-planche-panneau="copier-chemin" data-planche-chemin-repartition={c.repartition}>
      <Tete id="copier-chemin" />
      <div className="canevas-panneau-corps">
        <p className="planche-f02-aide">{t(`planche.f02.chemin.aide.${c.repartition}` as CleMessage)}</p>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.chemin.repartition")}</th>
            </tr>
          </thead>
          <tbody>
            {(["pas", "nombre", "ajuste"] as const).map((r) => (
              <tr key={r} className={c.repartition === r ? "planche-f02-courante" : undefined}>
                <td>
                  <label className="planche-f02-choix">
                    <input type="radio" name="planche-f02-chemin-repartition" checked={c.repartition === r} disabled={lecture} onChange={() => configurer("repartition", r)} data-planche-chemin-choix={r} />
                    {t(`planche.f02.chemin.repartition.${r}` as CleMessage)}
                  </label>
                </td>
                <td className="planche-f02-vide">{r === "pas" ? t("planche.f02.etirer.defaut") : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t(`planche.f02.chemin.titre-mode.${c.repartition}` as CleMessage)}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t(`planche.f02.chemin.champ.${c.repartition}` as CleMessage)}</td>
              <td>{champ(c.repartition === "nombre" ? null : "m")}</td>
            </tr>
            {c.repartition === "pas" && (
              <tr>
                <td>{t("planche.f02.chemin.base")}</td>
                <td data-planche-chemin-base={c.baseCliquee ? "clic" : "defaut"}>
                  {t(c.baseCliquee ? "planche.f02.chemin.base.clic" : "planche.f02.chemin.base.defaut")} <span className="planche-f02-vide">· {t("planche.f02.chemin.base.aide")}</span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.chemin.orientation")}</th>
            </tr>
          </thead>
          <tbody>
            {(["chemin", "fixe"] as const).map((o) => (
              <tr key={o} className={c.orientation === o ? "planche-f02-courante" : undefined}>
                <td>
                  <label className="planche-f02-choix">
                    <input type="radio" name="planche-f02-chemin-orientation" checked={c.orientation === o} disabled={lecture} onChange={() => configurer("orientation", o)} data-planche-chemin-orientation={o} />
                    {t(`planche.f02.chemin.orientation.${o}` as CleMessage)}
                  </label>
                </td>
                <td className="planche-f02-vide">{o === "chemin" ? t("planche.f02.etirer.defaut") : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.etirer.apercu")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("planche.f02.chemin.chemin")}</td>
              <td data-planche-chemin-longueur>
                {c.longueur === null ? "—" : t(c.ferme ? "planche.f02.chemin.chemin.ferme" : "planche.f02.chemin.chemin.ouvert", { longueur: deux(c.longueur, sep), aretes: String(c.aretes) })}
              </td>
            </tr>
            <tr>
              <td>{t("planche.f02.chemin.copies")}</td>
              <td data-planche-chemin-copies={c.copies ?? undefined}>
                <b>{copies}</b>
                {c.copies !== null && c.repartition === "pas" && ` ${t("planche.f02.chemin.objets-original", { n: String(c.copies + 1) })}`}
                {c.copies !== null && c.repartition === "ajuste" && ` ${t("planche.f02.chemin.objets", { n: String(c.copies + 1) })}`}
              </td>
            </tr>
            <tr>
              <td>{t(`planche.f02.chemin.troisieme.${c.repartition}` as CleMessage)}</td>
              <td data-planche-chemin-mesure>{c.repartition === "pas" ? (c.reste === null ? "—" : `${deux(c.reste, sep)} m`) : c.entraxe === null ? "—" : `${deux(c.entraxe, sep)} m`}</td>
            </tr>
          </tbody>
        </table>
        <div className="planche-f02-actions">
          <button type="button" className="planche-f02-appliquer" disabled={!c.pret} onClick={appliquer} data-planche-chemin-appliquer>
            {t("planche.f02.chemin.appliquer")}
          </button>
          <button type="button" onClick={() => configurer("annuler", "")} data-planche-chemin-annuler>
            {t("planche.f02.etirer.annuler")}
          </button>
        </div>
        <p className="planche-f02-note">{t(`planche.f02.chemin.note.${c.repartition}` as CleMessage)}</p>
      </div>
    </section>
  );
}

/** Tableau de choix (boutons radio), le défaut marqué « par défaut ». */
function Choix<T extends string>({ titre, nom, valeurs, courant, defaut, libelle, configurer, option, lecture, data }: { titre: string; nom: string; valeurs: readonly T[]; courant: T | null; defaut: T | null; libelle: (v: T) => string; configurer: (option: string, valeur: string) => void; option: string; lecture: boolean; data: string }) {
  return (
    <table className="planche-f02-table">
      <thead>
        <tr>
          <th colSpan={2}>{titre}</th>
        </tr>
      </thead>
      <tbody>
        {valeurs.map((v) => (
          <tr key={v} className={courant === v ? "planche-f02-courante" : undefined}>
            <td>
              <label className="planche-f02-choix">
                <input type="radio" name={`planche-f02-${nom}`} checked={courant === v} disabled={lecture} onChange={() => configurer(option, v)} {...{ [`data-planche-${data}`]: v }} />
                {libelle(v)}
              </label>
            </td>
            <td className="planche-f02-vide">{v === defaut ? t("planche.f02.etirer.defaut") : null}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** « Projeter sur une face » (F02, lot 5, point 85) : direction, résultat, aperçu. */
export function PanneauProjeterFace({ vue, sep, configurer, appliquer, lecture }: { vue: VueOutil; sep: "." | ","; configurer: (option: string, valeur: string) => void; appliquer: () => void; lecture: boolean }) {
  const p = vue.projeterFace;
  if (!p) return null;
  return (
    <section className="planche-panneau planche-f02" aria-label={t("planche.f02.projeter.titre")} data-planche-panneau="projeter-face" data-planche-projeter-face={p.faceChoisie ? "choisie" : "aucune"}>
      <Tete id="projeter-face" />
      <div className="canevas-panneau-corps">
        <p className="planche-f02-aide">{t("planche.f02.projeter.aide")}</p>
        <Choix titre={t("planche.f02.projeter.direction")} nom="projeter-direction" valeurs={["face", "vue"] as const} courant={p.direction} defaut="face" libelle={(v) => t(`planche.f02.projeter.direction.${v}` as CleMessage)} configurer={configurer} option="direction" lecture={lecture} data="projeter-direction" />
        <Choix titre={t("planche.f02.projeter.resultat")} nom="projeter-resultat" valeurs={["groupe", "dans"] as const} courant={p.resultat} defaut="groupe" libelle={(v) => t(`planche.f02.projeter.resultat.${v}` as CleMessage)} configurer={configurer} option="resultat" lecture={lecture} data="projeter-resultat" />
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.etirer.apercu")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("planche.f02.projeter.face")}</td>
              <td data-planche-projeter-aire>{p.aire === null || p.pente === null ? "—" : t("planche.f02.projeter.face.valeur", { aire: deux(p.aire, sep), pente: dixieme(p.pente, sep) })}</td>
            </tr>
            <tr>
              <td>{t("planche.f02.projeter.projetees")}</td>
              <td data-planche-projeter-projetees={p.projetees ?? undefined}>
                {p.projetees === null ? "—" : (
                  <>
                    <b>{p.projetees}</b> · {t("planche.f02.projeter.coupees", { n: String(p.coupees ?? 0) })}
                  </>
                )}
              </td>
            </tr>
            <tr>
              <td>{t("planche.f02.projeter.distance")}</td>
              <td>{p.distance === null ? "—" : `${deux(p.distance, sep)} m`}</td>
            </tr>
          </tbody>
        </table>
        <div className="planche-f02-actions">
          <button type="button" className="planche-f02-appliquer" disabled={!p.pret} onClick={appliquer} data-planche-projeter-appliquer>
            {t("planche.f02.projeter.appliquer")}
          </button>
          <button type="button" onClick={() => configurer("annuler", "")} data-planche-projeter-annuler>
            {t("planche.f02.etirer.annuler")}
          </button>
        </div>
        <p className="planche-f02-note">{t("planche.f02.projeter.note")}</p>
      </div>
    </section>
  );
}

const AXES_PANNEAU = ["z", "x", "y"] as const;

/** « Déformer » (F02, lot 5, point 85) : mode, profil, axe, point fixe, tranches, aperçu. */
export function PanneauDeformer({ vue, sep, configurer, appliquer, lecture }: { vue: VueOutil; sep: "." | ","; configurer: (option: string, valeur: string) => void; appliquer: () => void; lecture: boolean }) {
  const d = vue.deformer;
  if (!d) return null;
  const courbe = d.mode === "tordre" || (d.mode === "effiler" && d.profil !== "droit");
  const valeur = (() => {
    if (d.valeurLue === null) return "—";
    if (d.mode === "effiler") return `${dixieme(d.valeurLue * 100, sep)} %`;
    if (d.mode === "tordre") return `${dixieme(d.valeurLue, sep)}°`;
    return `${deux(d.valeurLue, sep)} m`;
  })();
  return (
    <section className="planche-panneau planche-f02" aria-label={t("planche.f02.deformer.titre")} data-planche-panneau="deformer" data-planche-deformer-mode={d.mode}>
      <Tete id="deformer" />
      <div className="canevas-panneau-corps">
        <p className="planche-f02-aide">{t("planche.f02.deformer.aide")}</p>
        <Choix titre={t("planche.f02.deformer.mode")} nom="deformer-mode" valeurs={["effiler", "tordre", "cisailler"] as const} courant={d.mode} defaut="effiler" libelle={(v) => t(`planche.f02.deformer.mode.${v}` as CleMessage)} configurer={configurer} option="mode" lecture={lecture} data="deformer-choix" />
        {d.mode === "effiler" && (
          <Choix titre={t("planche.f02.deformer.profil")} nom="deformer-profil" valeurs={["droit", "s", "renfle"] as const} courant={d.profil} defaut="droit" libelle={(v) => t(`planche.f02.deformer.profil.${v}` as CleMessage)} configurer={configurer} option="profil" lecture={lecture} data="deformer-profil" />
        )}
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.deformer.axe-point")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("planche.f02.deformer.axe")}</td>
              <td>
                {AXES_PANNEAU.map((a) => (
                  <label key={a} className="planche-f02-choix">
                    <input type="radio" name="planche-f02-deformer-axe" checked={d.axe === a} disabled={lecture} onChange={() => configurer("axe", a)} data-planche-deformer-axe={a} />
                    {d.axe === a ? <b>{t(`planche.f02.deformer.axe.${a}` as CleMessage)}</b> : t(`planche.f02.deformer.axe.${a}` as CleMessage)}
                  </label>
                ))}
                {d.axeParDefaut && <span className="planche-f02-vide"> {t("planche.f02.deformer.axe.defaut")}</span>}
              </td>
            </tr>
            {d.mode === "cisailler" && (
              <tr>
                <td>{t("planche.f02.deformer.glissement")}</td>
                <td>
                  {AXES_PANNEAU.filter((a) => a !== d.axe).map((a) => (
                    <label key={a} className="planche-f02-choix">
                      <input type="radio" name="planche-f02-deformer-glissement" checked={d.glissement === a} disabled={lecture} onChange={() => configurer("glissement", a)} data-planche-deformer-glissement={a} />
                      {t(`planche.f02.deformer.axe.${a}` as CleMessage)}
                    </label>
                  ))}
                </td>
              </tr>
            )}
            <tr>
              <td>{t("planche.f02.deformer.point-fixe")}</td>
              <td data-planche-deformer-point-fixe={d.pointFixeClique ? "clic" : "defaut"}>
                {t(d.pointFixeClique ? "planche.f02.deformer.point-fixe.clic" : "planche.f02.deformer.point-fixe.defaut")} <span className="planche-f02-vide">· {t("planche.f02.chemin.base.aide")}</span>
              </td>
            </tr>
            <tr>
              <td>{t("planche.f02.deformer.tranches")}</td>
              <td>
                {courbe ? (
                  <>
                    <label className="planche-f02-altitude">
                      <input value={d.tranches} inputMode="numeric" disabled={lecture} aria-label={t("planche.f02.deformer.tranches")} onKeyDown={arreter} onChange={(ev) => configurer("tranches", ev.target.value)} data-planche-deformer-tranches />
                    </label>{" "}
                    <span className="planche-f02-vide">{t("planche.f02.deformer.tranches.aide")}</span>
                  </>
                ) : (
                  <>
                    1 <span className="planche-f02-vide">{t(d.mode === "cisailler" ? "planche.f02.deformer.tranches.cisailler" : "planche.f02.deformer.tranches.droit")}</span>
                  </>
                )}
              </td>
            </tr>
          </tbody>
        </table>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.etirer.apercu")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t(`planche.f02.deformer.valeur.${d.mode}` as CleMessage)}</td>
              <td data-planche-deformer-valeur>
                <b>{valeur}</b>
              </td>
            </tr>
            <tr>
              <td>{t("planche.f02.deformer.redecoupees")}</td>
              <td data-planche-deformer-tranches-effectives={d.tranchesEffectives}>{d.tranchesEffectives > 1 ? t("planche.f02.deformer.redecoupees.n", { n: String(d.tranchesEffectives) }) : "0"}</td>
            </tr>
          </tbody>
        </table>
        <div className="planche-f02-actions">
          <button type="button" className="planche-f02-appliquer" disabled={!d.pret} onClick={appliquer} data-planche-deformer-appliquer>
            {t("planche.f02.deformer.appliquer")}
          </button>
          <button type="button" onClick={() => configurer("annuler", "")} data-planche-deformer-annuler>
            {t("planche.f02.etirer.annuler")}
          </button>
        </div>
        <p className="planche-f02-note">{t(d.mode === "cisailler" ? "planche.f02.deformer.note.cisailler" : "planche.f02.deformer.note")}</p>
      </div>
    </section>
  );
}

const AXES_CHARNIERE = ["y", "x", "z"] as const;

/** « Plier » (F02, lot 6, point 89) : mode, longueur et charnière, point fixe, segments, aperçu. */
export function PanneauPlier({ vue, sep, configurer, appliquer, lecture }: { vue: VueOutil; sep: "." | ","; configurer: (option: string, valeur: string) => void; appliquer: () => void; lecture: boolean }) {
  const p = vue.plier;
  if (!p) return null;
  const longueur = p.longueur === null ? "—" : `${deux(p.longueur, sep)} m`;
  const redecoupees = p.longues === null ? "—" : t("planche.f02.plier.redecoupees.n", { n: String(p.longues), s: p.segments });
  const apercu: [string, ReactNode, string][] =
    p.mode === "courbe"
      ? [
          [
            t("planche.f02.plier.courbe"),
            p.courbe === null ? "—" : (
              <>
                <b>{deux(p.courbe, sep)} m</b> · {t("planche.f02.plier.courbe.aretes", { n: String(p.courbeAretes) })} · {t(p.courbeFermee ? "planche.f02.plier.courbe.fermee" : "planche.f02.plier.courbe.ouverte")}
              </>
            ),
            "courbe",
          ],
          [t("planche.f02.plier.suivie"), p.courbe === null ? "—" : t("planche.f02.plier.suivie.valeur", { l: longueur, c: `${deux(p.courbe, sep)} m` }), "suivie"],
        ]
      : p.mode === "angle"
        ? [
            [t("planche.f02.plier.angle"), <b key="a">{p.angle === null ? "—" : `${dixieme(p.angle, sep)}°`}</b>, "angle"],
            [t("planche.f02.plier.rayon-deduit"), p.rayon === null ? "—" : `${deux(p.rayon, sep)} m`, "rayon"],
          ]
        : [
            [t("planche.f02.plier.rayon"), <b key="r">{p.rayon === null ? "—" : `${deux(p.rayon, sep)} m`}</b>, "rayon"],
            [t("planche.f02.plier.angle-deduit"), p.angle === null ? "—" : `${dixieme(p.angle, sep)}°`, "angle"],
          ];
  return (
    <section className="planche-panneau planche-f02" aria-label={t("planche.f02.plier.titre")} data-planche-panneau="plier" data-planche-plier-mode={p.mode}>
      <Tete id="plier" />
      <div className="canevas-panneau-corps">
        <p className="planche-f02-aide">{t("planche.f02.plier.aide")}</p>
        <Choix titre={t("planche.f02.plier.mode")} nom="plier-mode" valeurs={["angle", "rayon", "courbe"] as const} courant={p.mode} defaut="angle" libelle={(v) => t(`planche.f02.plier.mode.${v}` as CleMessage)} configurer={configurer} option="mode" lecture={lecture} data="plier-choix" />
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.plier.longueur-charniere")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("planche.f02.plier.longueur")}</td>
              <td data-planche-plier-longueur={p.longueur ?? undefined}>
                {p.longueur === null || p.longueurAxe === null ? "—" : (
                  <>
                    <b>{longueur}</b> {t("planche.f02.plier.longueur.selon", { axe: t(`planche.f02.plier.axe.${p.longueurAxe}` as CleMessage) })}
                  </>
                )}
              </td>
            </tr>
            {p.mode === "courbe" ? (
              <tr>
                <td>{t("planche.f02.plier.plan")}</td>
                <td>
                  <b>{t("planche.f02.plier.plan.courbe")}</b>
                </td>
              </tr>
            ) : (
              <tr>
                <td>{t("planche.f02.plier.charniere")}</td>
                <td>
                  {AXES_CHARNIERE.filter((a) => a !== p.longueurAxe).map((a) => (
                    <label key={a} className="planche-f02-choix">
                      <input type="radio" name="planche-f02-plier-charniere" checked={p.charniere === a} disabled={lecture} onChange={() => configurer("charniere", a)} data-planche-plier-charniere={a} />
                      {p.charniere === a ? <b>{t(`planche.f02.deformer.axe.${a}` as CleMessage)}</b> : t(`planche.f02.deformer.axe.${a}` as CleMessage)}
                    </label>
                  ))}
                  {p.charniereParDefaut && <span className="planche-f02-vide"> {t("planche.f02.plier.charniere.defaut")}</span>}
                </td>
              </tr>
            )}
            <tr>
              <td>{t("planche.f02.deformer.point-fixe")}</td>
              <td data-planche-plier-point-fixe={p.pointFixeClique ? "clic" : "defaut"}>
                {p.mode === "courbe" ? (
                  <>
                    {t("planche.f02.plier.point-fixe.courbe")} <span className="planche-f02-vide">· {t("planche.f02.plier.point-fixe.courbe.aide")}</span>
                  </>
                ) : (
                  <>
                    {t(p.pointFixeClique ? "planche.f02.deformer.point-fixe.clic" : "planche.f02.plier.point-fixe.defaut")} <span className="planche-f02-vide">· {t("planche.f02.chemin.base.aide")}</span>
                  </>
                )}
              </td>
            </tr>
            <tr>
              <td>{t("planche.f02.plier.segments")}</td>
              <td>
                <label className="planche-f02-altitude">
                  <input value={p.segments} inputMode="numeric" disabled={lecture} aria-label={t("planche.f02.plier.segments")} onKeyDown={arreter} onChange={(ev) => configurer("segments", ev.target.value)} data-planche-plier-segments />
                </label>{" "}
                <span className="planche-f02-vide">{t("planche.f02.deformer.tranches.aide")}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <table className="planche-f02-table">
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.f02.etirer.apercu")}</th>
            </tr>
          </thead>
          <tbody>
            {apercu.map(([libelle, valeur, cle]) => (
              <tr key={cle}>
                <td>{libelle}</td>
                <td data-planche-plier-apercu={cle}>{valeur}</td>
              </tr>
            ))}
            <tr>
              <td>{t("planche.f02.deformer.redecoupees")}</td>
              <td data-planche-plier-redecoupees={p.longues ?? undefined}>{redecoupees}</td>
            </tr>
          </tbody>
        </table>
        <div className="planche-f02-actions">
          <button type="button" className="planche-f02-appliquer" disabled={!p.pret} onClick={appliquer} data-planche-plier-appliquer>
            {t("planche.f02.plier.appliquer")}
          </button>
          <button type="button" onClick={() => configurer("annuler", "")} data-planche-plier-annuler>
            {t("planche.f02.etirer.annuler")}
          </button>
        </div>
        <p className="planche-f02-note">{t("planche.f02.plier.note")}</p>
      </div>
    </section>
  );
}
