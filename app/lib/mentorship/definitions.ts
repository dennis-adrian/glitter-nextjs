/**
 * Programa de Apadrinamiento: shared types, option lists and the form's own
 * copy. Client-safe and free of markup. The text the owner may still change
 * (bases, FAQ, landing) lives in `content.ts`.
 */

export const MENTORSHIP_PATH = "/apadrinamiento";
export const MENTORSHIP_BASES_PATH = `${MENTORSHIP_PATH}/bases`;
export const MENTORSHIP_BASES_PDF_PATH = `${MENTORSHIP_BASES_PATH}/pdf`;
/**
 * The bases as the form links to them: the page then leads back to the form
 * instead of offering "Postular" to someone who is already applying.
 */
export const MENTORSHIP_BASES_FROM_FORM_PARAM = "desde";
export const MENTORSHIP_BASES_FROM_FORM_VALUE = "postular";
export const MENTORSHIP_BASES_FROM_FORM_PATH = `${MENTORSHIP_BASES_PATH}?${MENTORSHIP_BASES_FROM_FORM_PARAM}=${MENTORSHIP_BASES_FROM_FORM_VALUE}`;
export const MENTORSHIP_APPLY_PATH = `${MENTORSHIP_PATH}/postular`;

/**
 * The address that sends the program's emails. Both invite a reply, so it
 * has to be an inbox the team reads.
 */
export const MENTORSHIP_EMAIL = "equipo@productoraglitter.com";

export const MENTORSHIP_MIN_AGE = 18;

export const MENTORSHIP_ART_DESCRIPTION_MAX_LENGTH = 500;
export const MENTORSHIP_PRODUCT_IDEAS_MAX_LENGTH = 500;
export const MENTORSHIP_MOTIVATION_MAX_LENGTH = 1000;
export const MENTORSHIP_SALES_EXPERIENCE_MAX_LENGTH = 300;
export const MENTORSHIP_URL_MAX_LENGTH = 300;
export const MENTORSHIP_MAX_SOCIAL_LINKS = 5;

/**
 * The networks of "Otras redes", in the order they are offered. For each:
 * where a profile lives, given its username, and the hosts a pasted link to
 * it may have.
 */
export const MENTORSHIP_SOCIAL_PLATFORMS = [
  {
    value: "instagram",
    label: "Instagram",
    profileUrl: "https://www.instagram.com/",
    hosts: ["instagram.com"],
  },
  {
    value: "tiktok",
    label: "TikTok",
    profileUrl: "https://www.tiktok.com/@",
    hosts: ["tiktok.com"],
  },
  {
    value: "facebook",
    label: "Facebook",
    profileUrl: "https://www.facebook.com/",
    hosts: ["facebook.com", "fb.com", "fb.me"],
  },
] as const;

export type MentorshipSocialPlatform =
  (typeof MENTORSHIP_SOCIAL_PLATFORMS)[number]["value"];

/** One row of "Otras redes" as the form holds it. */
export type MentorshipSocialRow = {
  platform: string;
  /** A username ("@cami", "cami") or a full link to the profile. */
  profile: string;
};

/** Mirrors the `mentorship_weekly_hours` enum. */
export const MENTORSHIP_WEEKLY_HOURS_OPTIONS = [
  { value: "lt_2", label: "Menos de 2" },
  { value: "2_4", label: "De 2 a 4" },
  { value: "4_6", label: "De 4 a 6" },
  { value: "gt_6", label: "Más de 6" },
] as const;

/** Mirrors the `mentorship_merch_budget` enum. */
export const MENTORSHIP_MERCH_BUDGET_OPTIONS = [
  { value: "yes", label: "Sí" },
  { value: "not_yet", label: "Todavía no" },
  { value: "unknown_cost", label: "No sé cuánto cuesta" },
] as const;

/** Mirrors the `mentorship_referral_source` enum. */
export const MENTORSHIP_REFERRAL_OPTIONS = [
  { value: "instagram", label: "Instagram de Glitter" },
  { value: "tiktok", label: "TikTok" },
  { value: "facebook", label: "Facebook" },
  { value: "friend", label: "Me lo recomendó un/a amigo/a" },
  { value: "illustrator", label: "Me lo recomendó otro/a ilustrador/a" },
  { value: "festival", label: "Fui a un festival Glitter" },
  { value: "other", label: "Otro" },
] as const;

export type MentorshipWeeklyHours =
  (typeof MENTORSHIP_WEEKLY_HOURS_OPTIONS)[number]["value"];
export type MentorshipMerchBudget =
  (typeof MENTORSHIP_MERCH_BUDGET_OPTIONS)[number]["value"];
export type MentorshipReferralSource =
  (typeof MENTORSHIP_REFERRAL_OPTIONS)[number]["value"];

