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

interface OrderReadyForUserEmailTemplateProps {
  customerName: string;
  orderId: string;
  /** Where the order can be seen: the guest link, or the account's orders. */
  orderUrl: string;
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
            <Text style={styles.text}>
              Tu orden <strong>#{props.orderId}</strong> ya está lista para
              entregar. Nos pondremos en contacto con vos para coordinar la
              entrega.
            </Text>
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
} as OrderReadyForUserEmailTemplateProps;
