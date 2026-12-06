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
import { mentorshipNotSelectedLine } from "@/app/lib/mentorship/result-email-content";

export type MentorshipResultNotSelectedEmailProps = {
  firstName: string;
  /** How many places the round had. */
  places: number;
};

/**
 * The result for someone who was not selected. Kind and short: it thanks
 * them, says why in one line and invites them to the next round. Sent only
 * by an admin's "Enviar resultados". Voseo (voseo.test.ts).
 */
export default function MentorshipResultNotSelectedEmailTemplate({
  firstName,
  places,
}: MentorshipResultNotSelectedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>Gracias por postular y por mostrarnos tu trabajo.</Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader />
          <Section style={styles.sectionWithBanner}>
            <Text
              style={{ ...styles.text, fontSize: "20px", fontWeight: "bold" }}
            >
              Esta vez no quedaste
            </Text>
            {/* A first name can be one long token; it still has to wrap. */}
            <Text style={{ ...styles.text, overflowWrap: "anywhere" }}>
              Hola, {firstName}. Gracias por postular y por mostrarnos tu
              trabajo.
            </Text>
            <Text style={styles.text}>{mentorshipNotSelectedLine(places)}</Text>
            <Text style={styles.text}>
              Podés volver a postular en la próxima convocatoria. La anunciamos
              en nuestro Instagram.
            </Text>
          </Section>
          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

MentorshipResultNotSelectedEmailTemplate.PreviewProps = {
  firstName: "Camila",
  places: 1,
} as MentorshipResultNotSelectedEmailProps;