const valuesOf = <T extends string>(
  options: readonly { value: T }[],
): [T, ...T[]] => options.map((option) => option.value) as [T, ...T[]];

export const MENTORSHIP_WEEKLY_HOURS_VALUES = valuesOf(
  MENTORSHIP_WEEKLY_HOURS_OPTIONS,
);
export const MENTORSHIP_MERCH_BUDGET_VALUES = valuesOf(
  MENTORSHIP_MERCH_BUDGET_OPTIONS,
);
export const MENTORSHIP_REFERRAL_VALUES = valuesOf(MENTORSHIP_REFERRAL_OPTIONS);
export const MENTORSHIP_SOCIAL_PLATFORM_VALUES = valuesOf(
  MENTORSHIP_SOCIAL_PLATFORMS,
);

/** The label of a stored option value: "4_6" → "De 4 a 6". */
export function mentorshipOptionLabel(
  options: readonly { value: string; label: string }[],
  value: string,
): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

/** A round as the public pages and the server action read it. */
export type MentorshipCall = {
  id: number;
  title: string;
  places: number;
  applicationsOpenAt: Date;
  applicationsCloseAt: Date;
  /** yyyy-MM-dd, on La Paz's calendar. */
  resultsOn: string;
  /** The target festival's name; null until the round has one. */
  festivalName: string | null;
};

/**
 * Before the opening instant, between both, or after the close. A round
 * always has an opening date, so "closed" is the only state with none ahead.
 */
export type MentorshipCallState = "upcoming" | "open" | "closed";

/**
 * What the server action answers. Success is the same for a new application,
 * a repeated email and a filled honeypot: the form never reveals that an
 * address has already applied.
 */
export type SubmitMentorshipApplicationResult =
  | { success: true }
  | { success: false; message: string; closed?: boolean };

/** The seven declarations of the last step, in the order they are shown. */
export const MENTORSHIP_COMMITMENTS = [
  {
    name: "neverExhibited",
    label: "Declaro que nunca ferié, en Glitter ni en ninguna otra feria.",
  },
  {
    name: "travelCommitment",
    label:
      "Si vivo fuera de Santa Cruz de la Sierra, me comprometo a viajar por mi cuenta para participar presencialmente del festival que me asignen.",
  },
  {
    name: "authorshipDeclaration",
    label:
      "Declaro que el trabajo de mi portafolio es de mi autoría y que no usé inteligencia artificial generativa para crearlo, en ninguna medida.",
  },
  {
    name: "sessionsCommitment",
    label:
      "Me comprometo a asistir a las sesiones y completar las tareas que me asigne mi tutor/a.",
  },
  {
    name: "imageConsent",
    label:
      "Autorizo el uso de mi imagen en fotos y videos del programa y del festival.",
  },
  {
    name: "dataConsent",
    label:
      "Autorizo a Glitter a usar mis datos para evaluar mi postulación y contactarme.",
  },
  /** Rendered with "bases de la convocatoria" as the link to the bases. */
  {
    name: "termsAccepted",
    label: "Leí y acepto las bases de la convocatoria.",
  },
] as const;

export type MentorshipCommitmentName =
  (typeof MENTORSHIP_COMMITMENTS)[number]["name"];

export const MENTORSHIP_COMMITMENT_NAMES = MENTORSHIP_COMMITMENTS.map(
  (commitment) => commitment.name,
) as [MentorshipCommitmentName, ...MentorshipCommitmentName[]];

/** The three steps of /apadrinamiento/postular, one per schema section. */
export const MENTORSHIP_STEPS = [
  {
    section: "aboutYou",
    title: "Sobre vos",
    lead: "No necesitás una cuenta en Glitter. Guardamos tus respuestas en este dispositivo mientras completás el formulario.",
  },
  {
    section: "work",
    title: "Tu trabajo",
    lead: "Queremos conocer qué dibujás y por qué querés feriar.",
  },
  {
    section: "commitments",
    title: "Compromisos",
    lead: "Para postular tenés que marcar todas las casillas.",
  },
] as const;

