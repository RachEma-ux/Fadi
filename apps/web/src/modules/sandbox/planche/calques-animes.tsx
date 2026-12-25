/**
 * Section « Calques animés » de la Scène de présentation (cas 4, C2) : par plan, les balises du dessin à montrer, à cacher
 * ou à décaler en hauteur. Affichage du lecteur seulement ; chaque changement est un pas d'annulation de la Planche.
 */
import { CALQUES_ANIMES_MAX, DECALAGE_CALQUE_MAX, type CalqueAnime, type Modele, lireNombreSaisi, objetsDuCalque, reglagesPresentationDe, reglerCalquesAnimes } from "@parcours/sandbox-planche-model";
import { useState } from "react";
import { NOMBRES, nombreEcran } from "../../../lib/i18n";
import { t } from "../messages";
import type { PlanAmbiance } from "./panneau-ambiance";
import { SectionPliable } from "./section-pliable";

const metres = (n: number) => n.toLocaleString(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 3 });

function ChampDecalage({ valeur, libelle, inactif, poser }: { valeur: number; libelle: string; inactif: boolean; poser: (v: number) => boolean }) {
  const [texte, saisir] = useState<string | null>(null);
  const [refus, refuser] = useState(false);
  function valider() {
    if (texte === null) return;
    // « −1,5 » : le signe se lit aussi quand il est typographique.
    const lu = lireNombreSaisi(texte.replace("\u2212", "-"));
    const pris = lu !== null && (lu === valeur || poser(lu));
    refuser(!pris);
    if (pris) saisir(null);
  }
  return <>
    <input inputMode="decimal" aria-label={libelle} aria-invalid={refus || undefined} disabled={inactif} value={texte ?? nombreEcran(metres(valeur))}
      onChange={(e) => { saisir(e.target.value); refuser(false); }} onBlur={valider}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") valider(); }} />
    {refus && <span role="alert">{t("planche.calques.refus", { max: String(DECALAGE_CALQUE_MAX) })}</span>}
  </>;
}

