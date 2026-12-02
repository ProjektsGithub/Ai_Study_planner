/**
 * Utility for formatting and simplifying academic course names and session types.
 */

// Common substitutions for long academic terms in French & English
const REPLACEMENTS = [
  // Multi-word French replacements
  { regex: /\bintroduction\s+aux\b/gi, with: 'Intro.' },
  { regex: /\bintroduction\s+au\b/gi, with: 'Intro.' },
  { regex: /\bintroduction\s+à\s+la\b/gi, with: 'Intro.' },
  { regex: /\bintroduction\s+à\b/gi, with: 'Intro.' },
  { regex: /\bintroduction\b/gi, with: 'Intro.' },
  { regex: /\bbases\s+de\s+données\b/gi, with: 'BDD' },
  { regex: /\bbase\s+de\s+données\b/gi, with: 'BDD' },
  { regex: /\bstructures\s+de\s+données\b/gi, with: 'Struct. Données' },
  { regex: /\bsystèmes?\s+d'exploitation\b/gi, with: "Syst. d'Exploit." },
  { regex: /\bprogrammation\s+orientée\s+objet\b/gi, with: 'POO' },
  { regex: /\bintelligence\s+artificielle\b/gi, with: 'IA' },
  { regex: /\bmachine\s+learning\b/gi, with: 'ML' },
  { regex: /\bdeep\s+learning\b/gi, with: 'DL' },
  { regex: /\bgestion\s+de\s+projet\b/gi, with: 'Gestion Projet' },
  { regex: /\bréseaux\s+informatiques\b/gi, with: 'Réseaux' },
  { regex: /\balgorithmique\b/gi, with: 'Algo.' },
  { regex: /\balgorithmes?\b/gi, with: 'Algo.' },
  { regex: /\bmathématiques?\b/gi, with: 'Maths' },
  { regex: /\bstatistiques?\b/gi, with: 'Stats' },
  { regex: /\bprobabilités?\b/gi, with: 'Proba' },
  { regex: /\bprogrammation\b/gi, with: 'Prog.' },
  { regex: /\bdéveloppement\b/gi, with: 'Dév.' },
  { regex: /\barchitecture\b/gi, with: 'Arch.' },
  { regex: /\binformatique\b/gi, with: 'Info.' },
  { regex: /\btechnologies?\b/gi, with: 'Techno.' },
  { regex: /\bcommunication\b/gi, with: 'Com.' },
  { regex: /\bmanagement\b/gi, with: 'Mgmt' },
  { regex: /\bphysique\b/gi, with: 'Phys.' },
  { regex: /\bchimie\b/gi, with: 'Chim.' },
  { regex: /\bélectronique\b/gi, with: 'Électro.' },
  { regex: /\béconomie\b/gi, with: 'Éco.' },
  { regex: /\borganisation\b/gi, with: 'Orga.' },
  { regex: /\benvironnement\b/gi, with: 'Env.' },
  { regex: /\s+et\s+/gi, with: ' & ' },
  { regex: /\s+and\s+/gi, with: ' & ' },
];

/**
 * Simplifies a potentially long course name for compact display in calendar grids.
 * @param {string} name - Raw course or subject name.
 * @param {number} maxLength - Max recommended characters before intelligent truncation (default: 26).
 * @returns {string} Simplified name.
 */
export function simplifyCourseName(name, maxLength = 26) {
  if (!name || typeof name !== 'string') return '';
  const trimmed = name.trim();
  if (trimmed.length <= maxLength) return trimmed;

  let simplified = trimmed;
  for (const { regex, with: replacement } of REPLACEMENTS) {
    simplified = simplified.replace(regex, replacement);
  }

  // Clean up any double spaces
  simplified = simplified.replace(/\s+/g, ' ').trim();

  // If still longer than maxLength, truncate cleanly at word boundary
  if (simplified.length > maxLength) {
    const cut = simplified.slice(0, maxLength);
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > maxLength * 0.5) {
      simplified = cut.slice(0, lastSpace).trim() + '…';
    } else {
      simplified = cut.trim() + '…';
    }
  }

  return simplified;
}

/**
 * Academic session themes and labels configuration.
 */
