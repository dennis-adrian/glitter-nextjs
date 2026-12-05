/**
 * Every word of the Programa de Apadrinamiento that the owner may still
 * change: the bases, their five-point summary, the landing page and its FAQ
 * (docs/PRD-mentorship-program.md §9 lists what is unconfirmed). Client-safe
 * and free of markup, so the bases page, the PDF, the "Antes de empezar"
 * screen and the landing all read the same text.
 *
 * Voseo throughout, and inclusive forms (tutor/a, listo/a) or neutral
 * wording; the hero question is the one place that spells both genders out.
 */

/**
 * The version of the bases below. Every application stores the one it
 * accepted, so changing the text of `mentorshipBases` means bumping this.
 */
export const MENTORSHIP_TERMS_VERSION = "2026-12-v1";
/** The day this version of the bases took effect. */
export const MENTORSHIP_TERMS_EFFECTIVE_FROM = "5 de diciembre de 2026";

/**
 * The version of the data note the applicant consents to: section 12 of the
 * bases plus the consent label of the form. Bumped when either changes.
 */
export const MENTORSHIP_PRIVACY_NOTICE_VERSION = "2026-12-v1";

export const MENTORSHIP_PROGRAM_NAME = "Programa de Apadrinamiento Glitter";
/** How a round names its festival while `target_festival_id` is not set. */
export const MENTORSHIP_DEFAULT_FESTIVAL =
  "el primer festival Glitter del 2027";

export const MENTORSHIP_BASES_TITLE = "Bases de la convocatoria";

/** "Programa de Apadrinamiento Glitter · Versión 2026-12-v1 · Vigente desde…" */
export const MENTORSHIP_BASES_VERSION_LINE = `${MENTORSHIP_PROGRAM_NAME} · Versión ${MENTORSHIP_TERMS_VERSION} · Vigente desde el ${MENTORSHIP_TERMS_EFFECTIVE_FROM}`;

export type MentorshipBasesBlock =
  | { type: "paragraph"; text: string }
  | { type: "list"; items: readonly string[] };

export type MentorshipBasesSection = {
  /** The anchor on the bases page. */
  id: string;
  title: string;
  blocks: readonly MentorshipBasesBlock[];
  /** Set apart on the page: the clause with the heaviest consequences. */
  highlighted?: boolean;
};

const p = (text: string): MentorshipBasesBlock => ({ type: "paragraph", text });
const list = (...items: string[]): MentorshipBasesBlock => ({
  type: "list",
  items,
});

/** What the bases say about the round they are shown for. */
export type MentorshipBasesFacts = {
  /** "del 5 al 20 de diciembre de 2026" */
  range: string;
  /** "2 cupos" */
  seats: string;
  /** "8 de enero de 2027" */
  resultsOn: string;
  /** "el primer festival Glitter del 2027" */
  festival: string;
};

/**
 * The thirteen sections. The round's dates, places and festival come from
 * its row, so the page and the PDF never state another round's dates.
 */
