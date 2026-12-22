/**
 * Panneau « Armoire » (Skrine, maquette M2 visée le 22.12.2026 ; décisions D-M2-1 à 3). Il accompagne l'outil Caisson
 * quand « Colonnes aménagées » est coché : un croquis de face où l'on choisit une colonne (clic ou toucher), puis son
 * aménagement : étagères, penderie, tiroirs ou vide. La pose et la modification passent par l'outil Caisson (même verrou,
 * un pas d'annulation). Tringle et coulisses sont des réservations « non évaluées », jamais des panneaux. Aucune valeur
 * par défaut : un champ vide bloque la pose avec son motif.
 */
import { useState } from "react";
import { controlesArmoire, lireNombreSaisi, planCaisson, type CotesCaisson } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { amenagementVide, type GenreAmenagement, type ModeCasesBois, type SaisieAmenagement, type SaisieCaisson } from "./barre-caisson";
import { amenagementsAlignes, changerNombreTiroirs, lireAmenagement, lireCotesCaisson, placesTiroirs } from "./saisie-caisson";

const picto = (nom: string) => ({ source: "tabler", nom, teinte: "objets" }) as const;
const PICTO_PRECEDENTE = picto("chevron-left");
const PICTO_SUIVANTE = picto("chevron-right");
const PICTO_COPIER = picto("copy");
const PICTO_VIDER = picto("eraser");
const PICTO_MOINS = picto("minus");
const PICTO_PLUS = picto("plus");
const PICTO_POSER = picto("box");
const PICTO_OK = picto("circle-check");
const PICTO_ECART = picto("alert-triangle");

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();
const GENRES: readonly GenreAmenagement[] = ["etageres", "penderie", "tiroirs", "vide"];

export interface PropsPanneauArmoire {
  readonly saisie: SaisieCaisson;
  readonly onSaisie: (s: SaisieCaisson) => void;
  readonly separateur: "." | ",";
  readonly lecture: boolean;
  /** Matière choisie et cotes complètes : l'outil Caisson peut poser. */
  readonly valide: boolean;
  /** Une armoire posée est en cours de modification. */
  readonly edition: boolean;
  readonly onPoser: () => void;
}

/** Motif qui bloque la pose (clé et paramètres), ou `null`. */
export function motifArmoire(s: SaisieCaisson, cotes: CotesCaisson | null, plan: ReturnType<typeof planCaisson> | null, valide: boolean, sep: "." | ","): { readonly cle: CleMessage; readonly n?: string } | null {
  const amenagements = amenagementsAlignes(s);
  if (!amenagements.length) return { cle: "planche.armoire.motif.colonnes" };
  for (const [i, a] of amenagements.entries()) {
    const r = lireAmenagement(a, sep);
    if (!r.ok) return { cle: `planche.armoire.motif.${r.champ}` as CleMessage, n: String(i + 1) };
  }
  if (!cotes) return { cle: "planche.armoire.motif.barre" };
  if (plan && !plan.ok) return plan.colonne !== undefined ? { cle: "planche.armoire.motif.impossible", n: String(plan.colonne + 1) } : { cle: `planche.armoire.motif.plan.${plan.motif}` as CleMessage };
  if (!valide) return { cle: "planche.armoire.motif.matiere" };
  return null;
}

/** Résumé d'une ligne d'un aménagement. */
export function resumeAmenagement(a: SaisieAmenagement): string {
  if (!a.genre) return t("planche.armoire.a-choisir");
  if (a.genre === "etageres") return a.cases.trim() ? t("planche.armoire.resume.etageres", { n: a.cases.trim() }) : t("planche.armoire.genre.etageres");
  if (a.genre === "tiroirs") {
    const n = placesTiroirs(a.tiroirs).length;
    return n ? t("planche.armoire.resume.tiroirs", { n: String(n) }) : t("planche.armoire.genre.tiroirs");
  }
  return t(`planche.armoire.genre.${a.genre}`);
}

