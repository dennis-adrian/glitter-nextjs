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

  it("sends the customer to the merch stand while a festival is on", () => {
    const html = renderToStaticMarkup(
      OrderReadyForUserEmailTemplate({
        customerName: "Ana Ilustra",
        orderId: "42",
        orderUrl: "https://example.test/my_orders",
        pickup: {
          festivalName: "Glitter Navidad",
          locationLabel: "Galería del CBA",
          schedule: [
            "sábado, 12 de diciembre, de 10:00 a. m. a 8:00 p. m.",
            "domingo, 13 de diciembre, de 10:00 a. m. a 7:00 p. m.",
          ],
        },
      }),
    );

    expect(html).toContain("Glitter Merch");
    expect(html).toContain("Glitter Navidad");
    expect(html).toContain("en Galería del CBA");
    expect(html).toContain("sábado, 12 de diciembre");
    expect(html).toContain("domingo, 13 de diciembre");
    expect(html).not.toContain("Nos pondremos en contacto");
  });
});