/** Labels, hints, screens and messages of the form. Voseo. */
export const MENTORSHIP_COPY = {
  programLink: "Programa de Apadrinamiento",
  basesLink: "Bases",
  apply: "Postular",
  closedLabel: "Convocatoria cerrada",
  readBases: "Leer las bases",
  readFullBases: "Leer las bases completas",
  downloadBases: "Descargar bases (PDF)",
  backToProgram: "Volver al programa",
  backToApplication: "Volver a tu postulación",
  back: "Volver",
  start: "Empezar postulación",
  next: "Continuar",
  submit: "Enviar postulación",
  submitting: "Enviando...",

  fullNameLabel: "Nombre completo",
  artistNameLabel: "Nombre artístico (opcional)",
  artistNameHint: "El alias o el nombre con el que firmás tu trabajo.",
  emailLabel: "Correo electrónico",
  emailPlaceholder: "nombre@ejemplo.com",
  emailHint: "Te avisamos el resultado a este correo.",
  phoneLabel: "Celular (WhatsApp)",
  birthdateLabel: "Fecha de nacimiento",
  birthdateHint: "Tenés que tener 18 años o más el día que postulás.",
  departmentLabel: "Departamento",
  departmentPlaceholder: "Elegí tu departamento",
  cityLabel: "Ciudad",

  portfolioLabel: "Enlace a tu portafolio",
  portfolioPlaceholder: "Instagram, Behance, Drive…",
  portfolioHint:
    "Revisá que el enlace sea público. Si no podemos abrirlo, no podemos evaluarte.",
  socialLinksLabel: "Otras redes (opcional)",
  socialLinksHint:
    "Escribí tu usuario o pegá el enlace a tu perfil. Abrilo para comprobar que funciona.",
  socialPlatformLabel: "Red social",
  socialProfileLabel: "Usuario o enlace",
  socialProfilePlaceholder: "@usuario o enlace",
  addSocial: "Agregar red",
  removeSocial: "Quitar red",
  viewProfile: "Ver perfil",
  openLink: "Abrir enlace",
  artDescriptionLabel: "Contanos qué dibujás",
  artDescriptionPlaceholder: "Tu estilo, tus temas, la técnica que usás",
  productIdeasLabel: "¿Qué te gustaría vender?",
  productIdeasPlaceholder: "Stickers, prints, pines…",
  motivationLabel: "¿Por qué querés participar?",
  motivationPlaceholder: "Qué te frena hoy para feriar y qué esperás aprender",
  salesExperienceLabel: "¿Ya vendiste tu trabajo de alguna forma? (opcional)",
  salesExperiencePlaceholder: "Encargos, ventas online…",
  weeklyHoursLabel: "¿Cuántas horas por semana podés dedicarle?",
  merchBudgetLabel: "¿Contás con un monto para producir tu primer merch?",
  referralSourceLabel: "¿Cómo te enteraste?",
  selectPlaceholder: "Elegí una opción",

  underageTitle: "Este programa es para mayores de 18 años",
  underageMessage:
    "Gracias por tu interés en feriar. Por la fecha de nacimiento que pusiste, todavía no podés postular.",
  underageFollowUp:
    "Cuando cumplas 18 te esperamos en una próxima convocatoria.",
  fixBirthdate: "Corregir mi fecha",

  receivedTitle: "Postulación recibida",
  // True for a first application and for a repeated one alike: the screen
  // must not promise the copy of the answers only a first one is sent.
  receivedEmail:
    "Te enviamos un correo de confirmación. Si no lo ves, revisá tu carpeta de spam.",

  closedMessage: "Ya no recibimos postulaciones para esta convocatoria.",
  closedFollowUp:
    "Seguinos en Instagram para enterarte de la próxima convocatoria.",

  // Validation. The mockups show no error states, so these follow the
  // volunteer form's wording.
  fullNameRequired: "Escribí tu nombre completo.",
  emailInvalid: "Ingresá un correo válido.",
  phoneInvalid: "Ingresá un número de celular válido.",
  birthdateRequired: "Indicá tu fecha de nacimiento.",
  birthdateInvalid: "La fecha no es válida.",
  departmentRequired: "Elegí tu departamento.",
  cityRequired: "Escribí tu ciudad.",
  portfolioRequired: "Pegá el enlace a tu portafolio.",
  linkInvalid: "Ese enlace no parece válido. Revisalo y volvé a pegarlo.",
  tooManyLinks: "Podés sumar hasta 5 redes.",
  socialProfileInvalid:
    "Revisá el usuario o el enlace: tiene que ser de la red que elegiste.",
  answerRequired: "Completá este campo.",
  optionRequired: "Elegí una opción.",
  tooLong: "Es demasiado largo.",
  textInvalid: "Tiene caracteres que no podemos guardar. Volvé a escribirlo.",
  commitmentRequired: "Marcá esta casilla para postular.",
  reviewFields: "Revisá los campos marcados.",
  notOpen: "La convocatoria no está abierta.",
  termsChanged:
    "Actualizamos las bases de la convocatoria. Recargá la página para leerlas y aceptarlas de nuevo.",
  tooManyRequests:
    "Recibimos demasiados intentos desde tu red. Esperá unos minutos y volvé a intentar.",
  genericError: "No pudimos enviar tu postulación. Volvé a intentar.",
} as const;