export function PanneauArmoire(p: PropsPanneauArmoire) {
  const [choisie, setChoisie] = useState(0);
  const [copie, setCopie] = useState<readonly number[] | null>(null);
  const s = p.saisie;
  const amenagements = amenagementsAlignes(s);
  const n = amenagements.length;
  const i = Math.min(choisie, Math.max(0, n - 1));
  const cotes = lireCotesCaisson(s, false, p.separateur);
  const plan = cotes ? planCaisson(cotes) : null;
  const motif = motifArmoire(s, cotes, plan, p.valide, p.separateur);
  const controles = cotes ? controlesArmoire(cotes, lireNombreSaisi(s.hauteurUtileMin)) : null;
  const nombre = (x: number, d: number) => x.toFixed(d).replace(".", p.separateur);
  const mm = (x: number) => nombre(x * 1000, 0);
  // Largeur à répartir entre les colonnes : hors tout, moins les joues et les séparations (celle que le contrôle compare).
  const largeurARepartir = cotes ? cotes.largeur - (n + 1) * cotes.epaisseur : 0;

  const ecrire = (liste: readonly SaisieAmenagement[]) => p.onSaisie({ ...s, amenagements: liste });
  const modifier = (k: keyof SaisieAmenagement, v: string) => ecrire(amenagements.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  const choisir = (j: number) => {
    setChoisie(j);
    setCopie(null);
  };
  const a = amenagements[i];
  const pas = (d: 1 | -1) => {
    if (!a) return;
    const x = /^\d+$/.test(a.cases.trim()) ? Number(a.cases.trim()) : 0;
    modifier("cases", String(Math.min(20, Math.max(1, x + d))));
  };

  // Croquis de face : pièces relevées du plan, sinon colonnes égales sans pièce.
  const L = cotes?.largeur ?? 1;
  const H = cotes?.hauteur ?? 1;
  const e = cotes?.epaisseur ?? 0;
  const pieces = plan?.ok ? plan.panneaux : [];
  const bords = (() => {
    const seps = pieces.filter((x) => x.role === "separation").map((x) => x.origine[0]).sort((u, v) => u - v);
    if (seps.length === n - 1 && cotes) return Array.from({ length: n }, (_, j) => [j === 0 ? e : seps[j - 1]! + e, j === n - 1 ? L - e : seps[j]!] as const);
    return Array.from({ length: n }, (_, j) => [(j * L) / Math.max(1, n), ((j + 1) * L) / Math.max(1, n)] as const);
  })();
  const Y = (z: number) => H - z;

  return (
    <div className="planche-controle planche-armoire" data-planche-armoire={motif ? "saisie" : "pret"} onKeyDown={arreter}>
      <details data-planche-armoire-section="dimensions">
        <summary>{cotes ? t("planche.armoire.dimensions.resume", { l: mm(cotes.largeur), h: mm(cotes.hauteur), p: mm(cotes.profondeur) }) : t("planche.armoire.dimensions.vide")}</summary>
        <div className="planche-debit-reglages">
          {(["largeur", "hauteur", "profondeur", "epaisseur"] as const).map((k) => (
            <label key={k} className="planche-debit-champ">
              <span>{t(`planche.caisson.champ.${k}`)}</span>
              <span className="planche-reduire-saisie">
                <input value={s[k]} inputMode="decimal" disabled={p.lecture} onChange={(ev) => p.onSaisie({ ...s, [k]: ev.target.value })} onKeyDown={arreter} data-planche-armoire-champ={k} /> m
              </span>
            </label>
          ))}
        </div>
      </details>
      <details data-planche-armoire-section="colonnes">
        <summary>
          {t("planche.armoire.colonnes.resume", { n: String(n) })}
          {controles?.ecartColonnes != null && (Math.abs(controles.ecartColonnes) < 5e-5
            ? <span data-planche-armoire-somme="ok"> · <Pictogramme picto={PICTO_OK} /> {t("planche.armoire.somme.ok")}</span>
            : <span data-planche-armoire-somme="ecart"> · <Pictogramme picto={PICTO_ECART} /> {t("planche.armoire.somme.ecart", { mm: nombre(controles.ecartColonnes * 1000, 1), l: nombre(largeurARepartir * 1000, 1) })}</span>)}
        </summary>
        <label className="planche-debit-champ">
          <span>{t("planche.caisson.colonnes")}</span>
          <select value={s.modeColonnes} disabled={p.lecture} onChange={(ev) => p.onSaisie({ ...s, modeColonnes: ev.target.value as ModeCasesBois })} data-planche-armoire-repartition>
            {(["egale", "pourcentages", "cotes"] as const).map((x) => <option key={x} value={x}>{t(`planche.caisson.${x}`)}</option>)}
          </select>
          <input aria-label={t("planche.caisson.colonnes")} value={s.colonnes} inputMode="decimal" disabled={p.lecture} onChange={(ev) => p.onSaisie({ ...s, colonnes: ev.target.value })} onKeyDown={arreter} data-planche-armoire-champ="colonnes" />
        </label>
        <label className="planche-debit-champ">
          <span>{t("planche.armoire.hauteur-utile")}</span>
          <span className="planche-reduire-saisie">
            <input value={s.hauteurUtileMin} inputMode="decimal" disabled={p.lecture} onChange={(ev) => p.onSaisie({ ...s, hauteurUtileMin: ev.target.value })} onKeyDown={arreter} data-planche-armoire-champ="hauteurUtileMin" /> m
          </span>
        </label>
      </details>
      {n > 0 && (
        <svg className="planche-armoire-croquis" viewBox={`${-0.02 * L} ${-0.02 * H} ${1.04 * L} ${1.04 * H}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label={t("planche.armoire.croquis")} data-planche-armoire-croquis>
          <rect x={0} y={0} width={L} height={H} className="planche-armoire-corps" />
          {bords.map(([x0, x1], j) => (
            <g key={j} role="button" tabIndex={0} aria-pressed={j === i} aria-label={t("planche.armoire.colonne-n", { n: String(j + 1) })} className={j === i ? "planche-armoire-colonne est-choisie" : "planche-armoire-colonne"} onClick={() => choisir(j)} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") choisir(j); }} data-planche-armoire-colonne={j}>
              <rect x={x0} y={e} width={x1 - x0} height={H - 2 * e} />
            </g>
          ))}
          {pieces.filter((x) => x.role === "separation" || x.role === "etagere" || x.role === "facade-tiroir" || x.role === "haut" || x.role === "bas").map((x, k) => (
            <rect key={k} className={`planche-armoire-piece est-${x.role}`} x={x.origine[0]} y={Y(x.origine[2] + x.cotes[2])} width={x.cotes[0]} height={x.cotes[2]} pointerEvents="none" />
          ))}
          {plan?.ok && plan.reservations.filter((r) => r.genre === "tringle").map((r, k) => {
            const b = r.boites[0]!;
            return <line key={k} className="planche-armoire-reservation" x1={b.origine[0]} x2={b.origine[0] + b.cotes[0]} y1={Y(b.origine[2] + b.cotes[2] / 2)} y2={Y(b.origine[2] + b.cotes[2] / 2)} pointerEvents="none" />;
          })}
        </svg>
      )}
      {n > 0 && a && (
        <>
          <div className="planche-debit-barre planche-armoire-nav">
            <button type="button" disabled={n < 2} aria-label={t("planche.armoire.precedente")} title={t("planche.armoire.precedente")} onClick={() => choisir((i - 1 + n) % n)} data-planche-armoire-precedente>
              <Pictogramme picto={PICTO_PRECEDENTE} />
            </button>
            <span data-planche-armoire-choisie={i}>{t("planche.armoire.colonne-sur", { n: String(i + 1), total: String(n) })}</span>
            <button type="button" disabled={n < 2} aria-label={t("planche.armoire.suivante")} title={t("planche.armoire.suivante")} onClick={() => choisir((i + 1) % n)} data-planche-armoire-suivante>
              <Pictogramme picto={PICTO_SUIVANTE} />
            </button>
          </div>
          {amenagements.map((x, j) => (
            <details key={j} open={j === i} data-planche-armoire-section-colonne={j}>
              <summary onClick={(ev) => { ev.preventDefault(); choisir(j); }}>
                {t("planche.armoire.colonne-resume", { n: String(j + 1), resume: resumeAmenagement(x) })}
                {bords[j] && cotes ? ` · ${mm(bords[j]![1] - bords[j]![0])} mm` : ""}
              </summary>
              {j === i && (
                <div className="planche-armoire-colonne-saisie">
                  <label className="planche-debit-champ">
                    <span>{t("planche.armoire.amenagement")}</span>
                    <select value={x.genre} disabled={p.lecture} onChange={(ev) => modifier("genre", ev.target.value)} data-planche-armoire-genre>
                      <option value="">{t("planche.armoire.a-choisir")}</option>
                      {GENRES.map((g) => <option key={g} value={g}>{t(`planche.armoire.genre.${g}`)}</option>)}
                    </select>
                  </label>
                  {x.genre === "etageres" && (
                    <>
                      <label className="planche-debit-champ">
                        <span>{t("planche.armoire.repartition")}</span>
                        <select value={x.modeCases} disabled={p.lecture} onChange={(ev) => modifier("modeCases", ev.target.value)} data-planche-armoire-mode-cases>
                          {(["egale", "pourcentages", "cotes"] as const).map((m) => <option key={m} value={m}>{t(`planche.caisson.${m}`)}</option>)}
                        </select>
                      </label>
                      <div className="planche-debit-champ">
                        <span>{t(x.modeCases === "egale" ? "planche.armoire.cases" : "planche.armoire.cases-valeurs")}</span>
                        <span className="planche-armoire-pas">
                          {x.modeCases === "egale" && (
                            <button type="button" disabled={p.lecture} aria-label={t("planche.armoire.moins")} onClick={() => pas(-1)} data-planche-armoire-moins>
                              <Pictogramme picto={PICTO_MOINS} />
                            </button>
                          )}
                          <input value={x.cases} inputMode={x.modeCases === "egale" ? "numeric" : "decimal"} aria-label={t("planche.armoire.cases")} disabled={p.lecture} onChange={(ev) => modifier("cases", ev.target.value)} onKeyDown={arreter} data-planche-armoire-champ="cases" />
                          {x.modeCases === "egale" && (
                            <button type="button" disabled={p.lecture} aria-label={t("planche.armoire.plus")} onClick={() => pas(1)} data-planche-armoire-plus>
                              <Pictogramme picto={PICTO_PLUS} />
                            </button>
                          )}
                        </span>
                      </div>
                    </>
                  )}
                  {x.genre === "penderie" && champ("penderie", "m")}
                  {x.genre === "tiroirs" && (
                    <>
                      <div className="planche-debit-champ">
                        <span>{t("planche.armoire.tiroirs")}</span>
                        <span className="planche-armoire-pas">
                          <button type="button" disabled={p.lecture || placesTiroirs(x.tiroirs).length <= 1} aria-label={t("planche.armoire.tiroir-moins")} title={t("planche.armoire.tiroir-moins")} onClick={() => modifier("tiroirs", changerNombreTiroirs(x.tiroirs, -1))} data-planche-armoire-tiroir-moins>
                            <Pictogramme picto={PICTO_MOINS} />
                          </button>
                          <output data-planche-armoire-tiroirs={placesTiroirs(x.tiroirs).length}>{placesTiroirs(x.tiroirs).length}</output>
                          <button type="button" disabled={p.lecture || placesTiroirs(x.tiroirs).length >= 20} aria-label={t("planche.armoire.tiroir-plus")} title={t("planche.armoire.tiroir-plus")} onClick={() => modifier("tiroirs", changerNombreTiroirs(x.tiroirs, 1))} data-planche-armoire-tiroir-plus>
                            <Pictogramme picto={PICTO_PLUS} />
                          </button>
                        </span>
                      </div>
                      {champ("tiroirs", "m", true)}
                      {champ("jeu", "m")}
                      {champ("jeuCoulisse", "m")}
                      {champ("profondeurTiroir", "m")}
                    </>
                  )}
                  {(x.genre === "penderie" || x.genre === "tiroirs") && <p className="inspecteur-aide" data-planche-armoire-reservation={x.genre}>{t(`planche.armoire.reservation.${x.genre}`)}</p>}
                  <div className="planche-debit-barre">
                    <button type="button" disabled={p.lecture || n < 2 || !x.genre} onClick={() => setCopie(copie ? null : [])} aria-expanded={copie !== null} data-planche-armoire-copier>
                      <Pictogramme picto={PICTO_COPIER} /> {t("planche.armoire.copier")}
                    </button>
                    <button type="button" disabled={p.lecture || x.genre === "vide"} onClick={() => ecrire(amenagements.map((y, k) => (k === i ? { ...amenagementVide(), genre: "vide" } : y)))} data-planche-armoire-vider>
                      <Pictogramme picto={PICTO_VIDER} /> {t("planche.armoire.vider")}
                    </button>
                  </div>
                  {copie && (
                    <fieldset className="planche-armoire-copie" data-planche-armoire-copie>
                      <legend>{t("planche.armoire.copier-vers")}</legend>
                      {amenagements.map((_, k) => k !== i && (
                        <label key={k}>
                          <input type="checkbox" checked={copie.includes(k)} onChange={(ev) => setCopie(ev.target.checked ? [...copie, k] : copie.filter((c) => c !== k))} data-planche-armoire-copie-colonne={k} /> {t("planche.armoire.colonne-n", { n: String(k + 1) })}
                        </label>
                      ))}
                      <button type="button" disabled={!copie.length} onClick={() => { ecrire(amenagements.map((y, k) => (copie.includes(k) ? { ...x } : y))); setCopie(null); }} data-planche-armoire-copier-ok>
                        <Pictogramme picto={PICTO_COPIER} /> {t("planche.armoire.copier-ok", { n: String(copie.length) })}
                      </button>
                    </fieldset>
                  )}
                </div>
              )}
            </details>
          ))}
        </>
      )}
      {controles && controles.casesBasses.length > 0 && (
        <p className="inspecteur-aide" data-planche-armoire-basses={controles.casesBasses.length}>
          <Pictogramme picto={PICTO_ECART} /> {t("planche.armoire.cases-basses", { colonnes: [...new Set(controles.casesBasses.map((c) => c.colonne + 1))].join(", "), n: String(controles.casesBasses.length) })}
        </p>
      )}
      <p role="status" data-planche-armoire-apercu>
        {plan?.ok
          ? t("planche.armoire.apercu", { panneaux: String(plan.panneaux.length), tringles: String(plan.reservations.filter((r) => r.genre === "tringle").length), coulisses: String(plan.reservations.filter((r) => r.genre === "coulisses").length) })
          : t("planche.armoire.apercu.vide")}
      </p>
      {motif && <p className="inspecteur-aide" data-planche-armoire-motif={motif.cle}>{t(motif.cle, motif.n ? { n: motif.n } : {})}</p>}
      {!motif && <p className="inspecteur-aide" data-planche-armoire-consigne>{t(p.edition ? "planche.armoire.consigne.edition" : "planche.armoire.consigne")}</p>}
      <div className="planche-debit-barre">
        <button type="button" className="est-principal" disabled={p.lecture || !!motif} onClick={p.onPoser} data-planche-armoire-poser>
          <Pictogramme picto={PICTO_POSER} /> {t(p.edition ? "planche.armoire.modifier" : "planche.armoire.poser")}
        </button>
      </div>
    </div>
  );

  function champ(k: "penderie" | "tiroirs" | "jeu" | "jeuCoulisse" | "profondeurTiroir", unite: string, large = false) {
    return (
      <label className="planche-debit-champ">
        <span>{t(`planche.armoire.champ.${k}`)}</span>
        <span className={large ? "planche-reduire-saisie est-large" : "planche-reduire-saisie"}>
          <input value={a![k]} inputMode="decimal" disabled={p.lecture} onChange={(ev) => modifier(k, ev.target.value)} onKeyDown={arreter} data-planche-armoire-champ={k} /> {unite}
        </span>
      </label>
    );
  }
}

