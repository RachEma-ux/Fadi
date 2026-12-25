/**
 * E44 (STU-156) · Un schéma par famille d'analyse, dessiné pour Fadi. Il explique la question posée ; il ne montre ni un
 * site, ni une mesure : aucun chiffre, aucune échelle, aucun texte dans le dessin. Les images de la maquette d'origine ne
 * sont pas reprises, leurs droits de réemploi n'étant pas établis.
 */
import type { ReactNode } from "react";

const BATI = "#c8c0b4", OMBRE = "#a39c90", OMBRE_FORTE = "#7d776d", VERT = "#a1b59a", EAU = "#8fc0c9", ACCENT = "#d9822b", TRAIT = "#8b9691", FOND = "#1d2321", SOL = "#2b3330", CLAIR = "#e9ebe6";

type P2 = readonly [number, number];
const pts = (l: readonly P2[]) => l.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const Forme = ({ p, c, trait, opacity }: { p: readonly P2[]; c: string; trait?: string; opacity?: number }) =>
  <polygon points={pts(p)} fill={c} stroke={trait ?? "none"} strokeLinejoin="round" opacity={opacity} />;
const Ligne = ({ d, c = TRAIT, l = 2, t }: { d: string; c?: string; l?: number; t?: string }) =>
  <path d={d} fill="none" stroke={c} strokeWidth={l} strokeDasharray={t} strokeLinecap="round" strokeLinejoin="round" />;
