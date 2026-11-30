import EmailFooter from "@/app/emails/email-footer";
import EmailHeader from "@/app/emails/email-header";
import * as styles from "@/app/emails/styles";
import type { FestivalBase } from "@/app/lib/festivals/definitions";
import { standOpenedSubject } from "@/app/lib/notifications/kinds/stand-opened";
import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "react-email";

export interface StandOpenedEmailProps {
  /** Greeting name; empty greets without one. */
  name: string;
  festival: Pick<FestivalBase, "id" | "name" | "festivalType">;
  /** "Emprendimiento": the category of the stand(s) just enabled. */
  categoryLabel: string;
  /** How many stands of that category the save opened. */
  stands: number;
  baseUrl: string;
  /** Where this participant stops receiving these announcements. */
  unsubscribeUrl?: string;
}

export { standOpenedSubject };

/**
 * The opt-in notice an admin sends while saving a stand change that opened a
 * reservable stand (`app/lib/festivals/festival-notice-delivery.ts`). Many
 * people get it for possibly one stand, so it never promises a place.
 */
export default function StandOpenedEmailTemplate({
  name,
  festival,
  categoryLabel,
  stands,
  baseUrl,
  unsubscribeUrl,
}: StandOpenedEmailProps) {
  const several = stands > 1;
  return (
    <Html>
      <Head />
      <Preview>
        {several
          ? `Nuevos espacios de ${categoryLabel} en ${festival.name}`
          : `Un nuevo espacio de ${categoryLabel} en ${festival.name}`}
      </Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader festivalType={festival.festivalType} />
          <Section style={styles.sectionWithBanner}>
            <Text style={styles.text}>
              {name ? `¡Hola, ${name}!` : "¡Hola!"}
            </Text>
            <Text style={styles.text}>
              {several
                ? "Se acaban de habilitar nuevos espacios de "
                : "Se acaba de habilitar un nuevo espacio de "}
              <strong>{categoryLabel}</strong> en{" "}
              <strong>{festival.name}</strong>.
            </Text>
            <Text style={styles.text}>
              Si todavía no reservaste, entrá a ver si sigue libre. Avisamos a
              varias personas a la vez y el espacio se asigna a quien reserve
              primero, así que puede que ya no esté disponible cuando entres.
            </Text>
            <Text style={styles.text}>
              Si tenés dudas o problemas con la reserva, comunicate con nosotros
              al correo{" "}
              <Link
                href="mailto:soporte@productoraglitter.com"
                style={{
                  color: "#15c",
                  textDecoration: "underline",
                }}
              >
                soporte@productoraglitter.com
              </Link>{" "}
              para que podamos ayudarte.
            </Text>
            <Button
              href={`${baseUrl}/festivals/${festival.id}/terms`}
              style={styles.button}
            >
              Ver espacios
            </Button>
          </Section>
        </Container>
        <EmailFooter unsubscribeUrl={unsubscribeUrl} />
      </Body>
    </Html>
  );
}

StandOpenedEmailTemplate.PreviewProps = {
  name: "John Doe",
  festival: {
    id: 11,
    name: "Glitter 10ma edición",
    festivalType: "glitter",
  },
  categoryLabel: "Emprendimiento",
  stands: 1,
  baseUrl: "http://localhost:3000",
  unsubscribeUrl: "http://localhost:3000/email/unsubscribe?token=preview",
} as StandOpenedEmailProps;
