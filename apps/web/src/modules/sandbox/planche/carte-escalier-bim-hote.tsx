import { concevoirEscalierV2, lireEscalierNatifParOccurrence, proposerTremieFormeEscalier, type Modele, type Id } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";
import { useEffect, useRef, useState } from "react";
import type { ObjetSurVolee, PaquetExtension, PlanProjete } from "@parcours/sandbox-planche-model";
import { preparerActionsBimEscalier, type CapacitesBimEscalier, type CibleBimEscalier, type ControleVolee, type CoupeF10Escalier, type DiagnosticObstacleEscalier,
  type ObstacleEscalier, type PlanF10Escalier, type PointFoulee } from "./escaliers-v2-bim-actions";
import { capacitesLectureBimNatives, prouverCarteEscalierActive } from "./escaliers-v2-bim-hote";
import { COMMANDE_CARTE_ESCALIER } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { SectionPliable } from "./section-pliable";
import { gardeeParCarteBim, TOUCHE_COMMANDE_BIM, TOUCHE_RESULTAT_BIM, toucheCarteBim } from "./touches-carte-escalier";
import "./carte-escalier-bim.css";
import { CHEMINS_ICONES_ESCALIERS, ICONE_ACTION_RESULTAT_BIM, ICONE_CALCUL_RESULTAT_BIM, ICONE_COMMANDE_BIM, type NomIconeEscalier } from "./icones-escaliers";
import { NOMBRES } from "../../../lib/i18n";

/** Icône Tabler de la commande, au trait, couleur du texte du bouton ; décorative, le libellé reste le nom accessible. */
function IconeEscalier({ nom }: { nom: NomIconeEscalier }) {
  return <svg aria-hidden="true" data-tabler={nom} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}><path d={CHEMINS_ICONES_ESCALIERS[nom]} /></svg>;
}
/** Touche affichée sur le bouton ; décorative, `aria-keyshortcuts` la dit aux lecteurs d'écran. */
const Touche = ({ nom }: { nom: string }) => <kbd aria-hidden="true" translate="no">{nom}</kbd>;
const avecIcone = { display: "inline-flex", alignItems: "center", gap: "0.4rem" } as const;

type Actions = NonNullable<ReturnType<typeof preparerActionsBimEscalier>>;
type Reponse = ReturnType<Actions["executer"]>;
type Point = readonly [number, number];
type Service = Pick<CapacitesBimEscalier, "cadrerDansVueNative" | "montrerDansVue" | "demanderConfirmationPercement" | "percerTremieNativement" | "enregistrerFichierConfirme" | "modifierFormeNative">;

