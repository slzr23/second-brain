/**
 * Guided strength and mobility sessions: exercises, drawings, and the list of steps the
 * player walks through. Drawings and texts come from docs/sport-renfo.md.
 * `strava` is the exercise's identifier in Strava's strength training format.
 */
type Point = [number, number];
type Joint = "H" | "N" | "P" | "E1" | "H1" | "E2" | "H2" | "K1" | "F1" | "K2" | "F2";
type Pose = Record<Joint, Point> & { M?: Point };

export interface Exercise {
  id: string;
  name: string;
  strava: string;
  /** One of the two: a number of repetitions, or seconds to hold. */
  reps?: number;
  holdS?: number;
  sets?: number;
  restS?: number;
  /** Left and right done separately. */
  sided?: boolean;
  weighted?: boolean;
  /** Drawn from above. */
  top?: boolean;
  /** Solid: the start; faded: the movement. */
  figure: { props?: string[]; a: Pose; b?: Pose };
  steps: string[];
  feel: string;
  avoid: string;
  /** Video search. */
  search: string;
}

const stand: Pose = { H: [80, 16], N: [80, 28], P: [80, 58], E1: [72, 44], H1: [70, 58], E2: [88, 44], H2: [90, 58], K1: [81, 79], F1: [82, 98], K2: [79, 79], F2: [78, 98] };
const calfA: Pose = { H: [96, 18], N: [96, 30], P: [96, 60], E1: [98, 46], H1: [100, 60], E2: [94, 46], H2: [92, 60], K1: [96, 74], F1: [98, 88], K2: [90, 74], F2: [84, 80] };
const shift = (p: Pose, dy: number) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, [v[0], v[1] + dy]])) as Pose;

