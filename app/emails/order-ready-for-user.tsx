import EmailFooter from "@/app/emails/email-footer";
import EmailHeader from "@/app/emails/email-header";
import * as styles from "@/app/emails/styles";
import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Preview,
  Section,
  Text,
} from "react-email";

import type { OrderPickupInfo } from "@/app/lib/orders/pickup";

interface OrderReadyForUserEmailTemplateProps {
  customerName: string;
  orderId: string;
  /** Where the order can be seen: the guest link, or the account's orders. */
  orderUrl: string;
  /** Set while a festival is on: the order is collected at the merch stand. */
  pickup?: OrderPickupInfo | null;
}

export default function OrderReadyForUserEmailTemplate(
  props: OrderReadyForUserEmailTemplateProps,
) {
  const userName = props.customerName || "Cliente";

  return (
    <Html>
      <Head />
      <Preview>Tu orden #{props.orderId} está lista para entregar</Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader />
          <Section style={styles.sectionWithBanner}>
            <Text style={styles.text}>¡Hola {userName}!</Text>
            {props.pickup ? (
              <>
                <Text style={styles.text}>
                  Tu orden <strong>#{props.orderId}</strong> ya está lista.
                  Podés retirarla en el stand de <strong>Glitter Merch</strong>{" "}
                  durante el festival{" "}
                  <strong>{props.pickup.festivalName}</strong>
                  {props.pickup.locationLabel
                    ? `, en ${props.pickup.locationLabel}`
                    : ""}
                  .
                </Text>
                <Text style={styles.text}>
                  <strong>Fechas y horarios:</strong>
                </Text>
                {props.pickup.schedule.map((line) => (
                  <Text key={line} style={styles.text}>
                    • {line}
                  </Text>
                ))}
              </>
            ) : (
              <Text style={styles.text}>
                Tu orden <strong>#{props.orderId}</strong> ya está lista para
                entregar. Nos pondremos en contacto con vos para coordinar la
                entrega.
              </Text>
            )}
            <Text style={styles.text}>
              Podés ver el detalle de tu orden haciendo clic en el botón.
            </Text>
            <Button href={props.orderUrl} style={styles.button}>
              Ver mi orden
            </Button>
          </Section>
        </Container>
        <EmailFooter />
      </Body>
    </Html>
  );
}

OrderReadyForUserEmailTemplate.PreviewProps = {
  customerName: "Jane Doe",
  orderId: "42",
  orderUrl: "http://localhost:3000/my_orders",
  pickup: {
    festivalName: "Glitter Navidad",
    locationLabel: "Galería del CBA",
    schedule: [
      "sábado, 12 de diciembre, de 10:00 a. m. a 8:00 p. m.",
      "domingo, 13 de diciembre, de 10:00 a. m. a 7:00 p. m.",
    ],
  },
} as OrderReadyForUserEmailTemplateProps;