export function SectionCalquesAnimes({ modele, plans, lecture, onChanger, onLire, motifLecture }: {
  modele: Modele;
  plans: readonly PlanAmbiance[];
  lecture: boolean;
  onChanger: (m: Modele) => void;
  onLire: (plan: number) => void;
  /** Pourquoi la lecture est impossible ; `null` : possible. */
  motifLecture: string | null;
}) {
  const [choisi, choisir] = useState("");
  const [aAjouter, viser] = useState("");
  const [refus, refuser] = useState(false);
  const calques = reglagesPresentationDe(modele).calques ?? {};
  const balises = modele.annotations?.balises ?? {};
  const rang = Math.max(0, plans.findIndex((p) => p.cle === choisi));
  const plan = plans[rang];
  // Un réglage suit la clé du plan : deux plans de même vue le partagent.
  const communs = plans.flatMap((p, i) => (p.cle === plan?.cle ? [i + 1] : []));
  const liste = (plan && calques[plan.cle]) ?? [];
  const animes = plans.filter((p) => calques[p.cle]?.length);
  const nombre = new Set(animes.flatMap((p) => calques[p.cle]!.map((c) => c.balise))).size;
  const resume = !plans.length ? t("planche.calques.resume.sans-plan") : !nombre ? t("planche.calques.resume.aucun")
    : t(nombre > 1 ? (animes.length > 1 ? "planche.calques.resume.nn" : "planche.calques.resume.n1") : animes.length > 1 ? "planche.calques.resume.1n" : "planche.calques.resume.11", { calques: String(nombre), plans: String(animes.length) });
  const libres = Object.values(balises).filter((b) => !liste.some((c) => c.balise === b.id)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  function poser(suite: readonly CalqueAnime[]): boolean {
    const m = lecture || !plan ? null : reglerCalquesAnimes(modele, plan.cle, suite);
    refuser(!m);
    if (m) onChanger(m);
    return !!m;
  }
  const changer = (c: CalqueAnime, v: Partial<CalqueAnime>) => poser(liste.map((x) => (x === c ? { ...x, ...v } : x)));
  return <SectionPliable nom="calques-animes" titre={t("planche.calques.titre")} resume={resume}>
    <div className="planche-calques-animes">
      {!plan ? <p className="inspecteur-aide">{t("planche.calques.sans-plan")}</p> : <>
        <label>{t("planche.calques.plan")}<select data-planche-calques-plan value={plan.cle} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => { choisir(e.target.value); refuser(false); }}>
          {plans.map((p, i) => plans.findIndex((x) => x.cle === p.cle) === i && <option key={p.cle} value={p.cle} translate="no">{i + 1} · {p.titre}</option>)}
        </select></label>
        {communs.length > 1 && <p className="inspecteur-aide" data-planche-calques-communs>{t("planche.calques.communs", { plans: communs.join(", "), titre: plan.titre })}</p>}
        {liste.length > 0 && <table key={plan.cle}>
          <thead><tr><th scope="col">{t("planche.calques.balise")}</th><th scope="col">{t("planche.calques.montree")}</th><th scope="col">{t("planche.calques.debut")}</th><th scope="col">{t("planche.calques.fin")}</th></tr></thead>
          {liste.map((c) => {
            const nom = balises[c.balise]?.nom ?? t("planche.calques.balise-absente");
            const objets = objetsDuCalque(modele, c.balise).length;
            return <tbody key={c.balise} data-planche-calque={nom}>
              <tr>
                <th scope="row" translate="no">{nom}</th>
                <td><span className="planche-calque-libelle" aria-hidden="true">{t("planche.calques.montree")}</span><input type="checkbox" aria-label={t("planche.calques.champ.montree", { balise: nom })} disabled={lecture} checked={c.montree} onChange={(e) => changer(c, { montree: e.target.checked })} /></td>
                <td><span className="planche-calque-libelle" aria-hidden="true">{t("planche.calques.debut")}</span><ChampDecalage valeur={c.debut} libelle={t("planche.calques.champ.debut", { balise: nom })} inactif={lecture || !c.montree} poser={(debut) => changer(c, { debut })} /></td>
                <td><span className="planche-calque-libelle" aria-hidden="true">{t("planche.calques.fin")}</span><ChampDecalage valeur={c.fin} libelle={t("planche.calques.champ.fin", { balise: nom })} inactif={lecture || !c.montree} poser={(fin) => changer(c, { fin })} /></td>
              </tr>
              <tr><td colSpan={4}><div className="planche-calque-objets">
                <span className={objets ? undefined : "est-vide"}>{t(objets > 1 ? "planche.calques.objets" : objets ? "planche.calques.objet" : "planche.calques.sans-objet", { nombre: String(objets) })}</span>
                <button type="button" disabled={lecture} aria-label={t("planche.calques.champ.retirer", { balise: nom })} onClick={() => poser(liste.filter((x) => x !== c))}>{t("planche.calques.retirer")}</button>
              </div></td></tr>
            </tbody>;
          })}
        </table>}
        <label>{t("planche.calques.a-ajouter")}<select data-planche-calques-balise disabled={lecture || !libres.length} value={aAjouter} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => viser(e.target.value)}>
          <option value="">{t(libres.length ? "planche.calques.choisir" : "planche.calques.aucune-balise")}</option>
          {libres.map((b) => <option key={b.id} value={b.id} translate="no">{b.nom}</option>)}
        </select></label>
        <div className="planche-calques-boutons">
          <button type="button" data-planche-calques-ajouter disabled={lecture || !libres.some((b) => b.id === aAjouter)}
            onClick={() => { if (poser([...liste, { balise: aAjouter, montree: true, debut: 0, fin: 0 }])) viser(""); }}>{t("planche.calques.ajouter")}</button>
          <button type="button" data-planche-calques-lire disabled={motifLecture !== null} title={motifLecture ?? undefined} onClick={() => onLire(rang)}>{t("planche.calques.lire")}</button>
        </div>
        {refus && <p role="alert">{t("planche.calques.refus-balises", { max: String(CALQUES_ANIMES_MAX) })}</p>}
      </>}
      <p className="inspecteur-aide">{t("planche.calques.note")}</p>
      <p className="inspecteur-aide" data-planche-calques-regle>{t("planche.calques.regle")}</p>
    </div>
  </SectionPliable>;
}