export const EXERCISES: Record<string, Exercise> = {
  m1: {
    id: "m1",
    name: "Chat-vache",
    strava: "CAT_COW",
    reps: 8,
    figure: {
      a: {
        H: [116, 72],
        N: [106, 62],
        M: [82, 46],
        P: [58, 62],
        E1: [106, 81],
        H1: [106, 100],
        E2: [104, 81],
        H2: [104, 100],
        K1: [58, 100],
        F1: [28, 100],
        K2: [60, 100],
        F2: [30, 100],
      },
      b: {
        H: [118, 50],
        N: [106, 62],
        M: [82, 76],
        P: [58, 62],
        E1: [106, 81],
        H1: [106, 100],
        E2: [104, 81],
        H2: [104, 100],
        K1: [58, 100],
        F1: [28, 100],
        K2: [60, 100],
        F2: [30, 100],
      },
    },
    steps: [
      "À quatre pattes : mains sous les épaules, genoux sous les hanches.",
      "Expire en arrondissant tout le dos vers le plafond, menton vers la poitrine.",
      "Inspire en creusant le dos, poitrine vers l'avant, regard devant.",
    ],
    feel: "Lent, 3 s par position, mouvement vertèbre par vertèbre.",
    avoid: "Bouger seulement le cou ou les bras : c'est le dos qui travaille.",
    search: "chat vache exercice mobilité dos",
  },
  m2: {
    id: "m2",
    name: "Fente + rotation",
    strava: "WORLDS_GREATEST_STRETCH",
    reps: 4,
    sided: true,
    figure: {
      a: { H: [112, 52], N: [104, 60], P: [78, 80], E1: [108, 80], H1: [110, 99], E2: [106, 80], H2: [106, 99], K1: [112, 78], F1: [118, 100], K2: [50, 92], F2: [22, 100] },
      b: { H: [100, 44], N: [100, 58], P: [78, 80], E1: [108, 80], H1: [110, 99], E2: [100, 36], H2: [98, 12], K1: [112, 78], F1: [118, 100], K2: [50, 92], F2: [22, 100] },
    },
    steps: [
      "Grande fente avant, genou arrière tendu ou posé au sol.",
      "Pose les deux mains au sol à l'intérieur du pied avant, coude vers la cheville.",
      "Ouvre le bras côté jambe avant vers le plafond en suivant la main des yeux, puis reviens.",
    ],
    feel: "Tu dois sentir l'avant de la hanche arrière s'étirer et le haut du dos tourner.",
    avoid: "Laisser le bassin s'effondrer : pousse le sol avec le pied avant.",
    search: "world's greatest stretch exercice",
  },
  m3: {
    id: "m3",
    name: "Hanches 90/90",
    strava: "NINETY_NINETY_HIP_ROLLS",
    reps: 8,
    top: true,
    figure: {
      a: { H: [82, 40], N: [82, 52], P: [80, 92], E1: [68, 70], H1: [60, 92], E2: [96, 70], H2: [104, 92], K1: [112, 86], F1: [112, 100], K2: [56, 86], F2: [40, 100] },
      b: { H: [82, 40], N: [82, 52], P: [80, 92], E1: [68, 70], H1: [60, 92], E2: [96, 70], H2: [104, 92], K1: [48, 84], F1: [44, 100], K2: [106, 84], F2: [122, 100] },
    },
    steps: [
      "Assis au sol, les deux genoux pliés à 90° : une jambe devant, l'autre sur le côté.",
      "Mains au sol derrière toi pour commencer, buste droit.",
      "Bascule les deux genoux de l'autre côté sans décoller les pieds, et ainsi de suite.",
    ],
    feel: "Garde la poitrine haute : quand c'est facile, fais-le sans les mains.",
    avoid: "S'affaisser vers l'arrière : rapproche les mains si besoin.",
    search: "90 90 hip switch mobilité hanche",
  },
  m4: {
    id: "m4",
    name: "Genou au mur",
    strava: "TOES_AGAINST_WALL_CALF_STRETCH",
    reps: 10,
    sided: true,
    figure: {
      props: ["wall"],
      a: { H: [104, 22], N: [102, 34], P: [98, 64], E1: [124, 44], H1: [144, 40], E2: [122, 48], H2: [144, 46], K1: [144, 80], F1: [128, 100], K2: [84, 82], F2: [70, 100] },
      b: { H: [100, 22], N: [98, 34], P: [94, 64], E1: [118, 44], H1: [144, 40], E2: [116, 48], H2: [144, 46], K1: [132, 80], F1: [128, 100], K2: [80, 82], F2: [66, 100] },
    },
    steps: [
      "Face à un mur, pied avant à environ 8 cm du mur.",
      "Amène le genou toucher le mur sans décoller le talon.",
      "Recule un peu le pied quand c'est facile, sans dépasser 12 cm.",
    ],
    feel: "Le genou passe au-dessus du 2e orteil : c'est la mobilité de cheville qui protège le genou et sert ton impulsion.",
    avoid: "Le talon qui se soulève, ou le genou qui part vers l'intérieur.",
    search: "knee to wall cheville dorsiflexion exercice",
  },
  a1: {
    id: "a1",
    name: "Box jumps",
    strava: "BOX_JUMP",
    reps: 4,
    sets: 4,
    restS: 90,
    figure: {
      props: ["box"],
      a: { H: [70, 38], N: [66, 48], P: [50, 70], E1: [44, 60], H1: [30, 66], E2: [46, 62], H2: [32, 70], K1: [70, 82], F1: [58, 100], K2: [68, 84], F2: [56, 100] },
      b: { H: [122, 20], N: [120, 30], P: [110, 48], E1: [132, 38], H1: [140, 32], E2: [130, 40], H2: [138, 34], K1: [132, 52], F1: [124, 62], K2: [130, 54], F2: [122, 62] },
    },
    steps: [
      "Debout face à un banc ou un muret à hauteur de genou.",
      "Petite flexion, bras en arrière, puis saute en lançant les bras.",
      "Atterris doucement, accroupi à mi-hauteur, et redescends en marchant.",
    ],
    feel: "Explosif vers le haut, silencieux en arrivant. Chaque saut est un effort maximal.",
    avoid: "Redescendre en sautant : c'est là que le genou souffre.",
    search: "box jump technique réception",
  },
  a2: {
    id: "a2",
    name: "Squat bulgare",
    strava: "DUMBBELL_BULGARIAN_SPLIT_SQUATS",
    reps: 8,
    sets: 3,
    restS: 60,
    sided: true,
    weighted: true,
    figure: {
      props: ["chair"],
      a: { H: [86, 26], N: [84, 38], P: [76, 70], E1: [90, 54], H1: [96, 68], E2: [86, 56], H2: [92, 70], K1: [106, 74], F1: [104, 100], K2: [60, 94], F2: [38, 74] },
      b: { H: [88, 10], N: [86, 22], P: [80, 54], E1: [92, 40], H1: [98, 54], E2: [88, 42], H2: [94, 56], K1: [98, 78], F1: [104, 100], K2: [62, 76], F2: [38, 74] },
    },
    steps: ["Dos à une chaise, coup de pied arrière posé sur l'assise.", "Descends jusqu'à ce que le genou arrière frôle le sol.", "Remonte en poussant fort dans le talon avant."],
    feel: "Le meilleur exercice pour ta détente et ta foulée. Buste légèrement penché, genou avant dans l'axe du pied.",
    avoid: "Le genou avant qui part vers l'intérieur : c'est ce qui fatigue le genou.",
    search: "squat bulgare technique",
  },
  a3: {
    id: "a3",
    name: "Soulevé de terre roumain sur une jambe",
    strava: "SINGLE_LEG_ROMANIAN_DEADLIFTS",
    reps: 8,
    sets: 3,
    restS: 60,
    sided: true,
    weighted: true,
    figure: {
      a: { H: [136, 46], N: [122, 50], P: [84, 54], E1: [120, 70], H1: [118, 90], E2: [118, 70], H2: [116, 90], K1: [88, 77], F1: [90, 100], K2: [58, 52], F2: [32, 50] },
      b: { H: [88, 10], N: [88, 22], P: [86, 54], E1: [88, 40], H1: [90, 56], E2: [86, 40], H2: [88, 56], K1: [88, 77], F1: [90, 100], K2: [84, 78], F2: [78, 96] },
    },
    steps: [
      "Debout sur une jambe, genou très légèrement fléchi, charge dans les mains.",
      "Bascule le buste vers l'avant en tendant l'autre jambe derrière toi.",
      "Remonte en contractant fesse et ischio de la jambe d'appui.",
    ],
    feel: "Dos plat, bassin bien horizontal. Ce sont les ischios qui propulsent ta foulée.",
    avoid: "Ouvrir la hanche de la jambe libre vers le côté.",
    search: "soulevé de terre roumain une jambe",
  },
  a4: {
    id: "a4",
    name: "Mollets sur une jambe",
    strava: "SINGLE_LEG_STANDING_CALF_RAISE",
    reps: 12,
    sets: 3,
    restS: 45,
    sided: true,
    weighted: true,
    figure: { props: ["step"], a: calfA, b: shift(calfA, -9) },
    steps: [
      "Avant-pied au bord d'une marche, une main au mur.",
      "Laisse descendre le talon sous la marche en 3 secondes.",
      "Monte le plus haut possible sur la pointe, tiens 1 s.",
    ],
    feel: "Protège tendon d'Achille et genou, et fait rebondir ta foulée. Ajoute le sac quand 15 répétitions passent facilement.",
    avoid: "Aller trop vite : la descente lente fait tout le travail.",
    search: "mollet excentrique une jambe marche",
  },
  a5: {
    id: "a5",
    name: "Copenhague, genou",
    strava: "SL_COPENHAGEN_PLANK",
    holdS: 20,
    sets: 3,
    restS: 45,
    sided: true,
    figure: {
      props: ["bench"],
      a: { H: [30, 72], N: [40, 80], P: [84, 72], E1: [40, 100], H1: [56, 100], E2: [60, 74], H2: [80, 74], K1: [120, 68], F1: [150, 66], K2: [100, 88], F2: [118, 96] },
      b: { H: [30, 74], N: [40, 82], P: [84, 88], E1: [40, 100], H1: [56, 100], E2: [60, 76], H2: [80, 80], K1: [120, 68], F1: [150, 66], K2: [100, 94], F2: [118, 98] },
    },
    steps: [
      "Gainage latéral sur le coude, l'intérieur du genou du dessus posé sur un banc.",
      "Lève le bassin pour aligner épaule, hanche et genou.",
      "Tiens, sans laisser le bassin retomber.",
    ],
    feel: "Renforce l'intérieur de la cuisse : c'est ce qui soutient l'intérieur du genou.",
    avoid: "Poser le pied sur le banc trop tôt : la version genou suffit pendant plusieurs semaines.",
    search: "copenhagen plank genou version débutant",
  },
  b1: {
    id: "b1",
    name: "Pogos",
    strava: "POGO_JUMPS",
    reps: 15,
    sets: 3,
    restS: 60,
    figure: { a: stand, b: shift(stand, -12) },
    steps: [
      "Debout, pieds largeur de hanches, jambes presque tendues.",
      "Rebondis vite sur place en ne pliant que les chevilles.",
      "Temps de contact au sol le plus court possible.",
    ],
    feel: "Ton pied devient un ressort : c'est l'élasticité qui sert la foulée et la détente.",
    avoid: "Plier les genoux comme un saut classique.",
    search: "pogo jumps exercice cheville",
  },
  b2: {
    id: "b2",
    name: "Bondissements",
    strava: "PLYO_GENERIC",
    reps: 6,
    sets: 4,
    restS: 75,
    figure: {
      a: { H: [92, 20], N: [88, 32], P: [80, 60], E1: [100, 40], H1: [108, 30], E2: [74, 46], H2: [64, 56], K1: [104, 66], F1: [100, 84], K2: [64, 78], F2: [44, 94] },
    },
    steps: [
      "Sur 20-30 m de plat, cours en exagérant chaque foulée.",
      "Pousse fort avec la jambe arrière, monte le genou avant.",
      "Reste en l'air le plus longtemps possible à chaque foulée.",
    ],
    feel: "Cherche la hauteur et la distance, pas la vitesse. Retour en marchant.",
    avoid: "Atterrir talon devant : pose l'avant-pied sous le bassin.",
    search: "bondissements course à pied bounding",
  },
  b3: {
    id: "b3",
    name: "Sauts sur un pied avec élan",
    strava: "PLYO_GENERIC",
    reps: 3,
    sets: 4,
    restS: 60,
    sided: true,
    figure: {
      props: ["hoop"],
      a: { H: [70, 30], N: [70, 42], P: [66, 70], E1: [58, 58], H1: [50, 70], E2: [56, 60], H2: [48, 72], K1: [78, 84], F1: [72, 100], K2: [56, 80], F2: [46, 94] },
      b: { H: [110, 14], N: [108, 26], P: [104, 54], E1: [114, 12], H1: [122, -4], E2: [100, 38], H2: [96, 50], K1: [118, 64], F1: [112, 80], K2: [100, 76], F2: [102, 94] },
    },
    steps: [
      "3 à 5 pas d'élan, puis impulsion sur un pied.",
      "Monte le genou libre fort et lance le bras vers le haut.",
      "Touche le plus haut possible : un panneau, une branche, le filet.",
    ],
    feel: "Le geste du dunk, à faire des deux côtés. Note ta meilleure hauteur pour suivre ta progression.",
    avoid: "Ralentir à l'impulsion : la vitesse d'élan se transforme en hauteur.",
    search: "one leg vertical jump approach drill",
  },
  b4: {
    id: "b4",
    name: "Descente de marche lente",
    strava: "STEP_DOWN",
    reps: 8,
    sets: 3,
    restS: 45,
    sided: true,
    figure: {
      props: ["hi"],
      a: { H: [86, 2], N: [84, 12], P: [78, 40], E1: [96, 22], H1: [110, 24], E2: [94, 24], H2: [108, 26], K1: [96, 58], F1: [84, 76], K2: [96, 70], F2: [112, 100] },
      b: { H: [85, -6], N: [84, 4], P: [84, 32], E1: [90, 16], H1: [92, 28], E2: [80, 16], H2: [78, 28], K1: [86, 54], F1: [84, 76], K2: [92, 52], F2: [104, 64] },
    },
    steps: ["Debout sur une marche, sur une jambe.", "Descends en 3 s jusqu'à toucher le sol du talon de l'autre pied.", "Remonte sans pousser avec le pied qui a touché."],
    feel: "Le genou reste au-dessus du 2e orteil, le bassin reste horizontal. Un très bon exercice pour le genou.",
    avoid: "Le genou qui rentre vers l'intérieur : baisse la hauteur de marche.",
    search: "step down excentrique genou exercice",
  },
  b5: {
    id: "b5",
    name: "Nordic ischios",
    strava: "NORDIC_CURL",
    reps: 5,
    sets: 3,
    restS: 90,
    figure: {
      props: ["block"],
      a: { H: [64, 24], N: [62, 36], P: [60, 68], E1: [66, 52], H1: [70, 64], E2: [58, 52], H2: [60, 64], K1: [64, 100], F1: [30, 94], K2: [62, 100], F2: [28, 94] },
      b: { H: [124, 74], N: [114, 78], P: [86, 88], E1: [118, 90], H1: [124, 100], E2: [116, 90], H2: [122, 100], K1: [64, 100], F1: [30, 94], K2: [62, 100], F2: [28, 94] },
    },
    steps: [
      "À genoux sur un coussin, chevilles bloquées sous un canapé.",
      "Corps droit des genoux à la tête, descends le plus lentement possible.",
      "Rattrape-toi avec les mains, puis repousse pour remonter.",
    ],
    feel: "Le meilleur exercice contre les déchirures d'ischios en sprint. Descendre 4-5 s est déjà très bien.",
    avoid: "Casser au niveau des hanches : reste gainé comme une planche.",
    search: "nordic hamstring curl débutant",
  },
  b6: {
    id: "b6",
    name: "Gainage latéral",
    strava: "SIDE_PLANK",
    holdS: 30,
    sets: 3,
    restS: 45,
    sided: true,
    figure: {
      a: { H: [30, 70], N: [40, 78], P: [90, 84], E1: [40, 100], H1: [56, 100], E2: [60, 74], H2: [86, 82], K1: [118, 92], F1: [146, 98], K2: [118, 94], F2: [146, 100] },
      b: { H: [30, 72], N: [40, 80], P: [90, 94], E1: [40, 100], H1: [56, 100], E2: [60, 76], H2: [86, 90], K1: [118, 96], F1: [146, 99], K2: [118, 97], F2: [146, 100] },
    },
    steps: [
      "Sur le côté, coude sous l'épaule, jambes tendues.",
      "Soulève le bassin pour aligner chevilles, hanches et épaules.",
      "Tiens sans laisser le bassin descendre ni basculer.",
    ],
    feel: "Stabilise le bassin à chaque appui : moins de genou qui rentre en fin de course.",
    avoid: "Le bassin qui part vers l'arrière.",
    search: "gainage latéral technique",
  },
  iso: {
    id: "iso",
    name: "Pont sur une jambe, tenu",
    strava: "SL_ISO_HAMSTRING_HOLD",
    holdS: 30,
    sets: 5,
    restS: 60,
    figure: {
      props: ["bench"],
      a: { H: [22, 88], N: [34, 90], P: [76, 74], E1: [48, 99], H1: [66, 100], E2: [46, 99], H2: [62, 100], K1: [104, 50], F1: [128, 64], K2: [96, 44], F2: [112, 20] },
    },
    steps: [
      "Allongé sur le dos, un talon posé sur un banc ou une chaise.",
      "Lève le bassin en poussant dans le talon, l'autre jambe en l'air.",
      "Tiens sans bouger, puis change de jambe à la série suivante.",
    ],
    feel: "L'arrière de la cuisse travaille, sans choc ni flexion forte du genou.",
    avoid: "Creuser le bas du dos : garde les côtes basses.",
    search: "single leg hamstring bridge hold",
  },
};