const Arbre = ({ x, y, r = 11 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill={VERT} stroke="#7f967a" />;
const Fleche = ({ x1, y1, x2, y2, c = ACCENT }: { x1: number; y1: number; x2: number; y2: number; c?: string }) => {
  const a = Math.atan2(y2 - y1, x2 - x1), q = (s: number): P2 => [x2 - 12 * Math.cos(a + s), y2 - 12 * Math.sin(a + s)];
  return <><Ligne d={`M${x1} ${y1}L${x2} ${y2}`} c={c} l={3} /><Ligne d={`M${pts([q(0.5)])}L${x2} ${y2}L${pts([q(-0.5)])}`} c={c} l={3} /></>;
};

/** Volume en axonométrie, posé en (x, y) sur un sol centré en (cx, cy) ; `fil` : arêtes seules, volume non connu. */
const iso = (cx: number, cy: number) => (x: number, y: number, z = 0): P2 => [cx + (x - y) * 0.866, cy + (x + y) * 0.5 - z];
function Volume({ q, x, y, l, p, h, fil, }: { q: ReturnType<typeof iso>; x: number; y: number; l: number; p: number; h: number; fil?: boolean }) {
  const toit = [q(x, y, h), q(x + l, y, h), q(x + l, y + p, h), q(x, y + p, h)];
  const gauche = [q(x, y + p, h), q(x + l, y + p, h), q(x + l, y + p), q(x, y + p)];
  const droite = [q(x + l, y, h), q(x + l, y + p, h), q(x + l, y + p), q(x + l, y)];
  if (fil) return <g fill="none" stroke={ACCENT} strokeWidth={2} strokeDasharray="6 5">{[toit, gauche, droite].map((f, i) => <polygon key={i} points={pts(f)} />)}</g>;
  return <g stroke={FOND} strokeWidth={1}><Forme p={toit} c={BATI} /><Forme p={gauche} c={OMBRE} /><Forme p={droite} c={OMBRE_FORTE} /></g>;
}
const Sol = ({ q, l, p, c = SOL }: { q: ReturnType<typeof iso>; l: number; p: number; c?: string }) => <Forme p={[q(0, 0), q(l, 0), q(l, p), q(0, p)]} c={c} trait={TRAIT} />;

/** Enveloppe convexe : l'ombre d'un volume droit réunit sa base et sa base décalée. */
function enveloppe(p: readonly P2[]): P2[] {
  const t = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), virage = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const cote = (l: P2[]) => l.reduce<P2[]>((h, x) => { while (h.length > 1 && virage(h[h.length - 2]!, h[h.length - 1]!, x) <= 0) h.pop(); h.push(x); return h; }, []).slice(0, -1);
  return [...cote(t), ...cote([...t].reverse())];
}

const COURBES = ["M60 150C150 60 300 70 380 40S560 60 600 30", "M60 185C160 95 300 110 390 80S560 95 600 70", "M60 215C170 135 310 150 400 120S560 130 600 110"];

const dessins: readonly (() => ReactNode)[] = [
  // 01 Sources et qualité : plusieurs références, une seule complète, réunies dans l'étude.
  () => <>
    {[0, 1, 2].map((i) => <g key={i} transform={`translate(70 ${48 + i * 94})`}>
      <rect width="190" height="76" rx="6" fill={SOL} stroke={TRAIT} />
      <rect x="14" y="14" width="48" height="48" rx="3" fill={[VERT, EAU, BATI][i]} />
      <Ligne d="M78 24H166M78 40H150" /><Ligne d="M78 56H128" t={i === 2 ? "4 6" : undefined} />
      <circle cx="190" cy="38" r="13" fill={FOND} stroke={i === 2 ? TRAIT : ACCENT} strokeWidth="2" strokeDasharray={i === 2 ? "4 4" : undefined} />
      {i !== 2 && <Ligne d="M184 38L189 43L197 33" c={ACCENT} l={3} />}
      <Ligne d={`M206 38C270 38 260 ${132 - i * 94} 330 ${132 - i * 94}`} c={i === 2 ? TRAIT : ACCENT} t={i === 2 ? "5 6" : undefined} />
    </g>)}
    <path d="M405 90H520L560 130V280H405Z" fill={CLAIR} /><path d="M520 90V130H560Z" fill="#b9c0bb" />
    <Ligne d="M428 150H536M428 174H536M428 198H500" c="#5d6964" /><rect x="428" y="218" width="50" height="40" fill={VERT} /><rect x="486" y="218" width="50" height="40" fill={EAU} />
  </>,
  // 02 Parcelles et repères : contexte, zone d'étude, parcelle, points de contrôle.
  () => <>
    <Ligne d="M90 60L520 40L570 300L130 325Z" t="4 7" /><Forme p={[[180, 95], [470, 80], [505, 265], [205, 285]]} c={SOL} trait={EAU} />
    <Forme p={[[270, 135], [405, 125], [425, 225], [340, 240], [285, 230]]} c="#5a4229" trait={ACCENT} />
    {([[270, 135], [405, 125], [425, 225], [285, 230]] as P2[]).map(([x, y]) => <g key={x + y}><circle cx={x} cy={y} r="8" fill={FOND} stroke={CLAIR} strokeWidth="2" /><Ligne d={`M${x - 13} ${y}H${x + 13}M${x} ${y - 13}V${y + 13}`} c={CLAIR} l={1.5} /></g>)}
    <Fleche x1={70} y1={310} x2={70} y2={215} c={CLAIR} /><Fleche x1={70} y1={310} x2={165} y2={310} c={CLAIR} />
  </>,
  // 03 Terrain et coupes : courbes de niveau, trait de coupe, profil.
  () => <>
    {COURBES.map((d, i) => <Ligne key={i} d={d} c={VERT} l={i === 1 ? 3 : 1.5} />)}
    <Ligne d="M200 40L420 205" c={ACCENT} l={3} t="10 6" /><circle cx="200" cy="40" r="6" fill={ACCENT} /><circle cx="420" cy="205" r="6" fill={ACCENT} />
    <path d="M90 325V262C170 232 230 236 300 262S450 300 550 288V325Z" fill="#4a5549" stroke={VERT} strokeWidth="3" />
    <Ligne d="M200 212V322M420 212V322" c={ACCENT} t="3 6" l={1.5} />
  </>,
  // 04 Morphologie bâtie : hauteurs connues en volumes, hauteur inconnue à plat.
  () => { const q = iso(320, 95); return <><Sol q={q} l={270} p={210} />
    <Volume q={q} x={20} y={20} l={60} p={60} h={70} /><Volume q={q} x={110} y={20} l={50} p={60} h={30} /><Volume q={q} x={190} y={20} l={60} p={70} h={50} />
    <Volume q={q} x={20} y={115} l={70} p={70} h={24} /><Forme p={[q(120, 120), q(175, 120), q(175, 185), q(120, 185)]} c="none" trait={ACCENT} /><Volume q={q} x={200} y={125} l={50} p={60} h={38} /></>; },
  // 05 Usages et paysage : occupations, arbres, eau, rue.
  () => <>
    <rect x="70" y="45" width="500" height="270" fill={SOL} /><rect x="70" y="45" width="190" height="120" fill="#6f7f69" /><rect x="380" y="195" width="190" height="120" fill="#8a7a5c" />
    <path d="M70 250C160 215 210 290 300 262S360 315 360 315H70Z" fill={EAU} /><Ligne d="M320 45V315M70 180H570" c="#4a5450" l={16} />
    {([[100, 75], [135, 105], [170, 70], [205, 120], [232, 80], [120, 140]] as P2[]).map(([x, y]) => <Arbre key={x} x={x} y={y} />)}
    {([[355, 65], [420, 65], [485, 65], [355, 115], [450, 115], [405, 215], [470, 215], [440, 262]] as P2[]).map(([x, y]) => <rect key={x + y} x={x} y={y} width="46" height="34" fill={BATI} />)}
  </>,
  // 06 Ratios spatiaux : ce qui est compté, rapporté à un périmètre.
  () => <>
    <rect x="60" y="70" width="270" height="220" fill={SOL} stroke={EAU} strokeWidth="3" />
    <rect x="85" y="95" width="80" height="60" fill={ACCENT} /><path d="M195 95H305V150H250V185H195Z" fill={ACCENT} /><rect x="85" y="195" width="70" height="70" fill={ACCENT} /><rect x="215" y="215" width="90" height="50" fill={ACCENT} />
    <Fleche x1={352} y1={180} x2={405} y2={180} c={TRAIT} />
    <rect x="440" y="84" width="46" height="34" fill={ACCENT} /><rect x="494" y="84" width="46" height="34" fill={ACCENT} /><rect x="440" y="126" width="46" height="24" fill={ACCENT} /><rect x="494" y="126" width="46" height="24" fill={ACCENT} />
    <Ligne d="M425 180H555" c={CLAIR} l={4} /><rect x="440" y="206" width="100" height="82" fill={SOL} stroke={EAU} strokeWidth="3" />
  </>,
  // 07 Mobilité et accès : ce que le réseau atteint, et non un cercle.
  () => <>
    <circle cx="300" cy="185" r="135" fill="none" stroke={TRAIT} strokeDasharray="4 8" />
    <Ligne d="M60 90H580M60 185H580M60 285H580M130 40V325M215 40V325M300 40V325M400 40V325M500 40V325" c="#4a5450" l={7} />
    <Ligne d="M300 185H400V90M400 185H500V130M300 185V285H215M300 185H130V235M300 185V60M215 185V90H165M300 285H360" c={ACCENT} l={6} />
    <path d="M60 235C200 215 230 250 330 232S480 250 580 225" fill="none" stroke={EAU} strokeWidth="14" /><Ligne d="M300 222V246M130 218V250" c={ACCENT} l={6} />
    <circle cx="300" cy="185" r="13" fill={CLAIR} stroke={ACCENT} strokeWidth="5" />
  </>,
  // 08 Équipements et services : trajets depuis l'entrée ; un service sans date reste en tirets.
  () => <>
    <Ligne d="M320 185H190V90M320 185H470V95M320 185V290H180" c={ACCENT} l={4} /><Ligne d="M320 185H470V280" t="6 7" l={3} />
    {([[190, 90, true], [470, 95, true], [180, 290, true], [470, 280, false]] as [number, number, boolean][]).map(([x, y, su], i) => <g key={i} transform={`translate(${x} ${y})`}>
      <circle r="32" fill={SOL} stroke={su ? ACCENT : TRAIT} strokeWidth="3" strokeDasharray={su ? undefined : "5 6"} />
      {i === 0 && <Ligne d="M-14 -9C-7 -13 -3 -11 0 -8C3 -11 7 -13 14 -9V10C7 7 3 8 0 11C-3 8 -7 7 -14 10ZM0 -8V11" c={CLAIR} />}
      {i === 1 && <Ligne d="M0 -13V13M-13 0H13" c={CLAIR} l={6} />}
      {i === 2 && <Ligne d="M-13 -5H13L10 13H-10ZM-6 -5C-6 -15 6 -15 6 -5" c={CLAIR} />}
      {i === 3 && <Ligne d="M-11 -12H11V8H-11ZM-11 -2H11M-7 8V13M7 8V13" c={TRAIT} />}
    </g>)}
    <rect x="298" y="163" width="44" height="44" fill={BATI} /><circle cx="320" cy="207" r="7" fill={ACCENT} />
  </>,
  // 09 Trajectoires solaires : trois courses du soleil au-dessus du site.
  () => <>
    <ellipse cx="320" cy="265" rx="235" ry="62" fill={SOL} stroke={TRAIT} strokeWidth="2" /><Ligne d="M320 203V327M85 265H555" t="3 7" />
    <Ligne d="M112 243C170 -40 470 -40 528 243" c={ACCENT} l={4} /><Ligne d="M86 268C160 75 480 75 554 268" c={ACCENT} t="8 7" /><Ligne d="M130 300C200 170 440 170 510 300" c={ACCENT} t="3 7" />
    <circle cx="428" cy="66" r="17" fill="#f1b04c" /><Ligne d="M416 80L336 228" c="#f1b04c" t="4 6" />
    {(() => { const q = iso(320, 243); return <Volume q={q} x={-22} y={-22} l={44} p={44} h={34} />; })()}
  </>,
  // 10 Ombres et exposition : trois ombres d'un même volume au fil du jour.
  () => { const q = iso(320, 110); const ombre = (dx: number, dy: number): P2[] => enveloppe([[90, 90], [160, 90], [160, 160], [90, 160]].flatMap(([x, y]) => [q(x!, y!), q(x! + dx, y! + dy)]));
    return <><Sol q={q} l={240} p={240} c="#3a443f" />{([[-85, 40], [15, 65], [75, 5]] as P2[]).map(([dx, dy]) => <Forme key={dx} p={[...ombre(dx, dy)]} c="#0d1110" opacity={0.38} />)}
      <Volume q={q} x={90} y={90} l={70} p={70} h={95} /><Ligne d="M150 90C230 10 420 10 500 90" c={ACCENT} t="6 7" />{([[165, 76], [325, 30], [487, 77]] as P2[]).map(([x, y]) => <circle key={x} cx={x} cy={y} r="13" fill="#f1b04c" />)}</>; },
  // 11 Champs environnementaux : un écoulement contourne un bâtiment.
  () => <>
    {[70, 105, 140].map((y, i) => <Ligne key={y} d={`M55 ${y}H185C250 ${y} 255 ${y - 30 + i * 4} 330 ${y - 32 + i * 4}S430 ${y} 585 ${y}`} c={EAU} l={4 - i * 0.6} />)}
    {[290, 255, 220].map((y, i) => <Ligne key={y} d={`M55 ${y}H185C250 ${y} 255 ${y + 30 - i * 4} 330 ${y + 32 - i * 4}S430 ${y} 585 ${y}`} c={EAU} l={4 - i * 0.6} />)}
    <Ligne d="M55 180H225" c={EAU} l={2} /><Ligne d="M430 180C450 160 480 165 475 185S440 200 445 178M500 190C515 175 540 180 535 195" c={EAU} t="5 5" /><rect x="265" y="138" width="130" height="84" fill={BATI} />
    {[70, 290].map((y) => <Ligne key={y} d={`M572 ${y - 8}L586 ${y}L572 ${y + 8}`} c={EAU} l={3} />)}
  </>,
  // 12 Eau et risques : coupe de vallée, eau connue, limite non documentée en tirets.
  () => <>
    <path d="M50 120C130 125 165 215 235 252H375C440 235 480 150 590 135V325H50Z" fill="#4a5549" stroke={VERT} strokeWidth="3" />
    <path d="M202 232C212 242 222 248 235 252H375C392 248 404 240 414 232Z" fill={EAU} /><Ligne d="M163 190H452" c={ACCENT} t="9 7" l={3} />
    <Fleche x1={308} y1={226} x2={308} y2={197} /><rect x="92" y="78" width="46" height="46" fill={BATI} /><Forme p={[[86, 80], [115, 55], [144, 80]]} c={BATI} /><rect x="500" y="106" width="52" height="46" fill={BATI} />
    {([[60, 105], [478, 164], [572, 122]] as P2[]).map(([x, y]) => <Arbre key={x} x={x} y={y} r={12} />)}
  </>,
  // 13 Règles et contraintes : reculs au sol et enveloppe conditionnelle.
  () => { const q = iso(320, 105); return <><Sol q={q} l={230} p={230} c="#5a4229" /><Forme p={[q(35, 35), q(195, 35), q(195, 195), q(35, 195)]} c={SOL} trait={EAU} />
    <Volume q={q} x={65} y={65} l={95} p={100} h={48} /><Volume q={q} x={35} y={35} l={160} p={160} h={88} fil />
    <Fleche {...(() => { const [a, b] = [q(230, 115), q(197, 115)]; return { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }; })()} c={CLAIR} /><Fleche {...(() => { const [a, b] = [q(115, 230), q(115, 197)]; return { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }; })()} c={CLAIR} /></>; },
  // 14 Implantation et Harmonie : le bâtiment répond au soleil, au vent, à l'accès et à la vue.
  () => <>
    <Forme p={[[165, 80], [480, 65], [500, 290], [185, 300]]} c={SOL} trait={TRAIT} /><g transform="rotate(-14 330 185)"><path d="M255 140H400V185H320V235H255Z" fill={BATI} /></g>
    <circle cx="540" cy="290" r="20" fill="#f1b04c" /><Fleche x1={515} y1={273} x2={425} y2={222} c="#f1b04c" /><Fleche x1={80} y1={95} x2={235} y2={135} c={EAU} /><Fleche x1={80} y1={122} x2={225} y2={160} c={EAU} />
    <Fleche x1={300} y1={335} x2={300} y2={252} c={CLAIR} /><Fleche x1={400} y1={130} x2={540} y2={70} c={VERT} />{([[445, 105], [470, 140], [205, 265], [225, 235]] as P2[]).map(([x, y]) => <Arbre key={x} x={x} y={y} />)}
  </>,
  // 15 Scénarios et comparaison : trois variantes sur la même parcelle, même vue.
  () => <>{([[[20, 20, 60, 60, 78]], [[12, 40, 80, 22, 62]], [[12, 12, 34, 76, 34], [58, 12, 30, 34, 64]]] as [number, number, number, number, number][][]).map((v, i) => { const q = iso(120 + i * 200, 145);
    return <g key={i}><Sol q={q} l={100} p={100} />{v.map(([x, y, l, p, h]) => <Volume key={x} q={q} x={x} y={y} l={l} p={p} h={h} />)}<circle cx={120 + i * 200} cy={290} r="11" fill="none" stroke={ACCENT} strokeWidth="3" />{[...Array(i + 1)].map((_, k) => <circle key={k} cx={120 + i * 200 + (k - i / 2) * 7} cy={290} r="2.5" fill={ACCENT} />)}</g>; })}</>,
  // 16 Synthèse et rapport : vues et preuves réunies dans un dossier transmis.
  () => <>
    {[0, 1, 2].map((i) => <g key={i}><rect x="60" y={50 + i * 92} width="112" height="72" fill={SOL} stroke={TRAIT} /><Ligne d={`M180 ${86 + i * 92}C225 ${86 + i * 92} 215 ${140 + i * 36} 258 ${140 + i * 36}`} c={ACCENT} /></g>)}
    <Ligne d="M74 104C98 74 126 110 158 72" c={VERT} l={3} /><rect x="86" y="160" width="24" height="36" fill={BATI} /><rect x="116" y="172" width="32" height="24" fill={BATI} /><circle cx="116" cy="270" r="22" fill="none" stroke="#f1b04c" strokeWidth="4" />
    <path d="M270 40H400L440 80V320H270Z" fill={CLAIR} /><path d="M400 40V80H440Z" fill="#b9c0bb" /><rect x="292" y="66" width="86" height="12" fill="#5d6964" /><rect x="292" y="96" width="126" height="76" fill={VERT} />
    <Ligne d="M292 194H418M292 212H418M292 230H380M292 268H418M292 286H350" c="#5d6964" /><Fleche x1={456} y1={180} x2={510} y2={180} />
    <rect x="522" y="140" width="66" height="80" rx="6" fill={SOL} stroke={ACCENT} strokeWidth="3" /><Ligne d="M538 180L551 193L574 166" c={ACCENT} l={5} />
  </>,
];

/** Schéma de la famille `rang` (0 à 15) ; l'image est décorative, sa légende dit ce qu'elle est. */
export function SchemaFamille({ rang, titre }: { rang: number; titre: string }) {
  const dessin = dessins[rang];
  if (!dessin) return null;
  return <svg viewBox="0 0 640 360" role="img" aria-label={titre}><rect width="640" height="360" fill={FOND} />{dessin()}</svg>;
}