function basesSections(
  facts: MentorshipBasesFacts,
): readonly MentorshipBasesSection[] {
  return [
    {
      id: "objetivo",
      title: "Objetivo",
      blocks: [
        p(
          "El programa acompaña a ilustradores/as que nunca feriaron, para que aprendan desde cero a participar en una feria: preparar su merch, armar su espacio y vender.",
        ),
      ],
    },
    {
      id: "quien-puede-postular",
      title: "Quién puede postular",
      blocks: [
        list(
          "Ilustradores/as con una base sólida en ilustración. El programa no está orientado a enseñar ilustración, más bien a apoyar a ilustradores/as para iniciar en ferias. Por ahora la convocatoria es solo para ilustración.",
          "Personas de 18 años o más el día de la postulación.",
          "Personas que nunca hayan feriado, en Glitter ni en ninguna otra feria.",
          "Residentes en cualquier ciudad de Bolivia.",
        ),
      ],
    },
    {
      id: "que-incluye",
      title: "Qué incluye",
      blocks: [
        list(
          "Tutoría de 2 a 4 meses con un/a ilustrador/a con experiencia en Glitter.",
          `Un espacio en ${facts.festival}, sin costo.`,
          "Rejillas (cubos) de regalo para armar el espacio.",
        ),
      ],
    },
    {
      id: "que-no-incluye",
      title: "Qué no incluye",
      blocks: [
        p(
          "La producción de tu merch. Si vivís fuera de Santa Cruz de la Sierra, también tu traslado y tu estadía.",
        ),
      ],
    },
    {
      id: "modalidad-y-duracion",
      title: "Modalidad y duración",
      blocks: [
        p(
          "La cantidad de reuniones, su modalidad (virtual o presencial), los horarios y el contenido los define tu tutor/a. La tutoría dura entre 2 y 4 meses, según tu nivel y lo que necesites aprender antes de tu primer festival.",
        ),
      ],
    },
    {
      id: "postulacion-y-seleccion",
      title: "Postulación y selección",
      blocks: [
        p(
          `Las postulaciones se reciben ${facts.range}. Hay ${facts.seats}. El equipo de Glitter revisa todas las postulaciones y entrevista a quienes preselecciona.`,
        ),
        p(
          "Evaluamos tu base en ilustración, tu estilo, el potencial de tu trabajo para convertirse en productos, y tu motivación y compromiso.",
        ),
        p(
          `El ${facts.resultsOn} avisamos el resultado por correo a todas las personas que postularon. También armamos una lista de espera: si una persona seleccionada no puede participar, le ofrecemos el cupo a la siguiente. Si no quedás, podés volver a postular en próximas convocatorias.`,
        ),
      ],
    },
    {
      id: "tus-compromisos",
      title: "Tus compromisos",
      blocks: [
        list(
          "Asistir a las sesiones que pida tu tutor/a.",
          "Completar las tareas asignadas.",
          "Si vivís fuera de Santa Cruz de la Sierra, viajar por tu cuenta para participar presencialmente del festival.",
          "Feriar en el festival que se te asigne.",
          "Participar en el contenido para las redes sociales de Glitter durante el programa y el festival: fotos, videos y el video testimonial.",
          "Si te lo pedimos, crear tu propio contenido mostrando tu proceso y publicarlo en tus redes sociales.",
        ),
      ],
    },
    {
      id: "trabajo-propio",
      title: "Trabajo propio, sin IA generativa",
      blocks: [
        p(
          "Todo el trabajo de tu portafolio, y todo lo que produzcas y vendas durante el programa, tiene que ser de tu autoría.",
        ),
        p(
          "No aceptamos diseños creados con inteligencia artificial generativa, en ninguna medida. Usarla es motivo para descartar tu postulación o darte de baja del programa.",
        ),
      ],
    },
    {
      id: "confirmacion-del-espacio",
      title: "Confirmación del espacio",
      blocks: [
        p(
          "Tu espacio se confirma cuando tu tutor/a considera que estás listo/a. Las medidas del espacio y el sector serán definidos al finalizar el programa. Si vas bien y solo necesitás más tiempo, tu participación pasa al siguiente festival.",
        ),
      ],
    },
    {
      id: "baja-del-programa",
      title: "Baja del programa",
      highlighted: true,
      blocks: [
        p("Hay incumplimiento cuando pasa cualquiera de estas cosas:"),
        list(
          "Faltás a 2 sesiones sin avisarle antes a tu tutor/a.",
          "Pasan más de 2 semanas desde la fecha acordada sin que entregues una tarea.",
          "No te presentás al festival que se te asignó, sin avisar.",
          "Usás inteligencia artificial generativa en cualquier diseño durante el programa.",
        ),
        p(
          "Antes de darte de baja te avisamos por correo y tenés 7 días para ponerte al día. Si no lo hacés, quedás fuera del programa. El uso de inteligencia artificial generativa es motivo de baja directa, sin ese plazo.",
        ),
        p(
          "Quien es dado/a de baja no puede volver a postular al programa ni feriar en nuestros festivales indefinidamente.",
        ),
        p(
          "No hay sanción si nos avisás con anticipación que no podés seguir, o si se trata de una causa de fuerza mayor, como un problema de salud o una emergencia familiar. En esos casos podés volver a postular en otra convocatoria.",
        ),
      ],
    },
    {
      id: "uso-de-imagen",
      title: "Uso de imagen",
      blocks: [
        p(
          "Mostrar tu proceso es parte del programa. Por eso, al postular nos autorizás a usar tu imagen en fotos y videos del programa y del festival, incluido el contenido que publicamos en las redes sociales de Glitter.",
        ),
      ],
    },
    {
      id: "datos-personales",
      title: "Datos personales",
      blocks: [
        p(
          "Guardamos los datos que completás en el formulario para evaluar tu postulación y contactarte.",
        ),
        p(
          "A las personas seleccionadas les pedimos además su número de carnet de identidad. Lo usamos para confirmar tu identidad y que tenés 18 años o más, y para registrar tu participación en el programa. No lo usamos para otra cosa ni lo compartimos con terceros.",
        ),
      ],
    },
    {
      id: "cambios-y-casos-no-previstos",
      title: "Cambios y casos no previstos",
      blocks: [
        p(
          "Si cambiamos estas bases, publicamos la nueva versión en esta página, con su número y fecha, y avisamos por correo a quienes ya postularon.",
        ),
        p(
          "Cualquier situación que estas bases no contemplen la resuelve el equipo de Glitter, y te avisamos por correo.",
        ),
      ],
    },
  ];
}

