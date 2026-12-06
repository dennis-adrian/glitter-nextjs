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

export type MentorshipResultSelectedEmailProps = {
  firstName: string;
  /** The last day to confirm, from the round: "15 de enero de 2027". */
  confirmBy: string;
};

/**
 * The result for someone selected to the Programa de Apadrinamiento. They
 * confirm by replying: the account, the carnet and the tutor come with the
 * mentorship itself (docs/PRD-mentorship-program.md §7, phase 4), so this
 * email has no button and promises no page. Sent only by an admin's
 * "Enviar resultados", never by a status change. Voseo (voseo.test.ts).
 */
export default function MentorshipResultSelectedEmailTemplate({
  firstName,
  confirmBy,
}: MentorshipResultSelectedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>
        Elegimos tu postulación. Confirmá tu participación hasta el {confirmBy}.
      </Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader />
          <Section style={styles.sectionWithBanner}>
            <Text
              style={{ ...styles.text, fontSize: "20px", fontWeight: "bold" }}
            >
              ¡Quedaste en el programa!
            </Text>
            {/* A first name can be one long token; it still has to wrap. */}
            <Text style={{ ...styles.text, overflowWrap: "anywhere" }}>
              Hola, {firstName}. Elegimos tu postulación para el Programa de
              Apadrinamiento Glitter.
            </Text>
            <Text style={styles.text}>
              Para quedarte con tu cupo, confirmá tu participación hasta el{" "}
              {confirmBy}. Si no confirmás, le ofrecemos el cupo a la siguiente
              persona de la lista de espera.
            </Text>
            <Text style={{ ...styles.text, fontWeight: "bold" }}>
              Para confirmar, respondé a este correo.
            </Text>
            <Text style={styles.text}>
              Cuando confirmes, te escribimos para que crees tu cuenta en
              Glitter y nos pases tu número de carnet de identidad. Después te
              presentamos a tu tutor/a para coordinar la primera sesión.
            </Text>
          </Section>
          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

MentorshipResultSelectedEmailTemplate.PreviewProps = {
  firstName: "Camila",
  confirmBy: "15 de enero de 2027",
} as MentorshipResultSelectedEmailProps;
