/**
 * Graphe d'un schéma (F18) et, M1, son édition directe : relier en glissant d'une sortie à une entrée (souris), en deux
 * touchers (doigt), au clavier (Entrée, flèches, Échap) ; délier un lien choisi (Suppr ou Délier) ; Cadrer. La
 * disposition reste automatique : le fichier de schéma ne gagne aucune position (D-M1-1). M1-r1 : à la souris le trait
 * l'emporte sur le port, un refus arrête le lien, Défaire et Rétablir portent sur un port, les boutons rendent le focus
 * au graphe, et les noms saisis (identifiants) ne se traduisent jamais.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as EvPointeur } from "react";
import { SIGNATURES_SCHEMA, type NoeudSchema, type SchemaParametrique } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { cheminLienSchema, cibleGrapheSchema, geometrieGrapheSchema, LARGEUR_NOEUD_SCHEMA, type CibleGrapheSchema } from "./schema-parametrique-edition";
import { delierSchema, issueLienSchema, portsCompatiblesSchema, type MotifLienSchema } from "./schema-parametrique-liens";

const picto = (nom: string) => ({ source: "tabler", nom, teinte: "objets" }) as const;
export const PICTO_RELIER = picto("link");
export const PICTO_DELIER = picto("link-off");
export const PICTO_CADRER = picto("maximize");
export const PICTO_ANNULER_LIEN = picto("arrow-back-up");
export const PICTO_RETABLIR_LIEN = picto("arrow-forward");
const PICTO_ARRETER_LIEN = picto("x");
/** Zone de toucher d'un port ou d'un lien : 44 × 44 px autour du point dessiné, à l'écran. */
export const RAYON_TOUCHER_PX = 22;
/** À la souris, le pointeur est précis : 7 px autour du trait ou du port, à l'écran. */
export const RAYON_SOURIS_PX = 7;
/**
 * Touches qui ne quittent jamais le bloc d'édition du graphe : Suppr, Retour arrière et toute lettre sans modificateur ; Maj
 * aussi, sinon une majuscule gardée ici passerait pour « Maj frappée seule » et changerait le mode de l'outil.
 */
export const toucheRetenueSchema = (e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) =>
  e.key === "Delete" || e.key === "Backspace" || e.key === "Shift" || (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey);
/** Même règle à l'écran, sauf menu par familles ouvert (Ctrl+Maj+Espace) : ses lettres et ses chiffres doivent lui arriver. */
export const retientToucheSchema = (e: Parameters<typeof toucheRetenueSchema>[0] & { readonly target: EventTarget }) =>
  toucheRetenueSchema(e) && !(e.target as Node).ownerDocument?.querySelector("[data-planche-deux-temps]");

export function libelleNoeudSchema(n: NoeudSchema): string {
  if (n.type === "appel") return t(`planche.scripts.fonction.${n.fonction}`);
  return t(`planche.schemas.noeud.${n.type}`);
}
/** Libellé court d'un port d'entrée, dessiné dans le nœud. */
export function libellePortSchema(n: NoeudSchema, cle: string): string {
  const [champ, rang] = cle.split(".") as [string, string | undefined];
  if (champ === "apres") return t("planche.schemas.port.ordre");
  if (n.type === "appel") return SIGNATURES_SCHEMA[n.fonction].entrees[Number(rang)]?.id ?? cle;
  const axe = rang === undefined ? "" : ` ${["X", "Y", "Z"][Number(rang)]}`;
  if (champ === "xyz") return axe.trim();
  return t(`planche.schemas.port.${champ}` as CleMessage) + axe;
}
export const motifLienTexte = (m: MotifLienSchema) => t(`planche.schemas.lien.motif.${m}` as CleMessage);

export interface ProprietesGrapheSchema {
  readonly schema: SchemaParametrique;
  readonly actif: string | null;
  readonly erreur?: string | undefined;
  readonly onChoisir: (id: string) => void;
  /** Lecture seule : le graphe se consulte, rien ne se relie. */
  readonly lecture: boolean;
  /** Chaque lien posé ou retiré est un pas d'annulation du brouillon. */
  readonly onModifier?: (s: SchemaParametrique) => void;
  readonly onAnnuler?: () => void;
  readonly peutAnnuler?: boolean;
  readonly onRetablir?: () => void;
  readonly peutRetablir?: boolean;
  /** Téléphone : relier en deux touchers, aucune glisse. */
  readonly tactile?: boolean;
}
type PortVise = { readonly noeud: string; readonly cle: string };