const PROPS: Record<string, string> = {
  wall: '<rect x="146" y="-6" width="8" height="106" fill="var(--soft)" opacity=".5"/>',
  chair: '<path d="M14 74h40M18 74v26M50 74v26M14 74V40" stroke="var(--soft)" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>',
  box: '<rect x="104" y="62" width="50" height="38" rx="3" fill="var(--track)" opacity=".35"/>',
  step: '<rect x="70" y="86" width="50" height="14" rx="2" fill="var(--soft)" opacity=".45"/>',
  bench: '<rect x="112" y="68" width="44" height="32" rx="3" fill="var(--soft)" opacity=".4"/>',
  hi: '<rect x="60" y="76" width="44" height="24" rx="2" fill="var(--soft)" opacity=".45"/>',
  block: '<rect x="8" y="86" width="30" height="14" rx="3" fill="var(--soft)" opacity=".5"/>',
  hoop: '<rect x="148" y="-10" width="5" height="30" fill="var(--soft)" opacity=".6"/><ellipse cx="136" cy="6" rx="12" ry="3" fill="none" stroke="var(--track)" stroke-width="3"/>',
};

const line = (a: Point, b: Point, c: Point) => `<polyline points="${a} ${b} ${c}" fill="none"/>`;
function body(p: Pose, opacity: number): string {
  const spine = p.M ? `<path d="M${p.N} Q${p.M} ${p.P}" fill="none"/>` : `<line x1="${p.N[0]}" y1="${p.N[1]}" x2="${p.P[0]}" y2="${p.P[1]}"/>`;
  return `<g opacity="${opacity}" stroke="var(--fig)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${line(p.P, p.K2, p.F2)}${line(p.N, p.E2, p.H2)}${spine}${line(p.P, p.K1, p.F1)}${line(p.N, p.E1, p.H1)}<circle cx="${p.H[0]}" cy="${p.H[1]}" r="8" fill="var(--fig)" stroke="none"/></g>`;
}
/** Hips 90/90, seen from above. */
function fromAbove(): string {
  const leg = (h: Point, k: Point, f: Point) => line(h, k, f);
  const half = (mirror: boolean, opacity: number) => {
    const x = (v: number) => (mirror ? 160 - v : v);
    return `<g opacity="${opacity}">${leg([x(70), 62], [x(48), 88], [x(74), 108])}${leg([x(90), 62], [x(116), 82], [x(136), 56])}</g>`;
  };
  return `<g transform="translate(0,-12)" stroke="var(--fig)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${half(true, 0.28)}${half(false, 1)}<line x1="62" y1="44" x2="98" y2="44"/><line x1="70" y1="62" x2="90" y2="62"/><line x1="80" y1="44" x2="80" y2="62"/><circle cx="80" cy="36" r="9" fill="var(--fig)" stroke="none"/></g><text x="6" y="-10" font-size="11" fill="var(--soft)">vue de dessus</text>`;
}

