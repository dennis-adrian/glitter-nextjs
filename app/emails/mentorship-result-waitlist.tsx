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
import {
  mentorshipWaitlistLine,
  mentorshipWaitlistOfferLine,
} from "@/app/lib/mentorship/result-email-content";

export type MentorshipResultWaitlistEmailProps = {
  firstName: string;
  /** How many places the round had. */
  places: number;
};

/**
 * The result for someone on the waiting list: they were not selected, and
 * they hear from Glitter again only if a place frees up. Sent only by an
 * admin's "Enviar resultados". Voseo (voseo.test.ts).
 */
export default function MentorshipResultWaitlistEmailTemplate({
  firstName,
  places,
}: MentorshipResultWaitlistEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>Si se libera un cupo, te escribimos a este correo.</Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader />
          <Section style={styles.sectionWithBanner}>
            <Text
              style={{ ...styles.text, fontSize: "20px", fontWeight: "bold" }}
            >
              Quedaste en la lista de espera
            </Text>
            {/* A first name can be one long token; it still has to wrap. */}
            <Text style={{ ...styles.text, overflowWrap: "anywhere" }}>
              Hola, {firstName}. {mentorshipWaitlistLine(places)}
            </Text>
            <Text style={styles.text}>
              {mentorshipWaitlistOfferLine(places)}
            </Text>
            <Text style={styles.text}>
              Si el cupo no se libera, podés volver a postular en la próxima
              convocatoria.
            </Text>
          </Section>
          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

MentorshipResultWaitlistEmailTemplate.PreviewProps = {
  firstName: "Camila",
  places: 1,
} as MentorshipResultWaitlistEmailProps;
