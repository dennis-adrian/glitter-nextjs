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
import { formatDisplayDate } from "@/app/lib/formatters";
import { getUserName } from "@/app/lib/users/utils";

type ActivityAdminEnrollmentEmailProps = {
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
  /** "Variante 2 — …", only when the activity has more than one. */
  variantLabel?: string | null;
  /** What the activity asks participants to upload, if anything. */
  uploadTarget?: string | null;
  /** The upload deadline; the sender passes it only while it is ahead. */
  proofUploadLimitDate?: Date | null;
};

/** Sent to a participant whom staff enrolled in an activity. */
export default function ActivityAdminEnrollmentEmail({
  profile,
  festivalId,
  activityId,
  activityName,
  festivalName,
  festivalType = "glitter",
  variantLabel,
  uploadTarget,
  proofUploadLimitDate,
}: ActivityAdminEnrollmentEmailProps) {
  const userName = getUserName(profile);
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const activityUrl = `${baseUrl}/profiles/${profile.id}/festivals/${festivalId}/activity/${activityId}`;
  const showDeadline = Boolean(uploadTarget && proofUploadLimitDate);

  return (
    <Html>
      <Head />
      <Preview>Te inscribimos en {activityName}</Preview>
      <Body style={styles.main}>
        <Container style={styles.container}>
          <EmailHeader festivalType={festivalType} />
          <Section style={styles.sectionWithBanner}>
            <Text style={styles.text}>¡Hola {userName}!</Text>
            <Text style={styles.text}>
              El equipo de Glitter te inscribió en la actividad{" "}
              <strong>{activityName}</strong> del festival{" "}
              <strong>{festivalName}</strong>
              {variantLabel ? (
                <>
                  {" "}
                  (<strong>{variantLabel}</strong>)
                </>
              ) : null}
              .
            </Text>
            {showDeadline && (
              <Text style={styles.text}>
                Recordá subir {uploadTarget} antes del{" "}
                <strong>
                  {formatDisplayDate(new Date(proofUploadLimitDate!), {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </strong>
                .
              </Text>
            )}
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

ActivityAdminEnrollmentEmail.PreviewProps = {
  profile: { id: 1, displayName: "Pandora" },
  festivalId: 12,
  activityId: 34,
  activityName: "Cuponera de Descuentos",
  festivalName: "Glitter 10ma edición",
  festivalType: "glitter",
  variantLabel: "Variante 1",
  uploadTarget: "tu promoción",
  proofUploadLimitDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
} as ActivityAdminEnrollmentEmailProps;
