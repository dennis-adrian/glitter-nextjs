import {
  Body,
  Container,
  Head,
  Html,
  Preview,
  Section,
  Text,
} from "react-email";

import EmailFooter from "@/app/emails/email-footer";
import EmailHeader from "@/app/emails/email-header";
import * as styles from "@/app/emails/styles";

export type MentorshipApplicationReceivedEmailProps = {
  firstName: string;
  /** "20 de diciembre de 2026". */
  closesOn: string;
  /** "8 de enero de 2027". */
  resultsOn: string;
  /** The copy of the answers, in the form's order. */
  answers: { label: string; value: string }[];
  /** The bases the applicant accepted: "2026-12-v1". */
  termsVersion: string;
};

const answerLabel = {
  ...styles.text,
  fontSize: "13px",
  lineHeight: "18px",
  fontWeight: "bold",
  margin: "0",
};

const answerValue = {
  ...styles.text,
  margin: "0",
  overflowWrap: "anywhere" as const,
  whiteSpace: "pre-line" as const,
};

/**
 * Sent once, to a new applicant of the Programa de Apadrinamiento. It
 * confirms receipt only: nothing here may read as being selected. Voseo, like
 * every participant and visitor email (voseo.test.ts).
 */
export default function MentorshipApplicationReceivedEmailTemplate({
  firstName,
  closesOn,
  resultsOn,
  answers,
  termsVersion,
}: MentorshipApplicationReceivedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>
        Recibimos tu postulación. El {resultsOn} te avisamos el resultado.
      </Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader />
          <Section style={styles.sectionWithBanner}>
            <Text
              style={{ ...styles.text, fontSize: "20px", fontWeight: "bold" }}
            >
              Recibimos tu postulación
            </Text>
            {/* A first name can be one long token; it still has to wrap. */}
            <Text style={{ ...styles.text, overflowWrap: "anywhere" }}>
              Hola, {firstName}. Gracias por postular al Programa de
              Apadrinamiento Glitter.
            </Text>
            <Text style={styles.text}>
              La convocatoria cierra el {closesOn}. Después revisamos todas las
              postulaciones y el {resultsOn} te avisamos el resultado a este
              correo, quedes o no.
            </Text>

            <Text
              style={{
                ...styles.text,
                fontSize: "16px",
                fontWeight: "bold",
                margin: "20px 0 8px 0",
              }}
            >
              Tus respuestas
            </Text>
            <Section style={{ borderTop: "1px solid #dedede" }}>
              {answers.map((answer) => (
                <Section
                  key={answer.label}
                  style={{
                    padding: "10px 0",
                    borderBottom: "1px solid #dedede",
                  }}
                >
                  <Text style={answerLabel}>{answer.label}</Text>
                  <Text style={answerValue}>{answer.value}</Text>
                </Section>
              ))}
            </Section>

            <Text style={{ ...styles.text, marginTop: "16px" }}>
              También aceptaste las bases de la convocatoria (versión{" "}
              {termsVersion}).
            </Text>
          </Section>
          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

MentorshipApplicationReceivedEmailTemplate.PreviewProps = {
  firstName: "Camila",
  closesOn: "20 de diciembre de 2026",
  resultsOn: "8 de enero de 2027",
  answers: [
    { label: "Nombre completo", value: "Camila Rojas Vaca" },
    { label: "Nombre artístico", value: "Cami Dibuja" },
    { label: "Celular", value: "+591 70000000" },
    { label: "Fecha de nacimiento", value: "14 de marzo de 2003" },
    { label: "Departamento y ciudad", value: "Cochabamba, Cochabamba" },
    { label: "Portafolio", value: "instagram.com/camidibuja" },
    {
      label: "Qué dibujás",
      value:
        "Ilustración digital de animales y plantas de Bolivia, con colores planos.",
    },
    {
      label: "Qué te gustaría vender",
      value: "Stickers, prints A5 y llaveros.",
    },
    {
      label: "Por qué querés participar",
      value:
        "Nunca me animé a feriar porque no sé cuánto producir ni cómo armar un stand.",
    },
    {
      label: "Ya vendiste tu trabajo",
      value: "Algunos encargos por Instagram.",
    },
    { label: "Horas por semana", value: "De 4 a 6" },
    { label: "Monto para tu primer merch", value: "Todavía no" },
    { label: "Cómo te enteraste", value: "Instagram de Glitter" },
  ],
  termsVersion: "2026-12-v1",
} as MentorshipApplicationReceivedEmailProps;