function Schema({ traits, titre }: { traits: readonly (readonly Point[])[]; titre: string }) {
  const points = traits.flat();
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  const s = Math.max(w, h);
  if (!points.length || !Number.isFinite(s) || s <= 0) return null;
  return <svg role="img" aria-label={titre} viewBox="0 0 100 65" style={{ display: "block", width: "100%", maxHeight: 110 }}>
    {traits.map((tr, i) => <polyline key={i} points={tr.map(([px, py]) => `${50 + (px - x - w / 2) * 53 / s},${32.5 - (py - y - h / 2) * 53 / s}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="0.65" />)}
  </svg>;
}

/**
 * F07.4 P2 : paramètres enregistrés d’une forme native courbe ou hélicoïdale (objet v2). Rien n’est déduit ; le giron
 * sur foulée vient du calcul de conception du modèle ; l’échappée n’est pas calculée.
 */
export function lireFormeRadiale(m: Modele, occurrence: Id) {
  const e = lireEscalierNatifParOccurrence(m, occurrence);
  if (e?.genre !== "v2-etude" || e.objet.version !== 2 || e.geometrie !== "intacte") return null;
  const p = e.objet.parametres;
  if (p.type !== "courbe" && p.type !== "helicoidal") return null;
  const conception = concevoirEscalierV2(p);
  // Sans distance de foulée déclarée, le calcul suppose la mi-largeur : le giron sur foulée n'est alors pas évalué.
  const gironFouleeM = conception.ok && p.fouleeM !== undefined ? conception.conception.gironFouleeM ?? null : null;
  const commun = { largeurM: p.largeurM, contremarches: p.contremarches, hauteurM: p.hauteurM, gironFouleeM, sens: p.sens };
  if (p.type === "helicoidal") return { type: "helicoidal" as const, ...commun,
    gironDeclareM: p.gironM, rayonInterieurM: p.rayonInterieurM, fouleeM: p.fouleeM ?? null, degagementEntreToursM: p.degagementEntreToursM };
  return p.trajetM ? { type: "courbe" as const, ...commun, pointsTrace: p.trajetM.length, fouleeM: p.fouleeM } : null;
}

function BlocForme({ forme, quantite }: { forme: NonNullable<ReturnType<typeof lireFormeRadiale>>; quantite: (v: unknown, unite: string) => string }) {
  const sens = forme.sens === "gauche" ? "Gauche" : "Droite";
  const lignes: [string, string][] = forme.type === "helicoidal" ? [
    ["Sens", sens], ["Rayon intérieur", quantite(forme.rayonInterieurM, "m")], ["Distance de foulée", quantite(forme.fouleeM, "m")],
    ["Dégagement entre tours", quantite(forme.degagementEntreToursM, "m")],
  ] : [
    ["Tracé", `instantané de ${forme.pointsTrace} points`], ["Côté intérieur", sens], ["Distance de foulée", quantite(forme.fouleeM, "m")],
  ];
  lignes.push(["Largeur", quantite(forme.largeurM, "m")], ["Contremarches", quantite(forme.contremarches, "")],
    ["Hauteur déclarée", quantite(forme.hauteurM, "m")],
    ...(forme.type === "helicoidal" && forme.fouleeM === null ? [["Giron déclaré", quantite(forme.gironDeclareM, "m")] as [string, string]] : []), ["Giron sur foulée", quantite(forme.gironFouleeM, "m")], ["Échappée", quantite(null, "m")]);
  return <SectionPliable nom="forme" titre={"Forme"} resume={<span>{forme.type === "helicoidal" ? `hélicoïdal, ${forme.contremarches} contremarches`
    : `courbe sur tracé, ${forme.contremarches} contremarches`}</span>}><div data-escalier-bim-forme={forme.type}>
    <dl style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "0.1rem 0.7rem", margin: 0, overflowWrap: "break-word" }}>
      {lignes.map(([nom, valeur]) => <div key={nom} style={{ display: "contents" }}><dt>{nom}</dt><dd style={{ margin: 0, textAlign: "right" }}>{valeur}</dd></div>)}
    </dl>
    <p><small>{forme.type === "helicoidal" ? "Valeurs de l’objet natif. Ce qui n’est pas calculé reste « Non évalué »."
      : "Le tracé est une copie prise à la pose : modifier la courbe d’origine ne change pas l’escalier."}</small></p>
  </div></SectionPliable>;
}

/** Dessin F10 à l'échelle de son cadre : matière coupée pochée, traits vus, foulée et repères de départ et d'arrivée. */
type PlanF10Lu = Extract<PlanF10Escalier, { ok: true }>;
function DessinF10({ dessin, titre, foulee, reperes }: { dessin: PlanProjete; titre: string; foulee?: PlanF10Lu["foulee"]; reperes?: PlanF10Lu["reperes"] }) {
  const c = dessin.cadre;
  if (!c) return null;
  const w = c.max.x - c.min.x, h = c.max.y - c.min.y, L = 100, H = 62;
  const k = Math.min(88 / w, 50 / h);
  if (!Number.isFinite(k) || k <= 0) return null;
  const xy = ({ x, y }: { readonly x: number; readonly y: number }) => [L / 2 + (x - c.min.x - w / 2) * k, H / 2 - (y - c.min.y - h / 2) * k] as const;
  const trace = (points: readonly { readonly x: number; readonly y: number }[]) => points.map((p) => xy(p).map((v) => v.toFixed(3)).join(" ")).join("L");
  const f = foulee?.ok ? foulee : null;
  const repere = (nom: string, p: { readonly x: number; readonly y: number }, i = 0) => { const [x, y] = xy(p);
    return <g key={i} data-escalier-bim-repere={nom}><circle cx={x} cy={y} r="2.6" fill="var(--atelier-accent, currentColor)" />
      <text x={x} y={y + 1.2} textAnchor="middle" fontSize="3.4" fontWeight="700" fill="#fff">{nom}</text></g>; };
  return <svg role="img" aria-label={titre} viewBox={`0 0 ${L} ${H}`} style={{ display: "block", width: "100%", maxHeight: 220, background: "var(--plan-fond, transparent)", borderRadius: 4 }}>
    {dessin.poches.map((p, i) => <path key={i} d={p.boucles.map((b) => `M${trace(b)}Z`).join("")} fillRule="evenodd" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="0.55" />)}
    {(["vu", "coupe"] as const).map((classe) => <path key={classe} d={dessin.traits.filter((t) => t.classe === classe).map((t) => `M${trace([t.a, t.b])}`).join("")}
      fill="none" stroke="currentColor" strokeWidth={classe === "coupe" ? 0.55 : 0.25} />)}
    {f && <path data-escalier-bim-foulee d={`M${trace(f.ligneM)}`} fill="none" stroke="var(--atelier-accent, currentColor)" strokeWidth="0.7" strokeDasharray="2 1.2" />}
    {reperes && <>{repere("D", reperes.departM)}{reperes.arriveesM.map((p, i) => repere("A", p, i))}</>}
  </svg>;
}

const NonEvaluee = ({ motif }: { motif: string }) => <><strong>{"Non évaluée"}</strong>{" · "}<span data-escalier-bim-motif>{motif}</span></>;
const champ = { display: "grid", gap: "0.2rem", margin: "0.5rem 0" } as const;
const pleine = { width: "100%", minWidth: 0 } as const;

function BlocPlanF10({ donnees, coupe, occupee, couper }: {
  donnees: PlanF10Escalier; coupe: CoupeF10Escalier | undefined; occupee: boolean; couper: (planId: string) => (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const [planId, setPlanId] = useState("");
  const nonEvaluee = <span>{"Non évaluée"}</span>;
  if (!donnees.ok) return <SectionPliable nom="plan" titre={"Plan de l’escalier"} resume={nonEvaluee} resultat={donnees}>
    <p data-escalier-bim-f10="non-evaluee"><NonEvaluee motif={donnees.motif} /></p></SectionPliable>;
  const nomCoupe = coupe?.ok ? donnees.coupes.find((p) => p.id === coupe.planId)?.nom : undefined;
  return <div data-escalier-bim-f10={donnees.signature}>
    <SectionPliable nom="plan" titre={"Plan de l’escalier"} resultat={donnees}
      resume={donnees.foulee.ok ? <span>{"Ligne de foulée tracée"}</span> : <span>{"Ligne de foulée non évaluée"}</span>}>
    <DessinF10 dessin={donnees.plan} titre={"Plan de l’escalier relu"} foulee={donnees.foulee} reperes={donnees.reperes} />
    <p><small>{donnees.foulee.ok ? "D : départ. A : arrivée. Pointillé : ligne de foulée." : <><span>{"D : départ. A : arrivée."}</span>{" "}{"Ligne de foulée"}{" : "}<NonEvaluee motif={donnees.foulee.motif} /></>}</small></p>
    </SectionPliable>
    <SectionPliable nom="coupe" titre={"Coupe"} resultat={coupe} resume={coupe?.ok ? <span className="est-abregeable" translate="no">{nomCoupe}</span>
      : coupe || donnees.coupeNonEvaluee || !donnees.coupes.length ? nonEvaluee : <span>{"Aucun plan de coupe choisi"}</span>}>
    {donnees.coupeNonEvaluee ? <p data-escalier-bim-coupe="non-evaluee"><NonEvaluee motif={donnees.coupeNonEvaluee} /></p>
    : donnees.coupes.length ? <>
      <label style={champ}><span>{"Plan de coupe du dessin"}</span>
        <select data-escalier-bim-choix-coupe value={planId} disabled={occupee} onChange={(e) => setPlanId(e.target.value)} style={pleine}>
          <option value="">{"Choisir un plan de coupe"}</option>
          {donnees.coupes.map((p) => <option key={p.id} value={p.id} translate="no">{p.nom}</option>)}
        </select></label>
      <button type="button" data-escalier-bim-couper aria-keyshortcuts={TOUCHE_RESULTAT_BIM.couper} disabled={occupee || !planId} style={avecIcone} onClick={couper(planId)}><IconeEscalier nom={ICONE_CALCUL_RESULTAT_BIM.couper} />{"Calculer la coupe"}<Touche nom={TOUCHE_RESULTAT_BIM.couper} /></button>
    </> : <p data-escalier-bim-coupe="non-evaluee"><NonEvaluee motif="aucun plan de coupe dans le dessin" /></p>}
    {coupe && (coupe.ok ? <div data-escalier-bim-coupe={coupe.planId}>
      <p>{"Plan de coupe"}{" : "}<strong translate="no">{nomCoupe}</strong></p>
      <DessinF10 dessin={coupe.coupe} titre={"Coupe de l’escalier relu"} />
      <p><small>{"Plan et coupe calculés sur la même révision de l’escalier."}</small></p>
    </div> : <p role="status" data-escalier-bim-coupe="non-evaluee">{"Coupe"}{" : "}<NonEvaluee motif={coupe.motif} /></p>)}
    </SectionPliable>
  </div>;
}

const RAPPORTS = { collision: "Traversée", contact: "Contact", separes: "Séparation" } as const;

/** « marche 4 », « marches 1 à 8 », « palier 9 » : espaces insécables entre les nombres. */
const nomMarches = (m: ObjetSurVolee["marches"]) => m && (m.de.rang === m.a.rang ? `${m.de.role} ${m.de.rang}` : `marches ${m.de.rang} à ${m.a.rang}`);

/** Contrôle de toute la volée : hauteur libre minimale, puis chaque objet à l'aplomb. Rien n'est corrigé. */
function BlocHauteurLibre({ volee, occupee, controler, hauteur, montrer }: {
  volee: ControleVolee | undefined; occupee: boolean; controler: (e: React.MouseEvent<HTMLButtonElement>) => void; hauteur: (v: number) => string;
  montrer: CapacitesBimEscalier["montrerDansVue"];
}) {
  const [montree, setMontree] = useState<ObjetSurVolee | null>(null);
  // Un nouveau contrôle ou la fermeture de la carte efface la mise en évidence.
  const montrerRef = useRef(montrer);
  montrerRef.current = montrer;
  useEffect(() => () => { setMontree(null); montrerRef.current?.(null); }, [volee]);
  const v = volee?.ok ? volee : null;
  const traversees = v?.lignes.filter((l) => l.rapport === "collision").length ?? 0;
  const nonEvalues = v ? [...v.lignes, v.entreVolees].filter((l) => l.rapport === "non-evaluee").length : 0;
  const resume = !volee ? <span>{"Aucun contrôle"}</span> : !v ? <span>{"Non évaluée"}</span> : <span className="est-abregeable">
    {v.minimum?.hauteurM == null ? <span>{"Rien au-dessus"}</span> : <><span>{"Minimum"}</span>{" "}<span>{hauteur(v.minimum.hauteurM)}</span></>}
    {traversees > 0 && <>{", "}<span>{traversees === 1 ? "1 traversée" : `${traversees} traversées`}</span></>}
    {nonEvalues > 0 && <>{", "}<span>{nonEvalues === 1 ? "1 non évalué" : `${nonEvalues} non évalués`}</span></>}
  </span>;
  const ligne = (l: ObjetSurVolee, nom: React.ReactNode) => {
    const marches = nomMarches(l.marches);
    const contenu = <>
      <span>{nom}{marches && <>{", "}<small>{marches}</small></>}{l.motif && <small className="planche-volee-motif">{l.motif}</small>}</span>
      <span>{l.rapport === "separes" ? hauteur(l.hauteurM!) : l.rapport === "collision" ? <strong>{RAPPORTS.collision}</strong> : l.rapport === "contact" ? RAPPORTS.contact : "Non évalué"}</span>
    </>;
    const active = montree === l;
    return <li key={l.obstacle} data-escalier-bim-volee-ligne={l.obstacle} data-rapport={l.rapport}>{montrer && v
      ? <button type="button" aria-pressed={active} title="Montrer dans la vue" onClick={() => { setMontree(active ? null : l); montrer(active ? null : v.facesDe(l)); }}>
        <IconeEscalier nom={ICONE_CALCUL_RESULTAT_BIM.montrer} />{contenu}</button>
      : <div>{contenu}</div>}</li>;
  };
  return <SectionPliable nom="hauteur-libre" titre={"Hauteur libre"} resume={resume} resultat={volee}><div data-escalier-bim-volee={!volee ? "sans" : v ? "ok" : "non-evaluee"}>
    <button type="button" data-escalier-bim-controler-volee aria-keyshortcuts={TOUCHE_RESULTAT_BIM["controler-volee"]} disabled={occupee} style={{ ...avecIcone, ...pleine }} onClick={controler}>
      <IconeEscalier nom={ICONE_CALCUL_RESULTAT_BIM["controler-volee"]} />{"Contrôler toute la volée"}<Touche nom={TOUCHE_RESULTAT_BIM["controler-volee"]} /></button>
    <div role="status">
    {volee && !volee.ok && <p><NonEvaluee motif={volee.motif} /></p>}
    {v && <>
      {v.minimum?.hauteurM != null && <dl className="planche-volee-minimum">
        <div><dt>{"Hauteur libre minimale"}</dt><dd data-escalier-bim-hauteur-minimale><strong>{hauteur(v.minimum.hauteurM)}</strong></dd></div>
        <div><dt>{"Endroit"}</dt><dd>{v.minimum.marches && `${v.minimum.marches.de.role === "palier" ? "Palier" : "Marche"} ${v.minimum.marches.de.rang}`}</dd></div>
      </dl>}
      <p><strong>{!v.lignes.length ? "Aucun objet à l’aplomb" : v.lignes.length === 1 ? "1 objet à l’aplomb" : `${v.lignes.length} objets à l’aplomb`}</strong></p>
      <p data-escalier-bim-portee><small>{v.portee.variante === null ? <span>{"Contrôle des objets visibles, sans variante active."}</span>
        : <><span>{"Contrôle des objets visibles, variante active"}</span>{" : "}<span translate="no">{v.portee.variante}</span></>}
        {v.portee.masques > 0 && <>{" "}<span>{v.portee.masques === 1 ? "1 objet masqué à l’aplomb n’est pas contrôlé." : `${v.portee.masques} objets masqués à l’aplomb ne sont pas contrôlés.`}</span></>}</small></p>
      <ul className="planche-volee-lignes">
        {(v.entreVolees.hauteurM !== null || v.entreVolees.rapport === "non-evaluee") && ligne(v.entreVolees, <span>{"Volée du dessus, cet escalier"}</span>)}
        {v.lignes.map((l) => ligne(l, <span translate="no">{l.nom}</span>))}
      </ul>
      {v.entreVolees.rapport === "separes" && v.entreVolees.hauteurM === null && <p><small>{"Aucune volée de cet escalier ne passe au-dessus d’une autre."}</small></p>}
    </>}
    </div>
    <p><small>{"Mesurée à la verticale, du dessus des marches et des paliers aux objets séparés de l’escalier. Un objet traversé ou au contact est listé sans hauteur. Rien n’est corrigé et aucune règle n’est jugée."}</small></p>
  </div></SectionPliable>;
}

function BlocObstacle({ obstacles, points, diagnostic, occupee, controler, mesure, hauteur }: {
  obstacles: readonly ObstacleEscalier[]; points: readonly PointFoulee[]; diagnostic: DiagnosticObstacleEscalier | undefined; occupee: boolean;
  controler: (obstacle: string, rang: number | null) => (e: React.MouseEvent<HTMLButtonElement>) => void; mesure: (v: number) => string; hauteur: (v: number) => string;
}) {
  const [obstacle, setObstacle] = useState("");
  const [rang, setRang] = useState("");
  const groupe = (aplomb: boolean, titre: string) => {
    const liste = obstacles.filter((o) => o.aplomb === aplomb);
    return liste.length ? <optgroup label={titre}>{liste.map((o) => <option key={o.id} value={o.id} translate="no">{o.nom}</option>)}</optgroup> : null;
  };
  const e = diagnostic?.echappee;
  // Une séparation mesurée se résume par sa hauteur ; une traversée, un contact ou une non-évaluation sont toujours dits.
  const resume = diagnostic ? <><span className="est-abregeable" translate="no">{`${diagnostic.nom}, `}</span>
    {!(diagnostic.rapport === "separes" && e) && <span>{diagnostic.rapport === "non-evaluee" ? "Non évaluée" : RAPPORTS[diagnostic.rapport]}{e && ", "}</span>}
    {e && <span>{"échappée"}{" "}{e.ok ? hauteur(e.hauteurM) : "non évaluée"}</span>}</>
    : <span>{obstacles.length ? "Aucun objet contrôlé" : "Aucun autre objet visible"}</span>;
  return <SectionPliable nom="obstacle" titre={"Obstacle désigné"} resume={resume} resultat={diagnostic}><div data-escalier-bim-obstacle>
    {obstacles.length ? <>
      <label style={champ}><span>{"Objet à contrôler"}</span>
        <select data-escalier-bim-choix-obstacle value={obstacle} disabled={occupee} onChange={(x) => setObstacle(x.target.value)} style={pleine}>
          <option value="">{"Choisir un objet"}</option>
          {groupe(true, "À l’aplomb de l’escalier")}{groupe(false, "Ailleurs dans le dessin")}
        </select></label>
      <label style={champ}><span>{"Échappée mesurée depuis la foulée"}</span>
        <select data-escalier-bim-choix-marche value={rang} disabled={occupee || !points.length} onChange={(x) => setRang(x.target.value)} style={pleine}>
          <option value="">{points.length ? "Sans mesure d’échappée" : "Ligne de foulée non évaluée"}</option>
          {points.map((p) => <option key={p.rang} value={p.rang}>{`${p.role === "palier" ? "Palier" : "Marche"} ${p.rang}`}</option>)}
        </select></label>
      <button type="button" data-escalier-bim-controler-obstacle aria-keyshortcuts={TOUCHE_RESULTAT_BIM["controler-obstacle"]} disabled={occupee || !obstacle} style={avecIcone}
        onClick={controler(obstacle, rang ? Number(rang) : null)}><IconeEscalier nom={ICONE_CALCUL_RESULTAT_BIM["controler-obstacle"]} />{"Contrôler l’obstacle"}<Touche nom={TOUCHE_RESULTAT_BIM["controler-obstacle"]} /></button>
    </> : <p>{"Aucun autre objet visible dans le dessin."}</p>}
    {diagnostic && <dl role="status" data-escalier-bim-diagnostic={diagnostic.rapport}>
      <div><dt>{"Objet contrôlé"}</dt><dd translate="no">{diagnostic.nom}</dd></div>
      <div><dt>{"Rapport avec l’escalier"}</dt><dd>{diagnostic.rapport === "non-evaluee" ? <NonEvaluee motif={diagnostic.motif ?? ""} /> : <strong>{RAPPORTS[diagnostic.rapport]}</strong>}</dd></div>
      <div><dt>{"Échappée locale"}</dt><dd data-escalier-bim-echappee={e ? (e.ok ? "mesuree" : "non-evaluee") : "non-demandee"}>{!e ? <NonEvaluee motif="aucune marche choisie" />
        : !e.ok ? <NonEvaluee motif={e.motif} /> : <strong>{hauteur(e.hauteurM)}</strong>}</dd></div>
      {e?.ok && <div><dt>{"Point de mesure"}</dt><dd><span>{`${e.marche.role === "palier" ? "Palier" : "Marche"} ${e.marche.rang}`}</span>
        <small translate="no">{` (x ${mesure(e.marche.point.x)} ; y ${mesure(e.marche.point.y)} ; z ${mesure(e.marche.point.z)})`}</small></dd></div>}
    </dl>}
    <p><small>{"Mesure verticale depuis le dessus de la marche, en un point, contre ce seul objet. Elle ne vaut pas pour toute la volée et ne juge aucune règle."}</small></p>
  </div></SectionPliable>;
}

/** Bouton affiché, pas rangé dans une section repliée. Safari ne connaît `checkVisibility` que depuis la version 17.4. */
export const affiche = (e: Element): boolean => (typeof e.checkVisibility === "function" ? e.checkVisibility() : e.getClientRects().length > 0);

export function CarteEscalierBimHote({ paquet, cible, lireCible, lirePreuve, services, langue, tenirActivation, rendreLaMain, sequenceEnCours, toucheGardee }: {
  paquet: PaquetExtension; cible: CibleBimEscalier; lireCible: () => CibleBimEscalier | null;
  lirePreuve: () => Promise<string | null>; services: Service; langue: "fr" | "en";
  /** Demande de clavier de la commande Maj+B, Maj+6 : tenue une seule fois, dès que la carte est prête. */
  tenirActivation: (occurrence: Id) => boolean;
  rendreLaMain: () => void;
  /** Vrai entre deux temps d'un raccourci du dessin (Ctrl+Maj+Espace, Maj+B…) : la carte ne garde alors aucune touche. */
  sequenceEnCours: () => boolean;
  /** Prévient le dessin qu'une touche s'est arrêtée à la carte : un Maj tenu avec elle n'est pas « Maj seule ». */
  toucheGardee: () => void;
}) {
  const [actions, setActions] = useState<Actions | null>(null);
  const [resultat, setResultat] = useState<Reponse | null>(null);
  const [occupee, setOccupee] = useState(false);
  const [plansEtat, setPlansEtat] = useState<"sans-objet" | "chargement" | "ok" | "indisponible">("sans-objet");
  const vue = !!services.cadrerDansVueNative;
  const carteRef = useRef<HTMLElement>(null);
  /** Vrai pendant le clic déclenché par une vraie touche : un clic de script reste refusé. */
  const parTouche = useRef(false);
  const boutonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    let active = true;
    setActions(null); setResultat(null); setOccupee(false); setPlansEtat("sans-objet");
    void prouverCarteEscalierActive(paquet, lirePreuve).then(async (preuve) => {
      if (!active || !preuve || !lireCible()) return;
      const natif = lireEscalierNatifParOccurrence(cible.modele, cible.occurrence);
      const hote: CapacitesBimEscalier = { ...capacitesLectureBimNatives(cible.modele, cible.occurrence), ...services };
      setActions(preparerActionsBimEscalier(cible, lireCible, hote));
      // Le chargement du même moteur plan ne masque pas la carte et ses autres commandes.
      if (natif?.genre !== "v2-etude" || natif.objet.version !== 2 || natif.geometrie !== "intacte") return;
      setPlansEtat("chargement");
      const plans = (await chargerBooleens().catch(() => null))?.plans;
      if (!active || !lireCible()) return;
      setPlansEtat(plans ? "ok" : "indisponible");
      if (plans) setActions(preparerActionsBimEscalier(cible, lireCible, {
        ...hote, proposerTremie: c => proposerTremieFormeEscalier(c.modele, c.occurrence, plans),
        ...(hote.percerTremieNativement ? { percerTremieNativement: (c, p) => hote.percerTremieNativement!(c, p, plans) } : {}),
      }));
    });
    return () => { active = false; };
    // Les services sont attachés au panneau ; les callbacks consultent uniquement les refs hôte fraîches.
  }, [paquet, cible.planche, cible.modele, cible.occurrence, cible.revision, cible.lecture, vue, langue]); // eslint-disable-line react-hooks/exhaustive-deps
  const pret = actions !== null;
  useEffect(() => { if (pret && tenirActivation(cible.occurrence)) carteRef.current?.focus(); }, [pret, tenirActivation, cible.occurrence]);
  // Le bouton utilisé reprend le focus une fois le calcul fini : la tabulation continue de là, pas du début de la carte.
  useEffect(() => {
    const bouton = boutonRef.current;
    if (occupee || !bouton) return;
    boutonRef.current = null;
    if (bouton.isConnected && !bouton.disabled && bouton.ownerDocument.activeElement === carteRef.current) bouton.focus({ preventScroll: true });
  }, [occupee]);
  if (!actions) return null;
  const forme = lireFormeRadiale(cible.modele, cible.occurrence);
  const ne = "Non évalué";
  const nombres = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 3 });
  const quantite = (v: unknown, unite: string) => typeof v === "number" && Number.isFinite(v) ? `${nombres.format(v)} ${unite}`.trim() : ne;
  // Une hauteur libre se juge au centimètre : « 1,80 m ».
  const deuxDecimales = new Intl.NumberFormat(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const auCentimetre = (v: number) => `${deuxDecimales.format(v)} m`;
  const regles = [
    resultat?.etat === "quantitatifs" && Object.hasOwn(resultat.donnees, "hauteurPoseeM")
      ? ["hauteurPoseeM", "Hauteur de la volée posée", "m"]
      : ["hauteurDeclareeM", "Hauteur déclarée entre niveaux", "m"],
    ["gironDeclareM", "Giron calculé", "m"],
    ["contremarchesDeclarees", "Contremarches déclarées", ""],
    ["largeurM", "Largeur mesurée du solide", "m"],
    ["longueurFouleeM", "Longueur mesurée de la volée", "m"],
    ["volumeM3", "Volume mesuré du solide", "m³"],
    ["echappeeM", "Échappée", "m"],
  ] as const;
  const agir = async (action: () => Reponse | Promise<Reponse>) => {
    setOccupee(true);
    try {
      setResultat(await prouverCarteEscalierActive(paquet, lirePreuve) ? await action() : { etat: "refusee", raison: "indisponible" });
    } catch { setResultat({ etat: "refusee", raison: "echec" }); }
    finally { setOccupee(false); }
  };
  const commencer = (action: () => Reponse | Promise<Reponse>) => (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!(e.nativeEvent.isTrusted || parTouche.current) || occupee) return;
    boutonRef.current = parTouche.current ? null : e.currentTarget;
    void agir(action);
    // Le bouton se grise pendant le calcul : sans ce retour, le clavier irait au dessin et Suppr effacerait l'escalier.
    carteRef.current?.focus({ preventScroll: true });
  };
  const surTouche = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!e.nativeEvent.isTrusted || (e.target as HTMLElement).closest("input, select, textarea, [contenteditable]")) return;
    if (sequenceEnCours()) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); rendreLaMain(); return; }
    if (!gardeeParCarteBim(e)) return;
    // Une touche de la carte n'atteint jamais le dessin, même quand sa commande est indisponible.
    e.preventDefault(); e.stopPropagation();
    toucheGardee();
    const touche = toucheCarteBim(e);
    const bouton = touche && e.currentTarget.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts="${touche}"]`);
    if (!bouton || bouton.disabled || !affiche(bouton)) return;
    parTouche.current = true;
    try { bouton.click(); } finally { parTouche.current = false; }
  };
  return <section ref={carteRef} tabIndex={-1} onKeyDown={surTouche} className="planche-carte-escalier" data-carte-escalier-bim-natif={cible.occurrence} data-escalier-bim-moteur-plan={plansEtat} aria-label={actions.carte.titre} style={{padding: "0.7rem", overflowWrap: "anywhere"}}>
    <h4>{actions.carte.titre} <kbd aria-hidden="true">{afficherRaccourci(COMMANDE_CARTE_ESCALIER.raccourci)}</kbd></h4><p>{actions.carte.description}</p>
    <p className="inspecteur-aide planche-carte-escalier-aide">{"Carte active : une touche lance la commande, Échap rend la main au dessin."}</p>
    {forme && <BlocForme forme={forme} quantite={quantite} />}
    {plansEtat === "chargement" && <p role="status">{"Chargement de la géométrie de trémie…"}</p>}
    {plansEtat === "indisponible" && <p role="status">{"Le moteur de géométrie de trémie est indisponible."}</p>}
    <div style={{display: "grid", gap: "0.45rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 8rem), 1fr))"}}>
      {actions.carte.commandes.map((c) => <div key={c.id}><button type="button" data-commande-bim={c.id} aria-keyshortcuts={TOUCHE_COMMANDE_BIM[c.id]} style={avecIcone}
        disabled={occupee || !("action" in c)}
        {...("action" in c ? { onClick: commencer(() => c.action === "modifier-forme" ? actions.modifierForme() : actions.executer(c.action)) } : { title: c.motif })}><IconeEscalier nom={ICONE_COMMANDE_BIM[c.id]} /><span>{c.libelle}{"formats" in c && c.formats && <small className="planche-carte-escalier-format" translate="no">{c.formats}</small>}</span><Touche nom={TOUCHE_COMMANDE_BIM[c.id]} /></button>
        {"motif" in c && <small style={{display: "block"}}>{c.motif}</small>}</div>)}
    </div>
    {resultat?.etat === "effectuee" && <p role="status">{"Action effectuée."}</p>}
    {resultat?.etat === "refusee" && <p role="status">{resultat.raison === "non-confirmee" ? "Action annulée." : "Action indisponible sur cette sélection."}</p>}
    {resultat?.etat === "plans-coupes" && "genre" in resultat.donnees && resultat.donnees.genre === "plan-f10" && <BlocPlanF10 donnees={resultat.donnees} coupe={resultat.coupe}
      occupee={occupee} couper={(planId) => commencer(() => actions.couper(planId))} />}
    {resultat?.etat === "plans-coupes" && !("genre" in resultat.donnees && resultat.donnees.genre === "plan-f10") && ("genre" in resultat.donnees ? <div data-escalier-bim-projection-etude>
      <p>{"Projection en plan des faces supérieures construites. Coupe non évaluée."}</p>
      <Schema traits={resultat.donnees.traits} titre={"Projection de la géométrie native"} />
    </div> : <div data-escalier-bim-plans>
      <p>{"Emprise de la volée"}: {quantite(resultat.donnees.aireEmpriseM2, "m²")}</p>
      <Schema traits={[[...resultat.donnees.empreinte, resultat.donnees.empreinte[0]!].map((p) => [p.x, p.y])]} titre={"Emprise réelle en plan"} />
      <p>{"Coupe longitudinale au milieu de la volée (m)"}</p>
      <Schema traits={resultat.donnees.coupeLongitudinale} titre={"Coupe du solide réel"} />
    </div>)}
    {resultat?.etat === "quantitatifs" && <dl data-escalier-bim-quantites>{regles.map(([cle, nom, unite]) =>
      <div key={cle}><dt>{nom}</dt><dd>{quantite(resultat.donnees[cle], unite)}</dd></div>)}</dl>}
    {resultat?.etat === "controles" && <><dl data-escalier-bim-controles>
      <div><dt>{"Signature du solide natif"}</dt><dd>{resultat.donnees.signatureIntacte === true ? "Intacte" : "Géométrie modifiée"}</dd></div>
      <div><dt>{"Tolérances dimensionnelles et conformité réglementaire"}</dt><dd>{ne}</dd></div>
    </dl>
    {resultat.obstacles && <BlocHauteurLibre volee={resultat.volee} occupee={occupee} controler={commencer(() => actions.controlerVolee())} hauteur={auCentimetre}
      montrer={services.montrerDansVue} />}
    {resultat.obstacles && <BlocObstacle obstacles={resultat.obstacles} points={resultat.points ?? []} diagnostic={resultat.diagnostic} occupee={occupee}
      controler={(obstacle, rang) => commencer(() => actions.controlerObstacle(obstacle, rang))} mesure={(v) => quantite(v, "m")} hauteur={auCentimetre} />}</>}
    {resultat?.etat === "choix-export" && <p>{resultat.formats.map((f) => <button key={f} type="button" disabled={occupee}
      data-escalier-bim-export={f} aria-keyshortcuts={TOUCHE_RESULTAT_BIM[f]} style={avecIcone} onClick={commencer(() => actions.exporter(f))}><IconeEscalier nom={ICONE_ACTION_RESULTAT_BIM[f]} />{f.toUpperCase()}<Touche nom={TOUCHE_RESULTAT_BIM[f]} /></button>)}</p>}
    {resultat?.etat === "tremie" && <div data-escalier-bim-tremie>
      {resultat.proposition.etat === "a-confirmer" ? <>
        <p>{"Aperçu sur la dalle d’arrivée. Aucun percement appliqué."}</p>
        <Schema traits={[[...resultat.proposition.contour, resultat.proposition.contour[0]!].map((p) => [p.x, p.y])]} titre={"Contour proposé"} />
        {resultat.confirmable && <button type="button" disabled={occupee} data-escalier-bim-percer aria-keyshortcuts={TOUCHE_RESULTAT_BIM.percer} style={avecIcone} onClick={commencer(actions.confirmerTremie)}><IconeEscalier nom={ICONE_ACTION_RESULTAT_BIM.percer} />{"Demander le percement"}<Touche nom={TOUCHE_RESULTAT_BIM.percer} /></button>}
      </> : <p>{resultat.proposition.etat === "deja-percee" ? "Cette trémie existe déjà."
        // Revue de A sur #890 : une ouverture indépendante n'est pas reprise ; un refus du percement est dit avec son motif.
        : resultat.proposition.raison === "ouverture-independante" ? "Une ouverture indépendante occupe ce contour. Elle n’est pas liée à cet escalier : rien n’est percé."
        : resultat.proposition.raison === "tremie-refusee" && resultat.proposition.motif ? <><span>{"Percement refusé :"}</span> <span data-escalier-bim-tremie-motif>{resultat.proposition.motif}</span></>
        : "Aucune trémie valide sur la dalle d’arrivée."}</p>}
    </div>}
  </section>;
}
