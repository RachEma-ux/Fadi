import { useEffect, useState } from "react";
import type { PaquetExtension } from "@parcours/sandbox-planche-model";
import { preparerActionsBimEscalier, type CapacitesBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
import { capacitesLectureBimNatives, prouverCarteEscalierActive } from "./escaliers-v2-bim-hote";

type Actions = NonNullable<ReturnType<typeof preparerActionsBimEscalier>>;
type Reponse = ReturnType<Actions["executer"]>;
type Point = readonly [number, number];
type Service = Pick<CapacitesBimEscalier, "cadrerDansVueNative" | "demanderConfirmationPercement" | "percerTremieNativement" | "enregistrerFichierConfirme">;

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

export function CarteEscalierBimHote({ paquet, cible, lireCible, lirePreuve, services, langue }: {
  paquet: PaquetExtension; cible: CibleBimEscalier; lireCible: () => CibleBimEscalier | null;
  lirePreuve: () => Promise<string | null>; services: Service; langue: "fr" | "en";
}) {
  const [actions, setActions] = useState<Actions | null>(null);
  const [resultat, setResultat] = useState<Reponse | null>(null);
  const [occupee, setOccupee] = useState(false);
  const vue = !!services.cadrerDansVueNative;
  useEffect(() => {
    let active = true;
    setActions(null); setResultat(null); setOccupee(false);
    void prouverCarteEscalierActive(paquet, lirePreuve).then(async (preuve) => {
      if (!active || !preuve || !lireCible()) return;
      const hote = { ...capacitesLectureBimNatives(cible.modele, cible.occurrence), ...services };
      setActions(preparerActionsBimEscalier(cible, lireCible, hote, langue));
    });
    return () => { active = false; };
    // Les services sont attachés au panneau ; les callbacks consultent uniquement les refs hôte fraîches.
  }, [paquet, cible.planche, cible.modele, cible.occurrence, cible.revision, cible.lecture, vue, langue]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!actions) return null;
  const t = (fr: string, en: string) => langue === "fr" ? fr : en;
  const ne = t("Non évalué", "Not assessed");
  const nombres = new Intl.NumberFormat(langue, { maximumFractionDigits: 3 });
  const quantite = (v: unknown, unite: string) => typeof v === "number" && Number.isFinite(v) ? `${nombres.format(v)} ${unite}`.trim() : ne;
  const regles = [
    ["hauteurDeclareeM", t("Hauteur déclarée entre niveaux", "Declared floor-to-floor height"), "m"],
    ["gironDeclareM", t("Giron calculé", "Calculated going"), "m"],
    ["contremarchesDeclarees", t("Contremarches déclarées", "Declared risers"), ""],
    ["largeurM", t("Largeur mesurée du solide", "Measured solid width"), "m"],
    ["longueurFouleeM", t("Longueur mesurée de la volée", "Measured flight length"), "m"],
    ["volumeM3", t("Volume mesuré du solide", "Measured solid volume"), "m³"],
    ["echappeeM", t("Échappée", "Headroom"), "m"],
  ] as const;
  const agir = async (action: () => Reponse | Promise<Reponse>) => {
    setOccupee(true);
    try {
      setResultat(await prouverCarteEscalierActive(paquet, lirePreuve) ? await action() : { etat: "refusee", raison: "indisponible" });
    } catch { setResultat({ etat: "refusee", raison: "echec" }); }
    finally { setOccupee(false); }
  };
  const commencer = (action: () => Reponse | Promise<Reponse>) => (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.nativeEvent.isTrusted && !occupee) void agir(action);
  };
  return <section data-carte-escalier-bim-natif={cible.occurrence} aria-label={actions.carte.titre} style={{padding: "0.7rem", overflowWrap: "anywhere"}}>
    <h4>{actions.carte.titre}</h4><p>{actions.carte.description}</p>
    <div style={{display: "grid", gap: "0.45rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 8rem), 1fr))"}}>
      {actions.carte.commandes.map((c) => <div key={c.id}><button type="button" data-commande-bim={c.id}
        disabled={occupee || !("action" in c)}
        {...("action" in c ? { onClick: commencer(() => actions.executer(c.action)) } : { title: c.motif })}>{c.libelle}</button>
        {"motif" in c && <small style={{display: "block"}}>{c.motif}</small>}</div>)}
    </div>
    {resultat?.etat === "effectuee" && <p role="status">{t("Action effectuée.", "Action completed.")}</p>}
    {resultat?.etat === "refusee" && <p role="status">{resultat.raison === "non-confirmee" ? t("Action annulée.", "Action cancelled.") : t("Action indisponible sur cette sélection.", "Action unavailable for this selection.")}</p>}
    {resultat?.etat === "plans-coupes" && ("genre" in resultat.donnees ? <div data-escalier-bim-projection-etude>
      <p>{t("Projection en plan des faces supérieures construites. Coupe non évaluée.", "Plan projection of the built top faces. Section not assessed.")}</p>
      <Schema traits={resultat.donnees.traits} titre={t("Projection de la géométrie native", "Native geometry projection")} />
    </div> : <div data-escalier-bim-plans>
      <p>{t("Emprise de la volée", "Flight footprint")}: {quantite(resultat.donnees.aireEmpriseM2, "m²")}</p>
      <Schema traits={[[...resultat.donnees.empreinte, resultat.donnees.empreinte[0]!].map((p) => [p.x, p.y])]} titre={t("Emprise réelle en plan", "Actual plan footprint")} />
      <p>{t("Coupe longitudinale au milieu de la volée (m)", "Centreline longitudinal section (m)")}</p>
      <Schema traits={resultat.donnees.coupeLongitudinale} titre={t("Coupe du solide réel", "Section through actual solid")} />
    </div>)}
    {resultat?.etat === "quantitatifs" && <dl data-escalier-bim-quantites>{regles.map(([cle, nom, unite]) =>
      <div key={cle}><dt>{nom}</dt><dd>{quantite(resultat.donnees[cle], unite)}</dd></div>)}</dl>}
    {resultat?.etat === "controles" && <dl data-escalier-bim-controles>
      <div><dt>{t("Signature du solide natif", "Native solid signature")}</dt><dd>{resultat.donnees.signatureIntacte === true ? t("Intacte", "Intact") : t("Géométrie modifiée", "Geometry changed")}</dd></div>
      <div><dt>{t("Tolérances dimensionnelles et conformité réglementaire", "Dimensional tolerances and statutory compliance")}</dt><dd>{ne}</dd></div>
    </dl>}
    {resultat?.etat === "choix-export" && <p>{resultat.formats.map((f) => <button key={f} type="button" disabled={occupee}
      data-escalier-bim-export={f} onClick={commencer(() => actions.exporter(f))}>{f.toUpperCase()}</button>)}</p>}
    {resultat?.etat === "tremie" && <div data-escalier-bim-tremie>
      {resultat.proposition.etat === "a-confirmer" ? <>
        <p>{t("Aperçu sur la dalle d’arrivée. Aucun percement appliqué.", "Preview on the landing slab. No opening cut.")}</p>
        <Schema traits={[[...resultat.proposition.contour, resultat.proposition.contour[0]!].map((p) => [p.x, p.y])]} titre={t("Contour proposé", "Proposed opening outline")} />
        {resultat.confirmable && <button type="button" disabled={occupee} data-escalier-bim-percer onClick={commencer(actions.confirmerTremie)}>{t("Demander le percement", "Request the opening")}</button>}
      </> : <p>{resultat.proposition.etat === "deja-percee" ? t("Cette trémie existe déjà.", "The opening already exists.") : t("Aucune trémie valide sur la dalle d’arrivée.", "No valid opening on the landing slab.")}</p>}
    </div>}
  </section>;
}