/** The bases for a round, each section with its numbered heading. */
export function mentorshipBases(facts: MentorshipBasesFacts) {
  return basesSections(facts).map((section, index) => ({
    ...section,
    /** "10. Baja del programa" */
    heading: `${index + 1}. ${section.title}`,
  }));
}

export const MENTORSHIP_BASES_SUMMARY_TITLE = "Antes de empezar";
export const MENTORSHIP_BASES_SUMMARY_LEAD =
  "Leé las bases de la convocatoria. Acá va lo más importante; el detalle está en las bases completas.";

export type MentorshipBasesSummaryPoint = { title: string; text: string };

/** "Antes de empezar": the bases in five points, shown before the form. */
export function mentorshipBasesSummary(
  facts: Pick<MentorshipBasesFacts, "festival">,
): MentorshipBasesSummaryPoint[] {
  return [
    {
      title: "Para quién es",
      text: "Ilustradores/as de 18 años o más que nunca feriaron, de cualquier ciudad de Bolivia.",
    },
    {
      title: "Qué recibís",
      text: `Tutoría de 2 a 4 meses, un espacio sin costo en ${facts.festival} y rejillas de regalo.`,
    },
    {
      title: "Qué corre por tu cuenta",
      text: "La producción de tu merch. Si vivís fuera de Santa Cruz de la Sierra, también tu traslado y tu estadía.",
    },
    {
      title: "A qué te comprometés",
      text: "Asistir a las sesiones, completar las tareas, feriar en el festival y participar en el contenido para redes sociales.",
    },
    {
      title: "Si incumplís el programa",
      text: "Te avisamos por correo y tenés 7 días para ponerte al día. El uso de inteligencia artificial generativa es motivo de baja directa, sin ese plazo. Si te damos de baja, no podés volver a postular ni feriar en nuestros festivales indefinidamente. Si avisás con anticipación o es por fuerza mayor, no hay sanción.",
    },
  ];
}

/** What the landing page needs to know about the round it describes. */
export type MentorshipLandingFacts = {
  /** "entre el 5 y el 20 de diciembre de 2026" */
  period: string;
  /** "8 de enero de 2027" */
  resultsOn: string;
  /** "2 personas" */
  places: string;
  /** "el primer festival Glitter del 2027" */
  festival: string;
};

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The landing page's copy. The round's dates, places and festival come in
 * from its row, so a new round needs no edit here.
 */
