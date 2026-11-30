import { fn } from "storybook/test";

// Storybook-only: the stand-opened notice never reaches the database. A
// long festival-scale count, a recent send to warn about, and a long admin
// name the phone layout has to wrap.
export const fetchStandOpenedNoticePreview = fn(async () => ({
  success: true as const,
  preview: {
    kind: "ok" as const,
    categories: [
      { category: "illustration" as const, stands: 2, labels: ["A12", "A13"] },
      { category: "entrepreneurship" as const, stands: 1, labels: ["E104"] },
    ],
    audiences: {
      terms_accepted: { recipients: 1234, withPush: 310 },
      all_eligible: { recipients: 2875, withPush: 802 },
    },
    recent: [
      {
        campaignId: 9,
        trigger: "stand_opened" as const,
        createdAt: new Date(Date.now() - 10 * 60_000),
        sentByName: "María Fernanda de los Ángeles Gutiérrez Villarroel",
        categories: ["entrepreneurship" as const],
      },
    ],
    repeatWindowMinutes: 60,
    defaultChannels: { email: true, inApp: true, push: true },
  },
}));

export const sendStandOpenedNotice = fn(async () => ({
  success: true as const,
  alreadySent: false,
  recipients: 1234,
  emails: 1234,
  pushes: 310,
}));