export const ACADEMIC_TYPES = {
  CM: {
    code: 'CM',
    icon: '🏛️',
    isCourse: true,
    badgeText: 'COURS • CM',
    shortLabel: 'Cours (CM)',
    fullLabel: 'Cours Magistral (CM)',
    theme: {
      solid: '#d97706', // Warm Amber / Gold — Lectures / Vorlesung (CM)
      dark: '#b45309',
      lightBg: 'rgba(217, 119, 6, 0.12)',
      textColor: '#ffffff',
      tagColor: 'gold',
    },
  },
  TD: {
    code: 'TD',
    icon: '📝',
    isCourse: true,
    badgeText: 'COURS • TD',
    shortLabel: 'TD (Dirigé)',
    fullLabel: 'Travaux Dirigés (TD)',
    theme: {
      solid: '#9333ea', // Rich Purple — Exercises / Übung (TD)
      dark: '#7e22ce',
      lightBg: 'rgba(147, 51, 234, 0.12)',
      textColor: '#ffffff',
      tagColor: 'purple',
    },
  },
  TP: {
    code: 'TP',
    icon: '🧪',
    isCourse: true,
    badgeText: 'COURS • TP',
    shortLabel: 'TP (Pratique)',
    fullLabel: 'Travaux Pratiques (TP)',
    theme: {
      solid: '#0284c7', // Sky Blue — Practicals / Praktikum (TP)
      dark: '#0369a1',
      lightBg: 'rgba(2, 132, 199, 0.12)',
      textColor: '#ffffff',
      tagColor: 'blue',
    },
  },
  EXAM: {
    code: 'EXAM',
    icon: '🎯',
    isCourse: true,
    badgeText: 'EXAMEN',
    shortLabel: 'Examen',
    fullLabel: 'Examen / Évaluation',
    theme: {
      solid: '#dc2626', // Red — Exams / Prüfung
      dark: '#b91c1c',
      lightBg: 'rgba(220, 38, 38, 0.12)',
      textColor: '#ffffff',
      tagColor: 'red',
    },
  },
};

const LOCALIZED_ACADEMIC = {
  de: {
    CM:   { badgeText: 'KURS • VL',  shortLabel: 'Vorlesung', fullLabel: 'Vorlesung (VL)' },
    TD:   { badgeText: 'KURS • ÜB',  shortLabel: 'Übung',     fullLabel: 'Übung (ÜB)' },
    TP:   { badgeText: 'KURS • PR',  shortLabel: 'Praktikum', fullLabel: 'Praktikum (PR)' },
    EXAM: { badgeText: 'PRÜFUNG',    shortLabel: 'Prüfung',   fullLabel: 'Prüfung / Klausur' },
    categoryBadge: '🎓 KURS',
    fallbackCourse: 'Hochschulkurs',
  },
  en: {
    CM:   { badgeText: 'COURSE • CM', shortLabel: 'Lecture',  fullLabel: 'Lecture (CM)' },
    TD:   { badgeText: 'COURSE • TD', shortLabel: 'Tutorial', fullLabel: 'Tutorial (TD)' },
    TP:   { badgeText: 'COURSE • TP', shortLabel: 'Lab',      fullLabel: 'Lab (TP)' },
    EXAM: { badgeText: 'EXAM',        shortLabel: 'Exam',     fullLabel: 'Exam / Assessment' },
    categoryBadge: '🎓 COURSE',
    fallbackCourse: 'University Course',
  },
};

const LOCALIZED_STUDY = {
  de: {
    categoryBadge: '📚 LERNEN',
    defaultLabel: 'Lernen',
    lecture_review:    { label: 'Vorlesung nachbereiten', short: 'Wiederholung' },
    exercise_practice: { label: 'Übungen',                short: 'Übungen' },
    exam_preparation:  { label: 'Prüfungsvorbereitung',   short: 'Prüfungsvorb.' },
    project_work:      { label: 'Projektarbeit',          short: 'Projekt' },
    reading:           { label: 'Lektüre',                short: 'Lektüre' },
    practice:          { label: 'Praxis',                 short: 'Praxis' },
  },
  en: {
    categoryBadge: '📚 STUDY',
    defaultLabel: 'Study',
    lecture_review:    { label: 'Lecture Review', short: 'Review' },
    exercise_practice: { label: 'Exercises',      short: 'Exercises' },
    exam_preparation:  { label: 'Exam Prep',      short: 'Exam Prep' },
    project_work:      { label: 'Project Work',   short: 'Project' },
    reading:           { label: 'Reading',        short: 'Reading' },
    practice:          { label: 'Practice',       short: 'Practice' },
  },
};

