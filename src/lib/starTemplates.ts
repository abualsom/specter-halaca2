import type { StarDesignTemplate } from '../types';

export type StarMotif =
  | 'geometric'
  | 'sky_stars'
  | 'laurel'
  | 'botanical'
  | 'crescent'
  | 'classic'
  | 'confetti'
  | 'lantern'
  | 'crown'
  | 'meadow';

export interface StarTemplateSpec {
  id: StarDesignTemplate;
  name: string;
  bg: string;
  bgGradient: string;
  outerBorder: string;
  innerBorder: string;
  ribbonBg: string;
  ribbonText: string;
  titleColor: string;
  nameColor: string;
  metaColor: string;
  bodyColor: string;
  accent: string;
  accentAlt: string;
  accentSoft: string;
  emblemBg: string;
  emblemText: string;
  dividerColor: string;
  confettiColors: string[];
  swatchTop: string;
  swatchBottom: string;
  isLight: boolean;
  motif: StarMotif;
  sealLabel: string;
}

export const STAR_TEMPLATES: StarTemplateSpec[] = [
  {
    id: 'confetti_gold',
    name: 'مهرجان النجوم',
    bg: '#fff9e6',
    bgGradient: 'linear-gradient(155deg, #fffdf0 0%, #ffeec2 52%, #ffd996 100%)',
    outerBorder: '#d98a12',
    innerBorder: 'rgba(217, 138, 18, 0.45)',
    ribbonBg: '#d97706',
    ribbonText: '#fffdf7',
    titleColor: '#92400e',
    nameColor: '#3b1f05',
    metaColor: '#7c4a12',
    bodyColor: '#5c340b',
    accent: '#f59e0b',
    accentAlt: '#ec4899',
    accentSoft: 'rgba(245, 158, 11, 0.16)',
    emblemBg: '#fef0c7',
    emblemText: '#92400e',
    dividerColor: 'rgba(217, 119, 6, 0.5)',
    confettiColors: ['#f59e0b', '#10b981', '#ec4899', '#3b82f6', '#a855f7'],
    swatchTop: '#fffdf0',
    swatchBottom: '#ffd996',
    isLight: true,
    motif: 'confetti',
    sealLabel: 'تألّق وتميّز',
  },
  {
    id: 'sunny_sky',
    name: 'السماء المشرقة',
    bg: '#e9f7ff',
    bgGradient: 'linear-gradient(160deg, #dff3ff 0%, #f0f9ff 48%, #fff6d6 100%)',
    outerBorder: '#0284c7',
    innerBorder: 'rgba(2, 132, 199, 0.38)',
    ribbonBg: '#0284c7',
    ribbonText: '#ffffff',
    titleColor: '#0369a1',
    nameColor: '#0b2f4a',
    metaColor: '#0f5c87',
    bodyColor: '#1e4a66',
    accent: '#f59e0b',
    accentAlt: '#38bdf8',
    accentSoft: 'rgba(14, 165, 233, 0.14)',
    emblemBg: '#d3ecfd',
    emblemText: '#0369a1',
    dividerColor: 'rgba(245, 158, 11, 0.6)',
    confettiColors: ['#f59e0b', '#0ea5e9', '#10b981', '#f97316', '#facc15'],
    swatchTop: '#dff3ff',
    swatchBottom: '#fff0bd',
    isLight: true,
    motif: 'sky_stars',
    sealLabel: 'نجم متلألئ',
  },
  {
    id: 'lantern_fest',
    name: 'فوانيس الفرح',
    bg: '#1c1542',
    bgGradient: 'linear-gradient(160deg, #2d1f66 0%, #19204c 55%, #122d3a 100%)',
    outerBorder: '#f6c453',
    innerBorder: 'rgba(246, 196, 83, 0.42)',
    ribbonBg: '#d99a1e',
    ribbonText: '#1c1542',
    titleColor: '#fde293',
    nameColor: '#ffffff',
    metaColor: '#c9d2f5',
    bodyColor: '#eaf0ff',
    accent: '#f6c453',
    accentAlt: '#38bdf8',
    accentSoft: 'rgba(246, 196, 83, 0.16)',
    emblemBg: '#2e2661',
    emblemText: '#fde68a',
    dividerColor: 'rgba(246, 196, 83, 0.55)',
    confettiColors: ['#f6c453', '#38bdf8', '#f472b6', '#34d399', '#fde68a'],
    swatchTop: '#2d1f66',
    swatchBottom: '#122d3a',
    isLight: false,
    motif: 'lantern',
    sealLabel: 'نور الحلقة',
  },
  {
    id: 'meadow_bloom',
    name: 'حديقة الزهور',
    bg: '#f2fcf6',
    bgGradient: 'linear-gradient(155deg, #e3f9ec 0%, #fef9ec 55%, #fcebf2 100%)',
    outerBorder: '#16a34a',
    innerBorder: 'rgba(22, 163, 74, 0.36)',
    ribbonBg: '#15803d',
    ribbonText: '#ffffff',
    titleColor: '#166534',
    nameColor: '#0e331e',
    metaColor: '#256c42',
    bodyColor: '#1f4f33',
    accent: '#ec4899',
    accentAlt: '#f59e0b',
    accentSoft: 'rgba(22, 163, 74, 0.14)',
    emblemBg: '#d4f5e2',
    emblemText: '#166534',
    dividerColor: 'rgba(236, 72, 153, 0.48)',
    confettiColors: ['#16a34a', '#ec4899', '#f59e0b', '#0ea5e9', '#a855f7'],
    swatchTop: '#dcfce7',
    swatchBottom: '#fce7f3',
    isLight: true,
    motif: 'meadow',
    sealLabel: 'زهرة العطاء',
  },
  {
    id: 'aqua_crown',
    name: 'تاج الإتقان',
    bg: '#ecfeff',
    bgGradient: 'linear-gradient(160deg, #ccf7f4 0%, #eefdf9 50%, #e0f2fe 100%)',
    outerBorder: '#0d9488',
    innerBorder: 'rgba(13, 148, 136, 0.4)',
    ribbonBg: '#0f766e',
    ribbonText: '#ffffff',
    titleColor: '#0f766e',
    nameColor: '#083333',
    metaColor: '#115e59',
    bodyColor: '#134e4a',
    accent: '#eab308',
    accentAlt: '#06b6d4',
    accentSoft: 'rgba(13, 148, 136, 0.14)',
    emblemBg: '#ccf2ed',
    emblemText: '#0f766e',
    dividerColor: 'rgba(234, 179, 8, 0.6)',
    confettiColors: ['#0d9488', '#eab308', '#0ea5e9', '#10b981', '#f97316'],
    swatchTop: '#ccf7f4',
    swatchBottom: '#d7effd',
    isLight: true,
    motif: 'crown',
    sealLabel: 'بطل الإتقان',
  },
  {
    id: 'royal_emerald',
    name: 'الزمرد الاحتفالي',
    bg: '#0d3f2c',
    bgGradient: 'linear-gradient(155deg, #165e41 0%, #0d3a28 55%, #07261a 100%)',
    outerBorder: '#e6bd5a',
    innerBorder: 'rgba(230, 189, 90, 0.45)',
    ribbonBg: '#d8ab43',
    ribbonText: '#0b2d1f',
    titleColor: '#f7df9d',
    nameColor: '#ffffff',
    metaColor: '#d0e8da',
    bodyColor: '#ecf6f0',
    accent: '#f0c965',
    accentAlt: '#34d399',
    accentSoft: 'rgba(240, 201, 101, 0.18)',
    emblemBg: '#17543c',
    emblemText: '#fae6ad',
    dividerColor: 'rgba(240, 201, 101, 0.58)',
    confettiColors: ['#f0c965', '#34d399', '#fbbf24', '#6ee7b7', '#fde68a'],
    swatchTop: '#165e41',
    swatchBottom: '#07261a',
    isLight: false,
    motif: 'geometric',
    sealLabel: 'فخر الحلقة',
  },
  {
    id: 'warm_gold',
    name: 'إكليل التكريم',
    bg: '#fff8ea',
    bgGradient: 'linear-gradient(155deg, #fffdf4 0%, #fcedc5 55%, #f5d896 100%)',
    outerBorder: '#b7791f',
    innerBorder: 'rgba(183, 121, 31, 0.42)',
    ribbonBg: '#b7791f',
    ribbonText: '#fffdf7',
    titleColor: '#8d580f',
    nameColor: '#2d1c05',
    metaColor: '#754c14',
    bodyColor: '#4c3210',
    accent: '#d69e2e',
    accentAlt: '#c05621',
    accentSoft: 'rgba(214, 158, 46, 0.18)',
    emblemBg: '#f6e1ad',
    emblemText: '#7a4b0b',
    dividerColor: 'rgba(183, 121, 31, 0.52)',
    confettiColors: ['#d69e2e', '#ed8936', '#38a169', '#ecc94b', '#e53e3e'],
    swatchTop: '#fffdf4',
    swatchBottom: '#f2d085',
    isLight: true,
    motif: 'laurel',
    sealLabel: 'وسام التميز',
  },
  {
    id: 'botanical_garden',
    name: 'واحة النور',
    bg: '#edfbf3',
    bgGradient: 'linear-gradient(160deg, #daf6e7 0%, #f4fcf6 50%, #fef4d8 100%)',
    outerBorder: '#2f855a',
    innerBorder: 'rgba(47, 133, 90, 0.36)',
    ribbonBg: '#2f855a',
    ribbonText: '#ffffff',
    titleColor: '#22543d',
    nameColor: '#0f2f21',
    metaColor: '#276749',
    bodyColor: '#1f4d37',
    accent: '#d69e2e',
    accentAlt: '#38a169',
    accentSoft: 'rgba(47, 133, 90, 0.14)',
    emblemBg: '#cdeedd',
    emblemText: '#1e573b',
    dividerColor: 'rgba(47, 133, 90, 0.45)',
    confettiColors: ['#38a169', '#d69e2e', '#68d391', '#f6ad55', '#4fd1c5'],
    swatchTop: '#daf6e7',
    swatchBottom: '#fdeec4',
    isLight: true,
    motif: 'botanical',
    sealLabel: 'همة عالية',
  },
  {
    id: 'starry_night',
    name: 'ليلة الهلال والنجوم',
    bg: '#131d3d',
    bgGradient: 'linear-gradient(155deg, #1f316b 0%, #142147 55%, #0c142c 100%)',
    outerBorder: '#f0c85b',
    innerBorder: 'rgba(240, 200, 91, 0.42)',
    ribbonBg: '#eab308',
    ribbonText: '#121b38',
    titleColor: '#fae29c',
    nameColor: '#ffffff',
    metaColor: '#c3d5f5',
    bodyColor: '#e6eeff',
    accent: '#f5cc5d',
    accentAlt: '#93c5fd',
    accentSoft: 'rgba(245, 204, 93, 0.16)',
    emblemBg: '#1e3063',
    emblemText: '#fae29c',
    dividerColor: 'rgba(245, 204, 93, 0.52)',
    confettiColors: ['#f5cc5d', '#93c5fd', '#f472b6', '#6ee7b7', '#fde047'],
    swatchTop: '#1f316b',
    swatchBottom: '#0c142c',
    isLight: false,
    motif: 'crescent',
    sealLabel: 'بدر الحفظ',
  },
  {
    id: 'classic_ivory',
    name: 'الشهادة الذهبية',
    bg: '#fffaf3',
    bgGradient: 'linear-gradient(160deg, #ffffff 0%, #fbf1df 60%, #f3e2c2 100%)',
    outerBorder: '#9a6b2f',
    innerBorder: 'rgba(154, 107, 47, 0.36)',
    ribbonBg: '#9a6b2f',
    ribbonText: '#fffaf3',
    titleColor: '#754d1b',
    nameColor: '#25190a',
    metaColor: '#6d5334',
    bodyColor: '#45331d',
    accent: '#c58f34',
    accentAlt: '#15803d',
    accentSoft: 'rgba(197, 143, 52, 0.15)',
    emblemBg: '#f0e1c4',
    emblemText: '#664317',
    dividerColor: 'rgba(154, 107, 47, 0.45)',
    confettiColors: ['#c58f34', '#15803d', '#0ea5e9', '#e11d48', '#d97706'],
    swatchTop: '#ffffff',
    swatchBottom: '#eed8b0',
    isLight: true,
    motif: 'classic',
    sealLabel: 'شكر وتقدير',
  },
];

export function getStarTemplate(id?: string | null): StarTemplateSpec {
  return STAR_TEMPLATES.find((t) => t.id === id) || STAR_TEMPLATES[0];
}

export function pickRandomStarTemplate(excludeId?: string | null): StarDesignTemplate {
  const candidates = STAR_TEMPLATES.filter((t) => t.id !== excludeId);
  const pool = candidates.length > 0 ? candidates : STAR_TEMPLATES;
  return pool[Math.floor(Math.random() * pool.length)].id;
}

export const ENCOURAGEMENT_PRESETS: string[] = [
  'ما شاء الله تبارك الله، تميّز بالحفظ المتقن والأخلاق الكريمة.',
  'بارك الله في همتك، مثال رائع في الحضور والمبادرة بالتسميع.',
  'أحسنت يا بطل القرآن، حفظ مبارك وأدب راقٍ داخل الحلقة.',
  'نفع الله بك، ثباتك واجتهادك مصدر فخر لنا جميعاً.',
];
