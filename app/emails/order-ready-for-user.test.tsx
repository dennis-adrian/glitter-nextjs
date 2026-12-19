import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import OrderReadyForUserEmailTemplate from "@/app/emails/order-ready-for-user";

describe("OrderReadyForUserEmailTemplate", () => {
  it("names the order and links to where it can be seen", () => {
    const orderUrl = "https://example.test/orders/42?token=abc";
    const html = renderToStaticMarkup(
      OrderReadyForUserEmailTemplate({
        customerName: "Ana Ilustra",
        orderId: "42",
        orderUrl,
      }),
    );

    expect(html).toContain("Ana Ilustra");
    expect(html).toContain("#42");
    expect(html).toContain("lista para");
    expect(html).toContain(orderUrl.replace("&", "&amp;"));
  });

  it("greets a customer without a name", () => {
    const html = renderToStaticMarkup(
      OrderReadyForUserEmailTemplate({
        customerName: "",
        orderId: "7",
        orderUrl: "https://example.test/my_orders",
      }),
    );

    expect(html).toContain("Cliente");
  });
});
