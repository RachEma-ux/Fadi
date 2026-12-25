import { apercuNomsScenes, apercuPropagationScenes, OPTIONS_PROPAGATION_SCENES, scenesOrdonnees,
  type DefScene, type DemandeNomsScenes, type DemandePropagationScenes, type Id, type Modele, type OptionPropagationScene } from "@parcours/sandbox-planche-model";
import { useState, type KeyboardEvent } from "react";
import { t } from "../messages";
import { NomProjet, OptionNom } from "./nom-projet";

export interface ActionsLotsScenes {
  preparerCreation: (source: "vue" | "gabarit", nombre: number, m: Modele) => readonly DefScene[];
  noms: (demande: DemandeNomsScenes, avant: Modele) => boolean;
  propager: (demande: DemandePropagationScenes, avant: Modele) => boolean;
}

const arreter = (e: KeyboardEvent) => e.stopPropagation();
function basculer<T>(liste: readonly T[], valeur: T, coche: boolean): T[] {
  return coche ? [...new Set([...liste, valeur])] : liste.filter((x) => x !== valeur);
}
const option = (o: OptionPropagationScene): string => t(`planche.f14.lot.option.${o}`);

export function LotScenes({ modele, active, actions }: { modele: Modele; active: Id | null; actions: ActionsLotsScenes }) {
  const liste = scenesOrdonnees(modele);
  const [mode, setMode] = useState<"creer" | "renommer" | "propager">("creer");
  const [provenance, setProvenance] = useState<"vue" | "gabarit">("vue");
  const [nombre, setNombre] = useState("3");
  const [motif, setMotif] = useState(() => t("planche.f14.lot.motif-defaut"));
  const [debut, setDebut] = useState("1");
  const [sourceChoisie, setSourceChoisie] = useState<Id | null>(null);
  const [cocheesRenommage, setCocheesRenommage] = useState<Id[]>([]);
  const [cocheesPropagation, setCocheesPropagation] = useState<Id[]>([]);
  const [reglages, setReglages] = useState<OptionPropagationScene[]>([]);
  const source = sourceChoisie ?? active ?? liste[0]?.id ?? "";
  const reg = modele.annotations?.reglages?.gabarit;
  const gabaritDispo = !!reg?.scenesTypes.length;
  const cibles = mode === "renommer" ? cocheesRenommage : cocheesPropagation;
  const setCibles = mode === "renommer" ? setCocheesRenommage : setCocheesPropagation;
  const val = Number(nombre);
  const candidates = mode === "creer" && (provenance === "gabarit" || (Number.isInteger(val) && val > 0 && val <= 200))
    ? actions.preparerCreation(provenance, val, modele) : [];
  const demandeNoms: DemandeNomsScenes = mode === "creer"
    ? { genre: "creer", scenes: candidates, motif, debut: Number(debut) }
    : { genre: "renommer", cibles, motif, debut: Number(debut) };
  const demandePropagation: DemandePropagationScenes = { source, cibles: cibles.filter((id) => id !== source), options: reglages };
  const nom = mode === "propager" ? null : apercuNomsScenes(modele, demandeNoms);
  const prop = mode === "propager" ? apercuPropagationScenes(modele, demandePropagation) : null;
  const pret = (prop?.ok && prop.scenes.length > 0) || (!!nom?.ok && (mode === "creer" || nom.lignes.some((l) => l.avant !== l.apres)));
  const appliquer = () => {
    if (prop?.ok && prop.scenes.length) {
      if (actions.propager(demandePropagation, modele)) setCocheesPropagation([]);
    } else if (!prop && nom?.ok && actions.noms(demandeNoms, modele)) {
      setCocheesRenommage([]);
    }
  };
  return (
    <details data-planche-scenes-lot>
      <summary>{t("planche.f14.lot.titre")}</summary>
      <div className="barre-groupe">
        {(["creer", "renommer", "propager"] as const).map((v) => <button type="button" key={v} data-planche-scenes-lot-mode={v}
          aria-pressed={v === mode} onClick={() => setMode(v)}>{t(`planche.f14.lot.mode.${v}`)}</button>)}
      </div>
      {mode === "creer" && <>
        <label>{t("planche.f14.lot.provenance")}{" "}<select value={provenance} onKeyDown={arreter}
          onChange={(e) => setProvenance(e.target.value === "gabarit" ? "gabarit" : "vue")}>
          <option value="vue">{t("planche.f14.lot.vue")}</option>
          <option value="gabarit" disabled={!gabaritDispo}>{t("planche.f14.lot.gabarit")}</option>
        </select></label>
        {provenance === "vue" && <label>{t("planche.f14.lot.nombre")}{" "}
          <input type="number" min={1} max={200} value={nombre} onKeyDown={arreter} onChange={(e) => setNombre(e.target.value)} /></label>}
      </>}
      {mode !== "propager" && <>
        <label>{t("planche.f14.lot.motif")}{" "}
          <input data-planche-scenes-lot-motif maxLength={120} value={motif} onKeyDown={arreter} onChange={(e) => setMotif(e.target.value)} /></label>
        <label>{t("planche.f14.lot.debut")}{" "}
          <input type="number" min={1} value={debut} onKeyDown={arreter} onChange={(e) => setDebut(e.target.value)} /></label>
      </>}
      {mode === "propager" && <label>{t("planche.f14.lot.source")}{" "}
        <select data-planche-scenes-lot-source value={source} onKeyDown={arreter} onChange={(e) => setSourceChoisie(e.target.value)}>
          {liste.map((s) => <OptionNom key={s.id} value={s.id}>{s.nom}</OptionNom>)}
        </select></label>}
      {mode !== "creer" && <fieldset>
        <legend>{t("planche.f14.lot.cibles")}</legend>
        <button type="button" onClick={() => setCibles([])} disabled={!cibles.length}>{t("planche.f14.lot.vider")}</button>
        {liste.filter((s) => mode !== "propager" || s.id !== source).map((s) => <label key={s.id}>
          <input type="checkbox" data-planche-scenes-lot-cible={s.id} checked={cibles.includes(s.id)}
            onChange={(e) => setCibles(basculer(cibles, s.id, e.target.checked))} /> <NomProjet>{s.nom}</NomProjet>
        </label>)}
      </fieldset>}
      {mode === "propager" && <fieldset>
        <legend>{t("planche.f14.lot.options")}</legend>
        {OPTIONS_PROPAGATION_SCENES.map((o) => <label key={o}>
          <input type="checkbox" data-planche-scenes-lot-option={o} checked={reglages.includes(o)}
            onChange={(e) => setReglages(basculer(reglages, o, e.target.checked))} /> {option(o)}
        </label>)}
      </fieldset>}
      {nom?.lignes?.length ? <ol data-planche-scenes-lot-apercu>{nom.lignes.map((s, i) => <li key={s.id ?? i}>
        {mode === "renommer" ? `${s.avant} : ` : ""}{s.apres}{s.doublon && ` — ${t("planche.f14.lot.erreur.doublon")}`}
      </li>)}</ol> : null}
      {prop?.ok && <ul data-planche-scenes-lot-apercu>{prop.lignes.map((l) => <li key={l.id}>
        <strong><NomProjet>{l.nom}</NomProjet></strong> : {l.changees.length ? l.changees.map(option).join(", ") : t("planche.f14.lot.inchangee")}
        {l.nonMemorisees.length > 0 && <> · {t("planche.f14.lot.non-memorisee", { noms: l.nonMemorisees.map(option).join(", ") })}</>}
        {l.echelleNonApplicable && <> · {t("planche.f14.lot.echelle-inapplicable")}</>}
      </li>)}</ul>}
      {nom && !nom.ok && <p role="status">{t(`planche.f14.lot.erreur.${nom.erreur}`)}</p>}
      {prop && !prop.ok && <p role="status">{t(`planche.f14.lot.erreur.${prop.erreur}`)}</p>}
      <button type="button" data-planche-scenes-lot-appliquer disabled={!pret} onClick={appliquer}>{t("planche.f14.lot.appliquer")}</button>
    </details>
  );
}
