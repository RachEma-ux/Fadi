import { useEffect, useMemo, useRef, useState } from "react";
import {
  FONCTIONS_DYNAMIQUES, joindreImageVariation, planLoiNative, projectionLoiImage, proposerLoiNative, tracerApercuLoi,
  type EffetLoi, type Modele, type PlanImageVariation, type Vec3,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { archiverOriginalFond } from "./fonds-client";
import { NOMBRES } from "../../../lib/i18n";

type Genre = "attracteurs" | "formule" | "image";
type ImageLue = { fichier: File; largeur: number; hauteur: number; largeurPx: number; hauteurPx: number; gris: number[]; miniature: string; canvas: HTMLCanvasElement };
export type ApercuLoi = { avant: Modele; apres: Modele; idsAvant: readonly string[]; selection: readonly string[]; contexteAvant: string };
export type ImageProjeteeLoi = { readonly canvas: HTMLCanvasElement; readonly coins: readonly Vec3[] };
export type CiblePointageLoi = { plan: PlanImageVariation; recevoir: (p: Vec3) => void };
const nombre = (s: string) => s.trim() && /^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s.trim()) ? Number(s.trim().replace(",", ".")) : NaN;

async function lireImage(fichier: File): Promise<ImageLue> {
  if (!["image/png", "image/jpeg"].includes(fichier.type) || fichier.size > 25 * 1024 * 1024 || !fichier.size) throw new Error();
  const image = await createImageBitmap(fichier);
  try {
    const largeurPx = image.width, hauteurPx = image.height;
    if (!largeurPx || !hauteurPx) throw new Error();
    const facteur = Math.min(1, 512 / Math.max(largeurPx, hauteurPx));
    const canvas = document.createElement("canvas");
    const largeur = canvas.width = Math.max(1, Math.round(largeurPx * facteur));
    const hauteur = canvas.height = Math.max(1, Math.round(hauteurPx * facteur));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, largeur, hauteur);
    ctx.drawImage(image, 0, 0, largeur, hauteur);
    const tableau = ctx.getImageData(0, 0, largeur, hauteur);
    const gris: number[] = [];
    for (let i = 0; i < tableau.data.length; i += 4) {
      const y = Math.round(0.2126 * tableau.data[i]! + 0.7152 * tableau.data[i + 1]! + 0.0722 * tableau.data[i + 2]!);
      gris.push(y);
      tableau.data[i] = tableau.data[i + 1] = tableau.data[i + 2] = y;
    }
    ctx.putImageData(tableau, 0, 0);
    return { fichier, largeur, hauteur, largeurPx, hauteurPx, gris, miniature: canvas.toDataURL("image/png"), canvas };
  } finally {
    image.close();
  }
}