export function mentorshipLandingContent(facts: MentorshipLandingFacts) {
  return {
    hero: {
      title: MENTORSHIP_PROGRAM_NAME,
      lead: `¿Sos ilustrador o ilustradora pero aún no te animaste a feriar? Con este programa, Glitter te ayuda a aprender lo necesario para llegar de cero a tu primera feria con tutorías y un espacio de cortesía en ${facts.festival}.`,
      imageAlt:
        "Un perro con traje y sombrero mira sonriente a un cachorro sentado frente a una mesa con rejillas",
    },
    includes: {
      title: "Qué incluye",
      items: [
        {
          icon: "tutoring",
          title: "Un/a tutor/a para vos",
          text: "Un/a ilustrador/a con experiencia en Glitter te enseña a feriar: cómo hacer tu merch, armar tu espacio y vender. Las reuniones las coordinás con tu tutor/a.",
        },
        {
          icon: "space",
          title: "Un espacio en el festival",
          text: "Cuando tu tutor/a confirme que estás listo/a, Glitter te da un espacio en el festival, sin costo.",
        },
        {
          icon: "grids",
          title: "Tus rejillas",
          text: "Te regalamos las rejillas (cubos) para armar tu espacio.",
        },
      ],
    },
    eligibility: {
      title: "Quién puede postular",
      items: [
        {
          lead: "Sos ilustrador/a con una base sólida.",
          text: "Este programa no está orientado a enseñar ilustración, más bien a apoyar a ilustradores/as para iniciar en ferias.",
        },
        {
          lead: "Nunca feriaste.",
          text: "Ni en Glitter ni en ninguna otra feria.",
        },
        {
          lead: "Tenés 18 años o más",
          text: "el día que postulás.",
        },
        {
          lead: "Vivís en cualquier ciudad de Bolivia.",
          text: "Si vivís fuera de Santa Cruz de la Sierra, te comprometés a viajar por tu cuenta para participar presencialmente del festival.",
        },
      ],
    },
    selection: {
      title: "Cómo elegimos",
      lead: "Esto es lo que evaluamos en cada postulación:",
      criteria: [
        {
          title: "Tu base en ilustración",
          text: "Que tu portafolio muestre dominio del dibujo y un trabajo constante.",
        },
        {
          title: "Tu estilo",
          text: "Que tu obra tenga una identidad propia y reconocible.",
        },
        {
          title: "Potencial para feriar",
          text: "Que tu trabajo pueda convertirse en productos como stickers, prints o pines.",
        },
        {
          title: "Motivación y compromiso",
          text: "Por qué querés feriar y si podés sostener el programa de 2 a 4 meses.",
        },
      ],
      process: `En esta convocatoria elegimos a ${facts.places}. El equipo de Glitter revisa todas las postulaciones cuando cierra la convocatoria y entrevista a quienes preselecciona. El ${facts.resultsOn} avisamos el resultado por correo a todas las personas que postularon.`,
    },
    steps: {
      title: "Cómo funciona",
      items: [
        {
          title: "Postulás",
          text: `Completás el formulario ${facts.period}.`,
        },
        {
          title: `Elegimos a ${facts.places}`,
          text: `El ${facts.resultsOn} avisamos el resultado a todas las personas que postularon.`,
        },
        {
          title: "Trabajás con tu tutor/a",
          text: "Reuniones y tareas durante 2 a 4 meses.",
        },
        {
          title: "Tu tutor/a confirma tu espacio",
          text: "Si necesitás más tiempo, pasás al siguiente festival.",
        },
        {
          title: "Feriás en Glitter",
          text: "Con tu espacio y tus rejillas.",
        },
      ],
    },
    faq: {
      title: "Preguntas frecuentes",
      items: [
        {
          question: "¿Necesito una cuenta en Glitter para postular?",
          answer:
            "No. Para postular solo te pedimos tu correo. Si te seleccionamos, creás tu cuenta después.",
        },
        {
          question: "¿Puedo postular si ya ferié alguna vez?",
          answer:
            "No. El programa es para quienes nunca feriaron, ni en Glitter ni en ninguna otra feria.",
        },
        {
          question: "¿Qué cuenta como haber feriado?",
          answer:
            "Haber tenido un espacio, propio o compartido, para vender tu trabajo en una feria o festival. Vender por encargo o por redes no cuenta como feriar.",
        },
        {
          question: "¿Pueden postular otras categorías además de ilustración?",
          answer: "Por ahora la convocatoria es solo para ilustración.",
        },
        {
          question: "¿Puedo postular en dúo?",
          answer:
            "No. La postulación es individual y cada cupo es para una persona.",
        },
        {
          question: "¿Tiene algún costo?",
          answer:
            "No. La tutoría, el espacio en el festival y las rejillas no tienen costo. La producción de tu merch corre por tu cuenta. Si vivís fuera de Santa Cruz de la Sierra, también tu traslado y tu estadía.",
        },
        {
          question: "¿Cuánto cuesta producir el merch?",
          answer:
            "Depende de qué productos hagas y de cuántos. Con tu tutor/a armás un plan de producción que se ajuste a lo que podés invertir.",
        },
        {
          question: "¿Lo que vendo es mío?",
          answer:
            "Sí. Todo lo que vendés en el festival es para vos. Glitter no cobra comisión por tus ventas.",
        },
        {
          question: "¿Las tutorías son virtuales o presenciales?",
          answer:
            "Depende de tu tutor/a, que define la modalidad, la cantidad de reuniones y los horarios.",
        },
        {
          question: "¿En qué festival voy a feriar?",
          answer: `${capitalize(`en ${facts.festival}`)}, en Santa Cruz de la Sierra. Tu espacio se confirma cuando tu tutor/a considera que estás listo/a.`,
        },
        {
          question: "¿Si no quedo, puedo volver a postular?",
          answer:
            "Sí. Avisamos el resultado por correo a todas las personas que postulan, queden o no, y podés volver a postular en próximas convocatorias.",
        },
        {
          question: "¿Qué pasa si necesito más tiempo?",
          answer:
            "Si vas bien y solo necesitás más tiempo, tu participación pasa al siguiente festival.",
        },
      ],
    },
    closing: {
      lead: "El formulario toma unos 10 minutos. Tené a mano el enlace a tu portafolio.",
      closedLead:
        "Seguinos en Instagram para enterarte de la próxima convocatoria.",
    },
  } as const;
}
