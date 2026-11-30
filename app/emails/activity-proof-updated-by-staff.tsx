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
import * as styles from "@/app/emails/styles";
import EmailHeader from "@/app/emails/email-header";
import EmailFooter from "@/app/emails/email-footer";
import { FestivalBase } from "@/app/lib/festivals/definitions";
import { getUserName } from "@/app/lib/users/utils";

type ActivityProofUpdatedByStaffEmailProps = {
  profile: {
    id: number;
    displayName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  };
  festivalId: number;
  activityId: number;
  activityName: string;
  festivalName: string;
  festivalType?: FestivalBase["festivalType"];
  /** "added" when the participant had none of this proof before. */
  change: "added" | "updated";
  materialLabel: string;
  materialArticle: "el" | "la";
  materialPastParticiple: "aprobado" | "aprobada";
  /** The promotion text as saved, for text proofs. */
  promo?: {
    highlight?: string | null;
    description: string;
    conditions?: string | null;
  } | null;
  /** How many images were added, for image proofs. */
  imageCount?: number;
};

/**
 * Sent, when staff choose to, after staff added or edited a participant's
 * proof on their behalf.
 */
export default function ActivityProofUpdatedByStaffEmail({
  profile,
  festivalId,
  activityId,
  activityName,
  festivalName,
  festivalType = "glitter",
  change,
  materialLabel,
  materialArticle,
  materialPastParticiple,
  promo,
  imageCount = 0,
}: ActivityProofUpdatedByStaffEmailProps) {
  const userName = getUserName(profile);
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const activityUrl = `${baseUrl}/profiles/${profile.id}/festivals/${festivalId}/activity/${activityId}`;
  const verb = change === "added" ? "agregó" : "actualizó";

  return (
    <Html>
      <Head />
      <Preview>
        El equipo {verb} tu {materialLabel} de {activityName}
      </Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader festivalType={festivalType} />
          <Section style={styles.sectionWithBanner}>
            <Text style={styles.text}>¡Hola {userName}!</Text>
            <Text style={styles.text}>
              El equipo de Glitter {verb} tu {materialLabel} para la actividad{" "}
              <strong>{activityName}</strong> del festival{" "}
              <strong>{festivalName}</strong> y{" "}
              {materialArticle === "la" ? "la" : "lo"} guardó como{" "}
              {materialPastParticiple}.
            </Text>
            {promo && (
              <Text style={styles.standoutText}>
                {promo.highlight ? (
                  <>
                    <strong>{promo.highlight}</strong>{" "}
                  </>
                ) : null}
                {promo.description}
                {promo.conditions ? (
                  <>
                    <br />
                    {promo.conditions}
                  </>
                ) : null}
              </Text>
            )}
            {imageCount > 0 && (
              <Text style={styles.text}>
                {imageCount === 1
                  ? "Se agregó 1 imagen."
                  : `Se agregaron ${imageCount} imágenes.`}
              </Text>
            )}
            <Text style={styles.text}>
              Si ves algo que no corresponde, respondé este correo.
            </Text>
            <Button href={activityUrl} style={styles.buttonWithBanner}>
              Ver la actividad
            </Button>
          </Section>
        </Container>
        <EmailFooter />
      </Body>
    </Html>
  );
}

ActivityProofUpdatedByStaffEmail.PreviewProps = {
  profile: { id: 1, displayName: "Pandora" },
  festivalId: 12,
  activityId: 34,
  activityName: "Cuponera de Descuentos",
  festivalName: "Glitter 10ma edición",
  festivalType: "glitter",
  change: "updated",
  materialLabel: "promoción",
  materialArticle: "la",
  materialPastParticiple: "aprobada",
  promo: {
    highlight: "2x1",
    description: "en stickers y llaveros",
    conditions: "hasta agotar stock",
  },
} as ActivityProofUpdatedByStaffEmailProps;