export function SchemaGraphe(p: ProprietesGrapheSchema) {
  const g = useMemo(() => geometrieGrapheSchema(p.schema.noeuds), [p.schema.noeuds]);
  const svg = useRef<SVGSVGElement>(null);
  const cadreRef = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<string | null>(null);
  const [vise, setVise] = useState<PortVise | null>(null);
  const [glisse, setGlisse] = useState<{ x: number; y: number } | null>(null);
  const [lienChoisi, setLienChoisi] = useState<PortVise | null>(null);
  const [motif, setMotif] = useState<MotifLienSchema | null>(null);
  const [cadre, setCadre] = useState(false);
  const toucher = useRef<{ x: number; y: number; id: number } | null>(null);
  const doigts = useRef(new Map<number, { x: number; y: number }>());
  const editable = !p.lecture && !!p.onModifier;
  const compatibles = useMemo(() => (source ? portsCompatiblesSchema(p.schema, source) : []), [source, p.schema]);
  const estCompatible = (noeud: string, cle: string) => compatibles.some((c) => c.noeud === noeud && c.cle === cle);
  const table = useMemo(() => new Map(p.schema.noeuds.map((n) => [n.id, n])), [p.schema.noeuds]);
  // Un lien choisi qui n'existe plus (annulé, délié par la fiche) n'est plus choisi.
  useEffect(() => {
    if (lienChoisi && !g.liens.some((l) => l.cible === lienChoisi.noeud && l.cle === lienChoisi.cle)) setLienChoisi(null);
    if (source && !table.has(source)) setSource(null);
  }, [g, lienChoisi, source, table]);

  const arreter = () => {
    setSource(null);
    setVise(null);
    setGlisse(null);
  };
  const commencer = (id: string) => {
    if (!editable) return;
    setSource(id);
    setMotif(null);
    setLienChoisi(null);
    setVise(null);
  };
  const relier = (cible: PortVise) => {
    if (!source || !p.onModifier) return;
    // Relié ou refusé, le lien s'arrête ; un refus garde son motif à l'écran (M1-r1, P2).
    const r = issueLienSchema(p.schema, cible.noeud, cible.cle, source);
    if (r.schema) p.onModifier(r.schema);
    setMotif(r.motif);
    arreter();
  };
  const delier = (l: PortVise | null = lienChoisi) => {
    if (!l || !editable) return;
    p.onModifier!(delierSchema(p.schema, l.noeud, l.cle));
    setLienChoisi(null);
    setMotif(null);
  };

  /** Point du graphe sous le pointeur, et rayon écran (22 px au doigt, 7 px à la souris) ramené à l'échelle du dessin. */
  const lire = (e: { clientX: number; clientY: number }, souris = false) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { pt: { x: q.x, y: q.y }, rayon: (souris ? RAYON_SOURIS_PX : RAYON_TOUCHER_PX) / (m.a || 1) };
  };
  const viser = (e: { clientX: number; clientY: number; pointerType?: string }): CibleGrapheSchema | null => {
    const souris = e.pointerType !== "touch" && e.pointerType !== "pen" && !p.tactile;
    const l = lire(e, souris);
    return l ? cibleGrapheSchema(g, l.pt, l.rayon, souris ? "souris" : "doigt", !!source) : null;
  };
  /** Après un bouton de la barre, le clavier revient au graphe (Suppr ou une lettre n'atteignent plus la Planche). */
  const rendreFocus = () => cadreRef.current?.focus({ preventScroll: true });
  /** Un geste qui ne relie pas : choisir un nœud, un lien, ou arrêter le lien en cours. */
  const toucherSimple = (c: CibleGrapheSchema | null) => {
    if (c?.genre === "sortie") return source === c.id ? arreter() : commencer(c.id);
    if (c?.genre === "entree" && source) return relier({ noeud: c.noeud, cle: c.cle });
    if (source) return arreter();
    if (c?.genre === "lien") {
      setLienChoisi({ noeud: c.cible, cle: c.cle });
      setMotif(null);
      return;
    }
    if (c?.genre === "entree") {
      // Toucher un port relié choisit son lien ; un port vide choisit son nœud.
      const relie = g.liens.find((l) => l.cible === c.noeud && l.cle === c.cle);
      if (relie) setLienChoisi({ noeud: c.noeud, cle: c.cle });
      else p.onChoisir(c.noeud);
      return;
    }
    setLienChoisi(null);
    if (c?.genre === "noeud") p.onChoisir(c.id);
  };

  const bas = (e: EvPointeur<SVGSVGElement>) => {
    // Le clavier (Suppr, Échap, Ctrl+Z) suit le graphe touché, même hors d'un nœud.
    if (!(e.target as Element).closest?.("[tabindex='0']")) cadreRef.current?.focus({ preventScroll: true });
    if (e.pointerType === "touch" || p.tactile) {
      doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      toucher.current = doigts.current.size === 1 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
      return;
    }
    if (e.button !== 0) return;
    const c = viser(e);
    if (c?.genre === "sortie" && editable) {
      // Souris : presser sur une sortie commence un lien, qui suit le pointeur jusqu'au relâcher.
      e.currentTarget.setPointerCapture?.(e.pointerId);
      commencer(c.id);
      setGlisse(lire(e)?.pt ?? null);
      e.preventDefault();
      return;
    }
    toucherSimple(c);
  };
  const bouge = (e: EvPointeur<SVGSVGElement>) => {
    const d = doigts.current.get(e.pointerId);
    if (d) {
      // Deux doigts déplacent le graphe dans son cadre ; un doigt laisse défiler la page.
      if (doigts.current.size === 2 && cadreRef.current) {
        cadreRef.current.scrollLeft -= (e.clientX - d.x) / 2;
        cadreRef.current.scrollTop -= (e.clientY - d.y) / 2;
      }
      doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    if (glisse) {
      const l = lire(e);
      if (l) setGlisse(l.pt);
    }
  };
  const haut = (e: EvPointeur<SVGSVGElement>) => {
    if (doigts.current.has(e.pointerId)) {
      doigts.current.delete(e.pointerId);
      const t0 = toucher.current;
      toucher.current = null;
      if (t0 && t0.id === e.pointerId && Math.hypot(e.clientX - t0.x, e.clientY - t0.y) < 10) toucherSimple(viser(e));
      return;
    }
    if (!glisse) return;
    const c = viser(e);
    setGlisse(null);
    // Relâcher sur une entrée relie (ou dit pourquoi non) ; relâcher dans le vide annule.
    if (c?.genre === "entree") relier({ noeud: c.noeud, cle: c.cle });
    else if (!(c?.genre === "sortie" && c.id === source)) arreter();
  };
  const perdu = (e: EvPointeur<SVGSVGElement>) => {
    doigts.current.delete(e.pointerId);
    toucher.current = null;
    if (glisse) arreter();
  };

  // Clavier : Tab parcourt les nœuds puis les ports du nœud actif ; Entrée sur une sortie commence un lien, les flèches
  // parcourent les entrées compatibles, Entrée relie, Échap annule ; Suppr délie (D-M1-3) ; Ctrl+Z annule un lien.
  const clavier = (e: KeyboardEvent<HTMLDivElement>) => {
    const cible = e.target as Element;
    if (cible.closest("input,select,textarea")) return;
    // Dans le graphe, Suppr, Ctrl+Z et les autres touches restent au brouillon du schéma, jamais à la Planche (Tab parcourt).
    // Dans tout le bloc (barre comprise), Suppr et les lettres ne vont jamais à la Planche (M1-r1, P1-4).
    if ((cible.closest("[data-planche-schema-graphe]") && e.key !== "Tab") || retientToucheSchema(e)) e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey;
    const touche = e.key.toLowerCase();
    if (mod && !e.shiftKey && touche === "z" && p.onAnnuler && p.peutAnnuler) {
      e.preventDefault();
      e.stopPropagation();
      p.onAnnuler();
      return;
    }
    if (mod && ((e.shiftKey && touche === "z") || (!e.shiftKey && touche === "y")) && p.onRetablir && p.peutRetablir) {
      e.preventDefault();
      e.stopPropagation();
      p.onRetablir();
      return;
    }
    if (e.key === "Escape" && (source || lienChoisi)) {
      e.preventDefault();
      arreter();
      setLienChoisi(null);
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && editable) {
      const port = cible.getAttribute("data-planche-schema-entree");
      const l = lienChoisi ?? (port ? { noeud: port.split(":")[0]!, cle: port.split(":")[1]! } : null);
      if (l && g.liens.some((x) => x.cible === l.noeud && x.cle === l.cle)) {
        e.preventDefault();
        delier(l);
      }
      return;
    }
    if (source && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      if (!compatibles.length) return;
      const i = vise ? compatibles.findIndex((c) => c.noeud === vise.noeud && c.cle === vise.cle) : -1;
      const pas = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
      setVise(compatibles[(i + pas + compatibles.length) % compatibles.length]!);
      return;
    }
    if (e.key !== "Enter" && e.key !== " ") return;
    const sortie = cible.getAttribute("data-planche-schema-sortie");
    const noeud = cible.getAttribute("data-planche-schema-noeud");
    if (source && vise) {
      e.preventDefault();
      relier(vise);
    } else if (sortie && editable) {
      e.preventDefault();
      if (source === sortie) arreter();
      else {
        commencer(sortie);
        const premiers = portsCompatiblesSchema(p.schema, sortie);
        setVise(premiers[0] ?? null);
      }
    } else if (noeud) {
      e.preventDefault();
      p.onChoisir(noeud);
    }
  };

  const depart = source ? g.sorties.find((s) => s.id === source) : undefined;
  const actif = p.actif ? g.places.find((x) => x.n.id === p.actif) : undefined;
  const choisi = lienChoisi ? g.liens.find((l) => l.cible === lienChoisi.noeud && l.cle === lienChoisi.cle) : undefined;
  const libelleLien = (l: { source: string; cible: string; cle: string }) => {
    const n = table.get(l.cible);
    return t("planche.schemas.lien", { source: l.source, cible: l.cible, port: n ? libellePortSchema(n, l.cle) : l.cle });
  };
  return (
    <div className="planche-schema-edition" onKeyDown={clavier}>
      <div ref={cadreRef} tabIndex={-1} className="planche-schema-graphe" translate="no" data-planche-schema-graphe data-cadre={cadre} data-lien-en-cours={source ?? undefined}>
        <svg
          ref={svg}
          role="group"
          aria-label={t("planche.schemas.graphe")}
          width={cadre ? "100%" : g.largeur}
          height={cadre ? undefined : g.hauteur}
          viewBox={`0 0 ${g.largeur} ${g.hauteur}`}
          onPointerDown={bas}
          onPointerMove={bouge}
          onPointerUp={haut}
          onPointerCancel={perdu}
        >
          {g.liens.map((l) => {
            const estChoisi = lienChoisi?.noeud === l.cible && lienChoisi.cle === l.cle;
            return (
              <path key={`${l.cible}:${l.cle}`} className="planche-schema-lien" d={cheminLienSchema(l)} data-planche-schema-lien={`${l.cible}:${l.cle}`} data-planche-schema-lien-source={l.source} data-choisi={estChoisi || undefined}>
                <title>{libelleLien(l)}</title>
              </path>
            );
          })}
          {depart && glisse && <path className="planche-schema-lien-provisoire" d={cheminLienSchema({ sx: depart.x, sy: depart.y, ex: glisse.x, ey: glisse.y })} data-planche-schema-lien-provisoire />}
          {g.places.map(({ n, x, y, h }) => (
            <g
              key={n.id}
              transform={`translate(${x},${y})`}
              className="planche-schema-noeud"
              data-actif={n.id === p.actif}
              data-erreur={n.id === p.erreur}
              data-planche-schema-noeud={n.id}
              tabIndex={0}
              role="button"
              aria-label={`${n.id} : ${libelleNoeudSchema(n)}`}
            >
              <title>{libelleNoeudSchema(n)}</title>
              <rect width={LARGEUR_NOEUD_SCHEMA} height={h} rx="5" />
              <text x="8" y="16">{n.type === "appel" ? n.fonction : libelleNoeudSchema(n)}</text>
              <text x="8" y="33" className="planche-schema-id">{n.id.slice(0, 18)}</text>
            </g>
          ))}
          {g.entrees.map((e) => {
            const n = table.get(e.noeud)!;
            const allume = !!source && estCompatible(e.noeud, e.cle);
            const estVise = vise?.noeud === e.noeud && vise.cle === e.cle;
            const nomPort = libellePortSchema(n, e.cle);
            const focal = editable && p.actif === e.noeud;
            return (
              <g
                key={`${e.noeud}:${e.cle}`}
                className="planche-schema-port"
                transform={`translate(${e.x},${e.y})`}
                data-planche-schema-entree={`${e.noeud}:${e.cle}`}
                data-relie={!!table.get(e.valeur) || undefined}
                data-compatible={source ? allume : undefined}
                data-vise={estVise || undefined}
                tabIndex={focal ? 0 : undefined}
                role={focal ? "button" : undefined}
                aria-label={focal ? `${e.noeud} · ${nomPort} : ${e.valeur || t("planche.schemas.aucun")}` : undefined}
              >
                <title>{`${nomPort} : ${e.valeur || t("planche.schemas.aucun")}`}</title>
                <circle r={allume || estVise ? 5 : 3.5} />
                <text x="8" y="3.5" className="planche-schema-port-nom">{nomPort.slice(0, 18)}</text>
              </g>
            );
          })}
          {g.sorties.map((s) => {
            const focal = editable && p.actif === s.id;
            return (
              <g
                key={s.id}
                className="planche-schema-port planche-schema-sortie"
                transform={`translate(${s.x},${s.y})`}
                data-planche-schema-sortie={s.id}
                data-source={source === s.id || undefined}
                tabIndex={focal ? 0 : undefined}
                role={focal ? "button" : undefined}
                aria-label={focal ? t("planche.schemas.sortie", { id: s.id }) : undefined}
              >
                <circle r={source === s.id ? 5.5 : 4} />
              </g>
            );
          })}
          {actif && <rect className="planche-schema-actif-cadre" x={actif.x - 3} y={actif.y - 3} width={LARGEUR_NOEUD_SCHEMA + 6} height={actif.h + 6} rx="7" />}
        </svg>
      </div>
      {editable && (
        <>
          {p.tactile && !source && <p className="inspecteur-aide" data-planche-schema-aide-toucher>{t("planche.schemas.aide-toucher")}</p>}
          {source && (
            <div className="planche-schema-lien-en-cours" role="status" data-planche-schema-lien-en-cours={source}>
              <span translate="no">{t("planche.schemas.lien-en-cours", { id: source, n: String(compatibles.length) })}</span>
              <button type="button" onClick={() => { arreter(); rendreFocus(); }} data-planche-schema-lien-arreter>
                <Pictogramme picto={PICTO_ARRETER_LIEN} /> {t("planche.schemas.lien-arreter")}
              </button>
            </div>
          )}
          {motif && <p role="alert" data-planche-schema-motif-lien={motif}>{motifLienTexte(motif)}</p>}
          {lienChoisi && choisi && <p className="inspecteur-aide" translate="no" data-planche-schema-lien-choisi={`${lienChoisi.noeud}:${lienChoisi.cle}`}>{libelleLien(choisi)}</p>}
        </>
      )}
      <div className="planche-debit-barre planche-schema-graphe-barre">
        {editable && (
          <>
            <button type="button" disabled={!p.actif || !!source} title={t("planche.schemas.relier.aide")} onClick={() => { if (p.actif) commencer(p.actif); rendreFocus(); }} data-planche-schema-relier>
              <Pictogramme picto={PICTO_RELIER} /> {t("planche.schemas.relier")}
            </button>
            <button type="button" disabled={!lienChoisi} title={t("planche.schemas.delier.aide")} onClick={() => { delier(); rendreFocus(); }} data-planche-schema-delier>
              <Pictogramme picto={PICTO_DELIER} /> {t("planche.schemas.delier")}
            </button>
            <button type="button" disabled={!p.peutAnnuler} title={t("planche.schemas.annuler-lien.aide")} onClick={() => { p.onAnnuler?.(); rendreFocus(); }} data-planche-schema-annuler-lien>
              <Pictogramme picto={PICTO_ANNULER_LIEN} /> {t("planche.schemas.annuler-lien")}
            </button>
            <button type="button" disabled={!p.peutRetablir} title={t("planche.schemas.retablir-lien.aide")} onClick={() => { p.onRetablir?.(); rendreFocus(); }} data-planche-schema-retablir-lien>
              <Pictogramme picto={PICTO_RETABLIR_LIEN} /> {t("planche.schemas.retablir-lien")}
            </button>
          </>
        )}
        <button type="button" aria-pressed={cadre} title={t("planche.schemas.cadrer.aide")} onClick={() => { setCadre((c) => !c); rendreFocus(); }} data-planche-schema-cadrer>
          <Pictogramme picto={PICTO_CADRER} /> {t("planche.schemas.cadrer")}
        </button>
      </div>
    </div>
  );
}
