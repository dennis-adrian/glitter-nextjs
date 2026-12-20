import { describe, expect, it } from "vitest";

import { getOrderPickupInfo } from "@/app/lib/orders/pickup";

// La Paz is UTC-4 all year.
const saturday = {
  startDate: new Date("2026-12-12T14:00:00Z"),
  endDate: new Date("2026-12-13T00:00:00Z"),
};
const sunday = {
  startDate: new Date("2026-12-13T14:00:00Z"),
  endDate: new Date("2026-12-13T23:00:00Z"),
};
const festival = {
  name: "Glitter Navidad",
  status: "active",
  locationLabel: "Galería del CBA",
  festivalDates: [sunday, saturday],
};

describe("getOrderPickupInfo", () => {
  it("lists every remaining day in order with its hours", () => {
    const info = getOrderPickupInfo(festival, new Date("2026-12-10T12:00:00Z"));

    expect(info?.festivalName).toBe("Glitter Navidad");
    expect(info?.locationLabel).toBe("Galería del CBA");
    expect(info?.schedule).toHaveLength(2);
    expect(info?.schedule[0]).toMatch(/^sábado, 12 de diciembre, de 10:00/);
    expect(info?.schedule[0]).toMatch(/a 8:00/);
    expect(info?.schedule[1]).toMatch(/^domingo, 13 de diciembre, de 10:00/);
  });

  it("drops days that already ended and keeps one in progress", () => {
    const info = getOrderPickupInfo(festival, new Date("2026-12-13T15:00:00Z"));

    expect(info?.schedule).toHaveLength(1);
    expect(info?.schedule[0]).toMatch(/^domingo/);
  });

  it("returns nothing once the festival is over", () => {
    expect(
      getOrderPickupInfo(festival, new Date("2026-12-14T12:00:00Z")),
    ).toBeNull();
  });

  it("returns nothing without an active festival", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(getOrderPickupInfo(null, now)).toBeNull();
    expect(
      getOrderPickupInfo({ ...festival, status: "published" }, now),
    ).toBeNull();
    expect(
      getOrderPickupInfo({ ...festival, festivalDates: [] }, now),
    ).toBeNull();
  });

  it("leaves the place out when the festival has none", () => {
    const info = getOrderPickupInfo(
      { ...festival, locationLabel: "  " },
      new Date("2026-12-10T12:00:00Z"),
    );
    expect(info?.locationLabel).toBeNull();
  });
});