/**
 * Resolves session details (whether it is an academic course or independent study).
 * @param {object} session
 * @param {string} [lang='fr']
 * @returns {object} enriched metadata
 */
export function getSessionCategoryInfo(session, lang = 'fr') {
  const locStudy = LOCALIZED_STUDY[lang];
  const locAcad = LOCALIZED_ACADEMIC[lang];
  if (!session) return { isCourse: false, icon: '📖', label: locStudy?.defaultLabel || 'Étude' };

  const rawType = (session.session_type || '').toUpperCase().trim();
  const isAcademic =
    Boolean(session.is_academic_fixed) ||
    session.task_type === 'university_class' ||
    ['CM', 'TD', 'TP', 'EXAM'].includes(rawType);

  if (isAcademic) {
    const baseConfig = ACADEMIC_TYPES[rawType] || {
      code: rawType || 'COURS',
      icon: '🏛️',
      isCourse: true,
      badgeText: rawType ? `COURS • ${rawType}` : 'COURS UNIV',
      shortLabel: rawType ? `Cours (${rawType})` : 'Cours Univ',
      fullLabel: rawType ? `Cours Universitaire (${rawType})` : 'Cours Universitaire',
      theme: {
        solid: '#2563eb',
        dark: '#1e3a8a',
        lightBg: 'rgba(37, 99, 235, 0.12)',
        textColor: '#ffffff',
        tagColor: 'blue',
      },
    };
    const locOverride = locAcad?.[rawType];
    const config = locOverride ? { ...baseConfig, ...locOverride } : baseConfig;

    const hasGroup = session.group_name && !['Promotion (Fixe)', 'All'].includes(session.group_name);
    const badgeText = hasGroup ? `${config.code} • ${session.group_name}` : config.badgeText;
    const fullLabel = hasGroup ? `${config.fullLabel} (${session.group_name})` : config.fullLabel;

    return {
      isCourse: true,
      categoryBadge: locAcad?.categoryBadge || '🎓 COURS',
      sessionCode: config.code,
      badgeText,
      shortLabel: config.shortLabel,
      fullLabel,
      icon: config.icon,
      solid: config.theme.solid,
      dark: config.theme.dark,
      lightBg: config.theme.lightBg,
      textColor: config.theme.textColor,
      roomLocation: session.room_location || null,
      groupName: session.group_name || null,
    };
  }

  // Personal study sessions (Green — consistent with PDF color coding)
  const studyThemes = {
    lecture_review:    { icon: '📖', label: 'Révision Cours',  short: 'Révision',   solid: '#16a34a', dark: '#15803d' },
    exercise_practice: { icon: '✏️', label: 'Exercices',       short: 'Exercices',  solid: '#16a34a', dark: '#15803d' },
    exam_preparation:  { icon: '📝', label: 'Prépa Examen',    short: 'Prépa Exam', solid: '#16a34a', dark: '#15803d' },
    project_work:      { icon: '🔧', label: 'Projet',          short: 'Projet',     solid: '#16a34a', dark: '#15803d' },
    reading:           { icon: '📚', label: 'Lecture',         short: 'Lecture',    solid: '#16a34a', dark: '#15803d' },
    practice:          { icon: '🎯', label: 'Pratique',        short: 'Pratique',   solid: '#16a34a', dark: '#15803d' },
  };

  const key = session.task_type || 'lecture_review';
  const cfg = studyThemes[key] || studyThemes.lecture_review;
  const locTask = locStudy?.[key];

  return {
    isCourse: false,
    categoryBadge: locStudy?.categoryBadge || '📚 RÉVISION',
    sessionCode: key,
    badgeText: locTask?.label || cfg.label,
    shortLabel: locTask?.short || cfg.short,
    fullLabel: locTask?.label || cfg.label,
    icon: cfg.icon,
    solid: cfg.solid,
    dark: cfg.dark,
    lightBg: 'rgba(99, 102, 241, 0.1)',
    textColor: '#ffffff',
    roomLocation: null,
  };
}