/** Inner SVG of an exercise, viewBox "0 -26 160 136". Built only from the constants above. */
export function drawing({ figure, top }: Exercise): string {
  if (top) return fromAbove();
  return `<line x1="0" y1="101" x2="160" y2="101" stroke="var(--line)" stroke-width="3"/>${(figure.props ?? []).map((k) => PROPS[k]).join("")}${figure.b ? body(figure.b, 0.28) : ""}${body(figure.a, 1)}`;
}

/* ------------------------------ Sessions ------------------------------ */

export interface GuidedSession {
  id: "matin" | "a" | "b" | "doux";
  name: string;
  minutes: number;
  exercises: string[];
  /** All exercises in turn, several rounds, instead of all the sets of one. */
  circuit?: boolean;
  /** Day of the week it is planned on (0 = Sunday); null for any day. */
  weekday: number | null;
}

export const SESSIONS: GuidedSession[] = [
  { id: "matin", name: "Mobilité du matin", minutes: 8, exercises: ["m1", "m2", "m3", "m4"], circuit: true, weekday: null },
  { id: "a", name: "Renfo A", minutes: 35, exercises: ["a1", "a2", "a3", "a4", "a5"], weekday: 2 },
  { id: "b", name: "Renfo B", minutes: 30, exercises: ["b1", "b2", "b3", "b4", "b5", "b6"], weekday: 4 },
];
/** Offered instead when it hurts. */
export const GENTLE: GuidedSession = { id: "doux", name: "Renfo doux", minutes: 10, exercises: ["iso"], weekday: null };
export const sessionById = (id: string) => [...SESSIONS, GENTLE].find((s) => s.id === id) ?? null;
export const PAIN_LIMIT = 3;

