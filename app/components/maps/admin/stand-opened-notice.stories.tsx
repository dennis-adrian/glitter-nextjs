import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { StandOpenedNoticeDialog } from "@/app/components/maps/admin/stand-opened-notice";

/**
 * Offered after a stand save opened reservable stands: unticked, and only
 * sends once the admin ticks it, reviews who it reaches and confirms.
 */
const meta = {
  title: "Admin/Stand opened notice",
  component: StandOpenedNoticeDialog,
  parameters: { nextjs: { appDirectory: false } },
  args: {
    onClose: () => {},
    opening: {
      festivalId: 3,
      // Storybook's mocked actions never check it.
      receipt: "storybook",
      stands: [
        {
          id: 1,
          label: "A12",
          category: "illustration",
          triggers: ["enabled"],
        },
        {
          id: 2,
          label: "A13",
          category: "illustration",
          triggers: ["enabled"],
        },
        {
          id: 3,
          label: "E104",
          category: "entrepreneurship",
          triggers: ["category_changed"],
        },
      ],
    },
  },
} satisfies Meta<typeof StandOpenedNoticeDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Offered: Story = {};

/** Ticked: the counts, the repeat warning and the channels. */
export const Ticked: Story = {
  play: async () => {
    const body = within(document.body);
    await userEvent.click(
      await body.findByRole("checkbox", {
        name: "Avisar a los participantes que pueden reservarlo",
      }),
    );
    await expect(
      await body.findByRole("button", { name: "Avisar a 1.234 personas" }),
    ).toBeTruthy();
  },
};
