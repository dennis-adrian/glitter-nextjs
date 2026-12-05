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

export type MentorshipApplicationRepeatedEmailProps = {
  /** From the first application, the one that counts. */
  firstName: string;
  /** The day that first application was sent: "6 de diciembre de 2026". */
  appliedOn: string;
  /** "20 de diciembre de 2026". */
  closesOn: string;
};

/**
 * Sent when an address that already applied to a round applies again. The
 * form showed the usual "received" screen, so this is where the person learns
 * that the first application stands. Voseo (voseo.test.ts).
 */
export default function MentorshipApplicationRepeatedEmailTemplate({
  firstName,
  appliedOn,
  closesOn,
}: MentorshipApplicationRepeatedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>Cuenta la primera postulación que enviaste.</Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader />
          <Section style={styles.sectionWithBanner}>
            <Text
              style={{ ...styles.text, fontSize: "20px", fontWeight: "bold" }}
            >
              Ya teníamos tu postulación
            </Text>
            {/* A first name can be one long token; it still has to wrap. */}
            <Text style={{ ...styles.text, overflowWrap: "anywhere" }}>
              Hola, {firstName}. Recibimos otra postulación con este correo,
              pero se puede postular una sola vez por convocatoria.
            </Text>
            <Text style={styles.text}>
              Cuenta la primera que enviaste, el {appliedOn}. Te mandamos la
              copia de esas respuestas en el correo de confirmación de ese día.
            </Text>
            <Text style={styles.text}>
              Si necesitás corregir algo, respondé a este correo antes del{" "}
              {closesOn}.
            </Text>
          </Section>
          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

MentorshipApplicationRepeatedEmailTemplate.PreviewProps = {
  firstName: "Camila",
  appliedOn: "6 de diciembre de 2026",
  closesOn: "20 de diciembre de 2026",
} as MentorshipApplicationRepeatedEmailProps;