export function RubriqueVariationLoi({ modele, ids, dans, contexteAvant, lecture, retour, appliquer, montrer, pointer }: {
  modele: Modele;
  ids: readonly string[];
  dans?: string | undefined;
  contexteAvant: string;
  lecture: boolean;
  retour: () => void;
  appliquer: (a: ApercuLoi) => boolean;
  montrer: (lignes: readonly (readonly Vec3[])[], points: readonly Vec3[], image?: ImageProjeteeLoi) => void;
  pointer: (cible: CiblePointageLoi | null) => void;
}) {
  const [genre, setGenre] = useState<Genre>("attracteurs");
  const [effet, setEffet] = useState<EffetLoi>("echelle");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [rayon, setRayon] = useState("");
  const [puissance, setPuissance] = useState("");
  const [courbe, setCourbe] = useState<"lineaire" | "puissance">("lineaire");
  const [formule, setFormule] = useState("");
  const [points, setPoints] = useState<readonly Vec3[]>([]);
  const [pointage, setPointage] = useState(false);
  const [image, setImage] = useState<ImageLue | null>(null);
  const [l, setL] = useState("");
  const [h, setH] = useState("");
  const [message, setMessage] = useState<"lecture" | "archive" | "perime" | "fait" | null>(null);
  const [charge, setCharge] = useState(false);
  const demandeImage = useRef(0);
  const idsCle = JSON.stringify(ids);
  const idsStables = useMemo(() => JSON.parse(idsCle) as string[], [idsCle]);
  const plan = useMemo(() => planLoiNative(modele, idsStables, dans), [modele, idsStables, dans]);
  const projection = useMemo(() => genre === "image" && plan && image && nombre(l) > 0 && nombre(h) > 0 ? projectionLoiImage(plan, { largeur: image.largeur, hauteur: image.hauteur, gris: image.gris }, [nombre(l), nombre(h)]) : null, [genre, plan, image, l, h]);
  const candidat = useMemo(() => {
    if (genre === "image") return projection ? proposerLoiNative(modele, idsStables, projection.source, effet, nombre(min), nombre(max), dans) : null;
    if (genre === "formule") return formule.trim() ? proposerLoiNative(modele, idsStables, { genre: "formule", formule }, effet, nombre(min), nombre(max), dans) : null;
    const point = points[0];
    return point ? proposerLoiNative(modele, idsStables, { genre: "attracteur", point, autres: points.slice(1), rayon: nombre(rayon), courbe, puissance: nombre(puissance) }, effet, nombre(min), nombre(max), dans) : null;
  }, [genre, effet, min, max, projection, formule, points, rayon, courbe, puissance, modele, idsStables, dans]);
  const courant = useRef(candidat);
  courant.current = candidat;
  const vivant = useRef(false);
  useEffect(() => {
    vivant.current = true;
    return () => { vivant.current = false; demandeImage.current++; };
  }, []);
  useEffect(() => {
    const lignes = candidat?.ok ? tracerApercuLoi(candidat.apres, candidat.selection, dans) : [];
    montrer(projection ? [...lignes, projection.contour] : lignes, genre === "attracteurs" ? points : [], projection && image ? { canvas: image.canvas, coins: projection.contour.slice(0, 4) } : undefined);
    return () => montrer([], []);
  }, [candidat, projection, points, genre, dans, montrer, image]);
  useEffect(() => {
    if (!pointage || !plan || genre !== "attracteurs") return;
    pointer({ plan, recevoir: (p) => { setPoints((a) => [...a, p]); setPointage(false); } });
    return () => pointer(null);
  }, [pointage, plan, genre, pointer]);
  const actualiser = (change: () => void) => { setMessage(null); change(); };
  const saisirImage = async (f: File) => {
    const n = ++demandeImage.current;
    setImage(null);
    setMessage(null);
    try {
      const lu = await lireImage(f);
      if (demandeImage.current === n) setImage(lu);
    } catch {
      if (demandeImage.current === n) setMessage("lecture");
    }
  };
  const confirmer = async () => {
    if (!candidat?.ok || candidat.apres === modele || charge || lecture) return;
    let apres = candidat.apres;
    // Suivi de #877 : l'original est rangé au compte pour toujours (/sandbox/fonds n'efface rien), donc on refuse un
    // aperçu déjà périmé AVANT l'envoi. Un changement de la Planche pendant l'envoi reste possible : l'original est
    // alors gardé sans loi, ce qui est accepté (il n'est rattaché à rien et ne change pas la Planche).
    if (courant.current !== candidat) { setMessage("perime"); return; }
    if (genre === "image" && image) {
      setCharge(true);
      try {
        const original = await archiverOriginalFond(image.fichier);
        apres = joindreImageVariation(apres, { ...original, largeurPx: image.largeurPx, hauteurPx: image.hauteurPx });
      } catch {
        if (vivant.current) setMessage("archive");
        return;
      } finally {
        if (vivant.current) setCharge(false);
      }
    }
    if (!vivant.current) return;
    if (courant.current !== candidat) { setMessage("perime"); return; }
    setMessage(appliquer({ avant: modele, apres, idsAvant: idsStables, selection: candidat.selection, contexteAvant }) ? "fait" : "perime");
  };
  const stopper = (e: { stopPropagation(): void }) => e.stopPropagation();
  const unite = effet === "echelle" ? t("planche.loi.facteur") : effet === "rotation" ? "°" : "m";
  const champ = (libelle: "min" | "max" | "rayon" | "puissance" | "largeur" | "hauteur", valeur: string, setter: (s: string) => void) => <label>
    {t(`planche.loi.${libelle}`)}{" "}<input data-varier-loi-champ={libelle} inputMode="decimal" maxLength={18} value={valeur} onKeyDown={stopper} onChange={(e) => actualiser(() => setter(e.currentTarget.value))} />
  </label>;
  return <div data-varier-loi>
    <fieldset disabled={lecture || charge}>
      <legend>{t("planche.varier.loi")}</legend>
      <label>{t("planche.loi.source")} <select data-varier-loi-source value={genre} onKeyDown={stopper} onChange={(e) => actualiser(() => { setPointage(false); setGenre(e.currentTarget.value as Genre); })}>
        {(["attracteurs", "formule", "image"] as const).map((x) => <option key={x} value={x}>{t(`planche.loi.${x}`)}</option>)}
      </select></label>
      <label>{t("planche.loi.effet")} <select data-varier-loi-effet value={effet} onKeyDown={stopper} onChange={(e) => actualiser(() => setEffet(e.currentTarget.value as EffetLoi))}>
        {(["echelle", "rotation", "dx", "dy", "dz", "pousser"] as const).map((x) => <option key={x} value={x}>{t(`planche.loi.${x}`)}</option>)}
      </select></label>
      {champ("min", min, setMin)} {champ("max", max, setMax)} <span>{unite}</span>
      {genre === "attracteurs" ? <>
        <button type="button" data-varier-loi-pointer disabled={!plan || points.length >= 32} onClick={() => setPointage(!pointage)}>{t(pointage ? "planche.loi.pointer.annuler" : "planche.loi.pointer")}</button>
        <ol>{points.map((p, i) => <li key={i}><span>{[p.x, p.y, p.z].map((x) => x.toLocaleString(NOMBRES, { maximumFractionDigits: 3 })).join(" / ")}</span>{" "}<button type="button" onClick={() => setPoints(points.filter((_, j) => j !== i))}>{t("planche.loi.retirer")}</button></li>)}</ol>
        {champ("rayon", rayon, setRayon)}
        <select aria-label={t("planche.loi.profil")} value={courbe} onKeyDown={stopper} onChange={(e) => setCourbe(e.currentTarget.value as typeof courbe)}>
          <option value="lineaire">{t("planche.loi.lineaire")}</option><option value="puissance">{t("planche.loi.puissance")}</option>
        </select>
        {courbe === "puissance" && champ("puissance", puissance, setPuissance)}
      </> : genre === "formule" ? <>
        <label>{t("planche.loi.formule")} <input data-varier-loi-formule value={formule} maxLength={256} onKeyDown={stopper} onChange={(e) => actualiser(() => setFormule(e.currentTarget.value))} /></label>
        <p>{t("planche.loi.formule.aide", { fonctions: FONCTIONS_DYNAMIQUES.join(", ") })}</p>
      </> : <>
        <label>{t("planche.loi.image.ouvrir")} <input type="file" data-varier-loi-image accept="image/png,image/jpeg" onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void saisirImage(f); }} /></label>
        {image && <img src={image.miniature} alt={image.fichier.name} style={{ maxWidth: 150, maxHeight: 105 }} />}
        {champ("largeur", l, setL)} {champ("hauteur", h, setH)} <span>m</span>
        <p>{t("planche.loi.image.aide")}</p>
      </>}
      {!plan && genre !== "formule" && <p role="alert">{t("planche.loi.err.plan")}</p>}
      {candidat && !candidat.ok && <p role="alert" data-varier-loi-refus>{t(`planche.loi.err.${candidat.raison}`)}{candidat.detail ? ` ${candidat.detail}` : ""}</p>}
      {candidat?.ok && <output data-varier-loi-apercu>{t("planche.loi.apercu", { n: String(candidat.valeurs.length) })}</output>}
      <button type="button" data-varier-loi-appliquer disabled={!candidat?.ok || candidat.apres === modele} onClick={() => void confirmer()}>{t("planche.loi.appliquer")}</button>
    </fieldset>
    {message && <p role={message === "fait" ? "status" : "alert"}>{t(`planche.loi.msg.${message}`)}</p>}
    <button type="button" onClick={retour}>{t("planche.varier.retour")}</button>
  </div>;
}