/** The one planned today, else the morning mobility. */
export const sessionOfTheDay = (now = new Date()) => SESSIONS.find((s) => s.weekday === now.getDay()) ?? SESSIONS[0];

export interface Step {
  exercise: string;
  set: number;
  sets: number;
  side: "left" | "right" | null;
  reps: number | null;
  seconds: number | null;
  restS: number;
}

/** Two sets during the first two weeks, then what the session asks for. */
export const isStarting = (first: Date | null, now = new Date()) => !first || now.getTime() - first.getTime() < 14 * 86_400_000;

export function stepsOf(session: GuidedSession, starting: boolean): Step[] {
  const sides = (e: Exercise): Step["side"][] => (e.sided ? ["left", "right"] : [null]);
  const one = (e: Exercise, set: number, sets: number): Step[] =>
    sides(e).map((side, i, all) => ({
      exercise: e.id,
      set,
      sets,
      side,
      reps: e.reps ?? null,
      seconds: e.holdS ?? null,
      // Rest once both sides are done.
      restS: i === all.length - 1 ? (e.restS ?? 0) : 0,
    }));
  const list = session.exercises.map((id) => EXERCISES[id]);
  if (session.circuit) {
    const rounds = starting ? 2 : 3;
    return Array.from({ length: rounds }, (_, r) => list.flatMap((e) => one(e, r + 1, rounds))).flat();
  }
  const steps = list.flatMap((e) => {
    const sets = session.id !== "doux" && starting ? 2 : (e.sets ?? 3);
    return Array.from({ length: sets }, (_, i) => one(e, i + 1, sets)).flat();
  });
  if (steps.length) steps[steps.length - 1].restS = 0;
  return steps;
}

/** "3 × 8 par jambe · 10 kg" for each exercise done, in order. */
export function summarizeSets(sets: { exercise: string; side: "left" | "right" | null; reps: number | null; seconds: number | null; weightKg: number | null }[]) {
  const order = [...new Set(sets.map((s) => s.exercise))];
  return order.map((id) => {
    const own = sets.filter((s) => s.exercise === id);
    const sided = own.some((s) => s.side);
    const count = sided ? Math.max(own.filter((s) => s.side === "left").length, own.filter((s) => s.side === "right").length) : own.length;
    const values = own.map((s) => s.reps ?? s.seconds ?? 0);
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const unit = own[0].seconds !== null ? " s" : "";
    const weights = own.flatMap((s) => (s.weightKg ? [s.weightKg] : []));
    return {
      id,
      name: EXERCISES[id]?.name ?? id,
      text: `${count} × ${low === high ? low : `${low}-${high}`}${unit}${sided ? " par côté" : ""}${weights.length ? ` · ${Math.max(...weights).toLocaleString("fr-FR")} kg` : ""}`,
    };
  });
}
