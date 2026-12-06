import { describe, expect, it } from "vitest";

import { MENTORSHIP_APPLICATION_STATUSES } from "@/app/lib/mentorship/admin-definitions";
import {
  decideMentorshipStatusChange,
  isMentorshipConfirmByPast,
  MENTORSHIP_RESULT_CLAIM_STALE_MS,
  MENTORSHIP_RESULT_RETRY_WINDOW_MS,
  MENTORSHIP_REVIEW_COPY,
  mentorshipCallEditWarnings,
  mentorshipCallInputSchema,
  mentorshipCallInstants,
  mentorshipClosingInstant,
  mentorshipLaPazDay,
  mentorshipNoteInputSchema,
  mentorshipOpeningInstant,
  mentorshipResultSendInputSchema,
  MENTORSHIP_NOTE_MAX_LENGTH,
  MENTORSHIP_RESULT_SEND_BATCH,
  planMentorshipResultEmail,
  resultEmailKindFor,
} from "@/app/lib/mentorship/review";

const NOW = new Date("2027-01-08T15:00:00.000Z");
const minutesAgo = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000);

describe("decideMentorshipStatusChange", () => {
  const base = {
    from: "pending",
    expectedFrom: "pending",
    acceptedOthers: 0,
    places: 1,
    told: [],
    confirmedWarnings: null,
  } as const;

  it("lets every status follow every other", () => {
    for (const from of MENTORSHIP_APPLICATION_STATUSES) {
      for (const to of MENTORSHIP_APPLICATION_STATUSES) {
        if (from === to) continue;
        expect(
          decideMentorshipStatusChange({
            ...base,
            from,
            expectedFrom: from,
            to,
            places: 5,
          }),
        ).toEqual({ outcome: "apply" });
      }
    }
  });

  it("refuses a change to the status it already has", () => {
    expect(decideMentorshipStatusChange({ ...base, to: "pending" })).toEqual({
      outcome: "refuse",
      message: MENTORSHIP_REVIEW_COPY.sameStatus,
    });
  });

  it("refuses a change made from a screen that shows an older status", () => {
    expect(
      decideMentorshipStatusChange({
        ...base,
        from: "rejected",
        expectedFrom: "pending",
        to: "accepted",
        confirmedWarnings: [],
      }),
    ).toEqual({
      outcome: "refuse",
      message: MENTORSHIP_REVIEW_COPY.staleStatus,
    });
  });

  it("accepts while the round has a place left", () => {
    expect(
      decideMentorshipStatusChange({
        ...base,
        to: "accepted",
        places: 2,
        acceptedOthers: 1,
      }),
    ).toEqual({ outcome: "apply" });
  });

  it("asks before accepting more applications than the round has places", () => {
    const decision = decideMentorshipStatusChange({
      ...base,
      to: "accepted",
      places: 1,
      acceptedOthers: 1,
    });
    expect(decision).toEqual({
      outcome: "confirm",
      warnings: [
        "La convocatoria tiene 1 cupo y ya hay 1 postulación aceptada. Con esta serían 2.",
      ],
    });
  });

  it("names the places in the plural", () => {
    const decision = decideMentorshipStatusChange({
      ...base,
      to: "accepted",
      places: 2,
      acceptedOthers: 3,
    });
    expect(decision).toMatchObject({
      warnings: [
        "La convocatoria tiene 2 cupos y ya hay 3 postulaciones aceptadas. Con esta serían 4.",
      ],
    });
  });

  const OVER_ONE =
    "La convocatoria tiene 1 cupo y ya hay 1 postulación aceptada. Con esta serían 2.";

  it("saves over the places once that warning is confirmed", () => {
    expect(
      decideMentorshipStatusChange({
        ...base,
        to: "accepted",
        acceptedOthers: 1,
        confirmedWarnings: [OVER_ONE],
      }),
    ).toEqual({ outcome: "apply" });
  });

  it("asks again when the warnings are no longer the ones confirmed", () => {
    // Another application was accepted while the dialog was open.
    const decision = decideMentorshipStatusChange({
      ...base,
      to: "accepted",
      acceptedOthers: 2,
      confirmedWarnings: [OVER_ONE],
    });
    expect(decision).toEqual({
      outcome: "confirm",
      warnings: [
        "La convocatoria tiene 1 cupo y ya hay 2 postulaciones aceptadas. Con esta serían 3.",
      ],
    });
  });

  it("does not take one confirmed warning for two", () => {
    expect(
      decideMentorshipStatusChange({
        ...base,
        from: "rejected",
        expectedFrom: "rejected",
        to: "accepted",
        acceptedOthers: 1,
        told: ["rejected"],
        confirmedWarnings: [OVER_ONE],
      }).outcome,
    ).toBe("confirm");
  });

  it("does not count the places for any other status", () => {
    expect(
      decideMentorshipStatusChange({
        ...base,
        to: "waitlist",
        acceptedOthers: 4,
      }),
    ).toEqual({ outcome: "apply" });
  });

  it("asks before moving someone who was already sent a different result", () => {
    const decision = decideMentorshipStatusChange({
      ...base,
      from: "accepted",
      expectedFrom: "accepted",
      to: "rejected",
      told: ["accepted"],
    });
    expect(decision.outcome).toBe("confirm");
    expect(decision).toMatchObject({
      warnings: [expect.stringContaining("«Quedaste en el programa»")],
    });
    expect(decision).toMatchObject({
      warnings: [expect.stringContaining("no se le envía otro correo")],
    });
  });

  it("says the selected email is still to be sent to someone off the waiting list", () => {
    const decision = decideMentorshipStatusChange({
      ...base,
      from: "waitlist",
      expectedFrom: "waitlist",
      to: "accepted",
      told: ["waitlist"],
    });
    expect(decision).toMatchObject({
      outcome: "confirm",
      warnings: [expect.stringContaining("sale cuando lo envíes")],
    });
    // Sending it has a condition of its own, said here too.
    expect(decision).toMatchObject({
      warnings: [
        expect.stringContaining(
          "necesita una fecha límite para confirmar que no haya pasado",
        ),
      ],
    });
  });

  it("promises no selected email to someone who already has it", () => {
    // Waiting list, then a place and its email, then moved away and back.
    expect(
      decideMentorshipStatusChange({
        ...base,
        from: "rejected",
        expectedFrom: "rejected",
        to: "accepted",
        places: 2,
        told: ["waitlist", "accepted"],
      }),
    ).toEqual({ outcome: "apply" });
  });

  it("says an unconfirmed send as that, and promises no follow-up over it", () => {
    const decision = decideMentorshipStatusChange({
      ...base,
      from: "waitlist",
      expectedFrom: "waitlist",
      to: "accepted",
      places: 2,
      told: [],
      unconfirmed: ["waitlist"],
    });
    expect(decision).toEqual({
      outcome: "confirm",
      warnings: [
        "El envío del correo «Lista de espera» a esta persona quedó sin confirmar: puede haberle llegado. Hasta que se resuelva en «Correos de resultado», no se le envía ningún otro.",
      ],
    });

    // Waiting list confirmed, but a selected send hangs: no promise either.
    const blocked = decideMentorshipStatusChange({
      ...base,
      from: "waitlist",
      expectedFrom: "waitlist",
      to: "accepted",
      places: 2,
      told: ["waitlist"],
      unconfirmed: ["accepted"],
    });
    expect(
      blocked.outcome === "confirm" ? blocked.warnings.join(" ") : "",
    ).not.toContain("sale cuando lo envíes");
  });

  it("does not ask when the status goes back to the result already sent", () => {
    expect(
      decideMentorshipStatusChange({
        ...base,
        from: "pending",
        to: "rejected",
        told: ["rejected"],
      }),
    ).toEqual({ outcome: "apply" });
  });

  it("asks before moving a selectee back to the waiting list they came off", () => {
    // Waiting list, then a place and its email: the last thing they read
    // offered them a place, whatever the older email said.
    const decision = decideMentorshipStatusChange({
      ...base,
      from: "accepted",
      expectedFrom: "accepted",
      to: "waitlist",
      told: ["waitlist", "accepted"],
      latestTold: "accepted",
    });
    expect(decision).toMatchObject({
      outcome: "confirm",
      warnings: [expect.stringContaining("«Quedaste en el programa»")],
    });
    expect(
      decision.outcome === "confirm" ? decision.warnings.join(" ") : "",
    ).toContain("no se le envía otro correo");

    // The destination is what the last email said: nothing to ask.
    expect(
      decideMentorshipStatusChange({
        ...base,
        from: "pending",
        to: "accepted",
        places: 2,
        told: ["waitlist", "accepted"],
        latestTold: "accepted",
      }),
    ).toEqual({ outcome: "apply" });
  });

  it("refuses while a result email is leaving for that person, confirmed or not", () => {
    const change = {
      ...base,
      from: "accepted",
      expectedFrom: "accepted",
      to: "rejected",
      unconfirmed: ["accepted"],
      sending: true,
    } as const;
    const refusal = {
      outcome: "refuse",
      message: MENTORSHIP_REVIEW_COPY.statusWhileSending,
    };
    expect(decideMentorshipStatusChange(change)).toEqual(refusal);

    // The warnings a send that hung would earn do not unlock it.
    const hung = decideMentorshipStatusChange({ ...change, sending: false });
    expect(hung.outcome).toBe("confirm");
    expect(
      decideMentorshipStatusChange({
        ...change,
        confirmedWarnings: hung.outcome === "confirm" ? hung.warnings : [],
      }),
    ).toEqual(refusal);
    // Once the send is over, the confirmation is what it always was.
    expect(
      decideMentorshipStatusChange({
        ...change,
        sending: false,
        confirmedWarnings: hung.outcome === "confirm" ? hung.warnings : [],
      }),
    ).toEqual({ outcome: "apply" });
  });

  it("gives every warning at once", () => {
    const decision = decideMentorshipStatusChange({
      ...base,
      from: "rejected",
      expectedFrom: "rejected",
      to: "accepted",
      acceptedOthers: 1,
      told: ["rejected"],
    });
    expect(decision).toMatchObject({ outcome: "confirm" });
    expect(
      decision.outcome === "confirm" ? decision.warnings : [],
    ).toHaveLength(2);
  });
});

describe("resultEmailKindFor", () => {
  it("gives one email per decision and none while undecided", () => {
    expect(resultEmailKindFor("accepted")).toBe("accepted");
    expect(resultEmailKindFor("waitlist")).toBe("waitlist");
    expect(resultEmailKindFor("rejected")).toBe("rejected");
    expect(resultEmailKindFor("pending")).toBeNull();
    expect(resultEmailKindFor("shortlisted")).toBeNull();
  });
});

describe("planMentorshipResultEmail", () => {
  const sent = (kind: "accepted" | "waitlist" | "rejected", minutes = 60) => ({
    kind,
    claimedAt: minutesAgo(minutes),
    sentAt: minutesAgo(minutes),
  });
  const claimed = (
    kind: "accepted" | "waitlist" | "rejected",
    minutes: number,
  ) => ({ kind, claimedAt: minutesAgo(minutes), sentAt: null });

  it("owes each decided application the email of its status", () => {
    for (const status of ["accepted", "waitlist", "rejected"] as const) {
      expect(planMentorshipResultEmail(status, [], NOW)).toEqual({
        group: "send",
        kind: status,
        after: null,
      });
    }
  });

  it("never emails an application that is still pending or shortlisted", () => {
    expect(planMentorshipResultEmail("pending", [], NOW)).toEqual({
      group: "undecided",
    });
    expect(planMentorshipResultEmail("shortlisted", [], NOW)).toEqual({
      group: "undecided",
    });
  });

  it("does not send the same result twice", () => {
    const record = sent("rejected");
    expect(planMentorshipResultEmail("rejected", [record], NOW)).toEqual({
      group: "sent",
      kind: "rejected",
      sentAt: record.sentAt,
    });
  });

  it("sends the selected email to someone who was on the waiting list", () => {
    expect(
      planMentorshipResultEmail("accepted", [sent("waitlist")], NOW),
    ).toEqual({ group: "send", kind: "accepted", after: "waitlist" });
  });

  it("leaves every other change after a result to a person", () => {
    const cases = [
      ["rejected", "accepted"],
      ["waitlist", "accepted"],
      ["accepted", "rejected"],
      ["waitlist", "rejected"],
      ["rejected", "waitlist"],
    ] as const;
    for (const [status, told] of cases) {
      expect(
        planMentorshipResultEmail(status, [sent(told)], NOW),
      ).toMatchObject({ group: "changed", told });
    }
  });

  it("goes by the last result sent, not by an older one of the same status", () => {
    // Waiting list, then a place and its email, then back to the list.
    const records = [sent("waitlist", 120), sent("accepted", 60)];
    expect(planMentorshipResultEmail("waitlist", records, NOW)).toEqual({
      group: "changed",
      told: "accepted",
      toldAt: records[1]!.sentAt,
    });
    // The older email still keeps the same result from going out twice.
    expect(planMentorshipResultEmail("waitlist", records, NOW).group).not.toBe(
      "send",
    );
    // Standing where the last email left them, they have their result.
    expect(planMentorshipResultEmail("accepted", records, NOW)).toEqual({
      group: "sent",
      kind: "accepted",
      sentAt: records[1]!.sentAt,
    });
  });

  it("surfaces someone told a result who is undecided again", () => {
    expect(
      planMentorshipResultEmail("pending", [sent("rejected")], NOW),
    ).toMatchObject({ group: "changed", told: "rejected" });
  });

  it("waits for a send another request is making", () => {
    expect(
      planMentorshipResultEmail("accepted", [claimed("accepted", 1)], NOW),
    ).toEqual({ group: "sending", kind: "accepted" });
  });

  it("retakes a claim that outlived its send", () => {
    const stale = MENTORSHIP_RESULT_CLAIM_STALE_MS / 60_000 + 1;
    expect(
      planMentorshipResultEmail("accepted", [claimed("accepted", stale)], NOW),
    ).toEqual({ group: "send", kind: "accepted", after: null });
  });

  it("retries an unfinished send as the same email while Resend remembers it", () => {
    const hours = MENTORSHIP_RESULT_RETRY_WINDOW_MS / 3_600_000;
    expect(
      planMentorshipResultEmail(
        "accepted",
        [claimed("accepted", (hours - 1) * 60)],
        NOW,
      ),
    ).toEqual({ group: "send", kind: "accepted", after: null });
  });

  it("leaves an unfinished send to a person once it cannot be retried safely", () => {
    const hours = MENTORSHIP_RESULT_RETRY_WINDOW_MS / 3_600_000;
    const claim = claimed("accepted", (hours + 1) * 60);
    expect(planMentorshipResultEmail("accepted", [claim], NOW)).toEqual({
      group: "unresolved",
      kind: "accepted",
      claimedAt: claim.claimedAt,
      confirmBy: null,
    });
  });

  it("counts the retry window from the first attempt, however recent the last", () => {
    const hours = MENTORSHIP_RESULT_RETRY_WINDOW_MS / 3_600_000;
    // Tried again an hour ago; first tried before Resend's memory ends.
    const retried = {
      ...claimed("rejected", 60),
      firstAttemptAt: minutesAgo((hours + 1) * 60),
    };
    expect(planMentorshipResultEmail("rejected", [retried], NOW)).toMatchObject(
      { group: "unresolved", kind: "rejected" },
    );
    expect(
      planMentorshipResultEmail(
        "rejected",
        [{ ...retried, firstAttemptAt: minutesAgo((hours - 1) * 60) }],
        NOW,
      ),
    ).toMatchObject({ group: "send", kind: "rejected" });
  });

  it("does not retry an email that would now say something else", () => {
    const round = { places: 1, confirmBy: "2027-01-22" };
    const selected = {
      ...claimed("accepted", 30),
      places: 1,
      confirmBy: "2027-01-15",
    };
    expect(
      planMentorshipResultEmail("accepted", [selected], NOW, round),
    ).toEqual({
      group: "unresolved",
      kind: "accepted",
      claimedAt: selected.claimedAt,
      // What the first attempt told the person.
      confirmBy: "2027-01-15",
    });
    expect(
      planMentorshipResultEmail("accepted", [selected], NOW, {
        places: 3,
        confirmBy: "2027-01-15",
      }),
    ).toMatchObject({ group: "send" });

    const notSelected = {
      ...claimed("rejected", 30),
      places: 1,
      confirmBy: null,
    };
    expect(
      planMentorshipResultEmail("rejected", [notSelected], NOW, {
        places: 2,
        confirmBy: null,
      }),
    ).toMatchObject({ group: "unresolved", kind: "rejected" });
    expect(
      planMentorshipResultEmail("rejected", [notSelected], NOW, round),
    ).toMatchObject({ group: "send" });
  });

  it("sends nothing else while another result is in flight", () => {
    // The status moved while the first email was leaving.
    expect(
      planMentorshipResultEmail("rejected", [claimed("accepted", 1)], NOW),
    ).toEqual({ group: "sending", kind: "accepted" });
    expect(
      planMentorshipResultEmail("accepted", [claimed("waitlist", 1)], NOW),
    ).toEqual({ group: "sending", kind: "waitlist" });
    expect(
      planMentorshipResultEmail("pending", [claimed("rejected", 1)], NOW),
    ).toEqual({ group: "sending", kind: "rejected" });
  });

  it("never retries an unfinished send of another result: a person settles it", () => {
    const claim = claimed("accepted", 30);
    expect(planMentorshipResultEmail("rejected", [claim], NOW)).toEqual({
      group: "unresolved",
      kind: "accepted",
      claimedAt: claim.claimedAt,
      confirmBy: null,
    });
  });

  it("leaves a selected email whose deadline has passed to a person", () => {
    const claim = {
      ...claimed("accepted", 30),
      places: 1,
      confirmBy: "2027-01-05",
    };
    expect(
      planMentorshipResultEmail("accepted", [claim], NOW, {
        places: 1,
        confirmBy: "2027-01-05",
      }),
    ).toMatchObject({ group: "unresolved", kind: "accepted" });
    // On the deadline day itself it is still retried.
    expect(
      planMentorshipResultEmail(
        "accepted",
        [{ ...claim, confirmBy: "2027-01-08" }],
        NOW,
        {
          places: 1,
          confirmBy: "2027-01-08",
        },
      ),
    ).toMatchObject({ group: "send", kind: "accepted" });
  });

  it("does not retry a stored attempt that kept no words to compare", () => {
    // A row written before the words were kept.
    const legacy = {
      ...claimed("rejected", 30),
      places: null,
      confirmBy: null,
    };
    expect(
      planMentorshipResultEmail("rejected", [legacy], NOW, {
        places: 1,
        confirmBy: null,
      }),
    ).toMatchObject({ group: "unresolved", kind: "rejected" });
  });

  it("still follows a sent waiting-list email with the selected one", () => {
    expect(
      planMentorshipResultEmail(
        "accepted",
        [sent("waitlist"), claimed("accepted", 30)],
        NOW,
      ),
    ).toEqual({ group: "send", kind: "accepted", after: "waitlist" });
  });
});

describe("mentorshipCallInputSchema", () => {
  const valid = {
    title: "  Programa de Apadrinamiento 2028  ",
    places: "2",
    opensOn: "2027-12-05",
    closesOn: "2027-12-20",
    resultsOn: "2028-01-08",
    confirmBy: "",
    targetFestivalId: "",
  };

  it("reads the form's strings", () => {
    expect(mentorshipCallInputSchema.parse(valid)).toEqual({
      title: "Programa de Apadrinamiento 2028",
      places: 2,
      opensOn: "2027-12-05",
      closesOn: "2027-12-20",
      resultsOn: "2028-01-08",
      confirmBy: null,
      targetFestivalId: null,
      confirmedWarnings: null,
    });
  });

  it("keeps the deadline and the festival when given", () => {
    expect(
      mentorshipCallInputSchema.parse({
        ...valid,
        callId: 3,
        confirmBy: "2028-01-15",
        targetFestivalId: "12",
      }),
    ).toMatchObject({
      callId: 3,
      confirmBy: "2028-01-15",
      targetFestivalId: 12,
    });
  });

  const messageFor = (overrides: Record<string, unknown>) =>
    mentorshipCallInputSchema.safeParse({ ...valid, ...overrides }).error
      ?.issues[0]?.message;

  it("refuses a close before the opening", () => {
    expect(messageFor({ closesOn: "2027-12-04" })).toBe(
      "El cierre no puede ser anterior a la apertura.",
    );
  });

  it("accepts a round that opens and closes the same day", () => {
    expect(
      mentorshipCallInputSchema.safeParse({ ...valid, closesOn: "2027-12-05" })
        .success,
    ).toBe(true);
  });

  it("refuses no places, and places that are not a whole number", () => {
    expect(messageFor({ places: "0" })).toBe(
      "Tiene que haber al menos 1 cupo.",
    );
    expect(messageFor({ places: "-1" })).toBe(
      "Tiene que haber al menos 1 cupo.",
    );
    expect(messageFor({ places: "1.5" })).toBe("Indicá un número entero.");
    expect(messageFor({ places: "" })).toBe("Tiene que haber al menos 1 cupo.");
  });

  it("refuses results on or before the closing day", () => {
    expect(messageFor({ resultsOn: "2027-12-20" })).toBe(
      "Los resultados se avisan después del cierre.",
    );
  });

  it("refuses a confirmation deadline before the results", () => {
    expect(messageFor({ confirmBy: "2028-01-07" })).toBe(
      "La fecha límite para confirmar no puede ser anterior a los resultados.",
    );
  });

  it("refuses a date that does not exist, and an empty title", () => {
    expect(messageFor({ opensOn: "2027-02-30" })).toBe(
      "Indicá el día en que abren las postulaciones.",
    );
    expect(messageFor({ title: "   " })).toBe(
      "Escribí el título de la convocatoria.",
    );
  });
});

describe("the round's instants", () => {
  it("stores the days as the first round was stored", () => {
    // scripts/create-mentorship-call.ts: La Paz is UTC−4 all year.
    expect(mentorshipOpeningInstant("2026-12-05").toISOString()).toBe(
      "2026-12-05T04:00:00.000Z",
    );
    expect(mentorshipClosingInstant("2026-12-20").toISOString()).toBe(
      "2026-12-21T03:59:59.999Z",
    );
  });

  it("reads an instant back as its La Paz day", () => {
    expect(mentorshipLaPazDay(new Date("2026-12-21T03:59:59.999Z"))).toBe(
      "2026-12-20",
    );
    expect(mentorshipLaPazDay(new Date("2026-12-05T04:00:00.000Z"))).toBe(
      "2026-12-05",
    );
  });

  it("keeps the stored instant of a date the edit did not change", () => {
    const current = {
      applicationsOpenAt: new Date("2026-12-05T13:30:00.000Z"),
      applicationsCloseAt: new Date("2026-12-20T22:00:00.000Z"),
    };
    expect(
      mentorshipCallInstants(
        { opensOn: "2026-12-05", closesOn: "2026-12-22" },
        current,
      ),
    ).toEqual({
      applicationsOpenAt: current.applicationsOpenAt,
      applicationsCloseAt: new Date("2026-12-23T03:59:59.999Z"),
    });
  });
});

describe("mentorshipCallEditWarnings", () => {
  const current = {
    places: 1,
    applicationsOpenAt: new Date("2026-12-05T04:00:00.000Z"),
    applicationsCloseAt: new Date("2026-12-21T03:59:59.999Z"),
    resultsOn: "2027-01-08",
    confirmBy: "2027-01-15",
  };
  const quiet = {
    current,
    next: current,
    applications: 12,
    outsideNewDates: 0,
    accepted: 1,
    resultEmailsSent: 0,
    selectedEmailsSent: 0,
    now: new Date("2026-12-10T12:00:00.000Z"),
  };

  it("says nothing when the dates and the places stay", () => {
    expect(mentorshipCallEditWarnings(quiet)).toEqual([]);
  });

  it("says nothing about dates while nobody has applied", () => {
    expect(
      mentorshipCallEditWarnings({
        ...quiet,
        applications: 0,
        accepted: 0,
        next: {
          ...current,
          applicationsCloseAt: new Date("2026-12-26T03:59:59.999Z"),
          resultsOn: "2027-01-15",
        },
      }),
    ).toEqual([]);
  });

  it("warns that applicants were told the old closing and results dates", () => {
    const warnings = mentorshipCallEditWarnings({
      ...quiet,
      next: {
        ...current,
        applicationsCloseAt: new Date("2026-12-26T03:59:59.999Z"),
        resultsOn: "2027-01-15",
      },
    });
    expect(warnings).toEqual([
      "Ya hay 12 postulaciones. El correo de confirmación de cada persona dice la fecha de cierre que tenía la convocatoria cuando postuló. Nadie recibe un aviso del cambio.",
      "Ya hay 12 postulaciones. El correo de confirmación de cada persona dice la fecha de resultados que tenía la convocatoria cuando postuló. Nadie recibe un aviso del cambio.",
    ]);
    // An earlier edit may have changed them since: no date is quoted.
    expect(warnings.join(" ")).not.toMatch(/\d{4}/);
  });

  it("counts the applications the new dates leave outside", () => {
    const warnings = mentorshipCallEditWarnings({
      ...quiet,
      outsideNewDates: 1,
      next: {
        ...current,
        applicationsOpenAt: new Date("2026-12-08T04:00:00.000Z"),
      },
    });
    expect(warnings).toEqual([
      "1 postulación ya recibida queda fuera de las nuevas fechas. Se conserva y se puede revisar igual.",
    ]);
  });

  it("says nothing of applications outside the dates when the dates stay", () => {
    // A title edit of a round that already holds one from outside its window.
    expect(
      mentorshipCallEditWarnings({ ...quiet, outsideNewDates: 3 }),
    ).toEqual([]);
  });

  it("warns when a closed round would receive applications again", () => {
    const warnings = mentorshipCallEditWarnings({
      ...quiet,
      applications: 0,
      now: new Date("2026-12-22T12:00:00.000Z"),
      next: {
        ...current,
        applicationsCloseAt: new Date("2026-12-31T03:59:59.999Z"),
      },
    });
    expect(warnings).toEqual([
      "La convocatoria ya había cerrado. Con este cambio vuelve a recibir postulaciones hasta el 30 de diciembre de 2026.",
    ]);
  });

  it("does not call it reopened when the new dates are still ahead", () => {
    expect(
      mentorshipCallEditWarnings({
        ...quiet,
        applications: 0,
        now: new Date("2026-12-22T12:00:00.000Z"),
        next: {
          ...current,
          applicationsOpenAt: new Date("2027-02-01T04:00:00.000Z"),
          applicationsCloseAt: new Date("2027-02-16T03:59:59.999Z"),
        },
      }),
    ).toEqual([]);
  });

  it("warns when fewer places are left than applications accepted", () => {
    expect(
      mentorshipCallEditWarnings({
        ...quiet,
        current: { ...current, places: 3 },
        next: { ...current, places: 1 },
        accepted: 2,
      }),
    ).toEqual([
      "Hay 2 postulaciones aceptadas y la convocatoria quedaría con 1 cupo.",
    ]);
  });

  it("warns that result emails already named the places", () => {
    const warnings = mentorshipCallEditWarnings({
      ...quiet,
      next: { ...current, places: 2 },
      resultEmailsSent: 9,
    });
    expect(warnings).toEqual([
      "Ya salieron correos de resultado, y dicen los cupos que la convocatoria tenía cuando se enviaron. Nadie recibe un aviso del cambio.",
    ]);
    // An earlier edit may have changed them since: no number is quoted.
    expect(warnings[0]).not.toMatch(/\d/);

    // The selected email states the deadline, not the places.
    expect(
      mentorshipCallEditWarnings({
        ...quiet,
        next: { ...current, places: 2 },
        resultEmailsSent: 1,
        selectedEmailsSent: 1,
        resultEmailsUnconfirmed: 1,
        selectedEmailsUnconfirmed: 1,
      }),
    ).toEqual([]);

    expect(
      mentorshipCallEditWarnings({
        ...quiet,
        next: { ...current, places: 2 },
        resultEmailsUnconfirmed: 1,
      }),
    ).toEqual([
      "Hay correos de resultado que pueden haber salido, con los cupos que la convocatoria tenía entonces. Nadie recibe un aviso del cambio.",
    ]);
  });
});

const quietRound = {
  current: {
    places: 1,
    applicationsOpenAt: new Date("2026-12-05T04:00:00.000Z"),
    applicationsCloseAt: new Date("2026-12-21T03:59:59.999Z"),
    resultsOn: "2027-01-08",
    confirmBy: "2027-01-15" as string | null,
  },
  applications: 12,
  outsideNewDates: 0,
  accepted: 1,
  resultEmailsSent: 0,
  selectedEmailsSent: 0,
  now: new Date("2026-12-10T12:00:00.000Z"),
};

describe("the deadline to confirm", () => {
  it("warns when it changes after the selected email stated it", () => {
    expect(
      mentorshipCallEditWarnings({
        ...quietRound,
        next: { ...quietRound.current, confirmBy: "2027-01-22" },
        resultEmailsSent: 5,
        selectedEmailsSent: 1,
      }),
    ).toEqual([
      "Ya salió el correo a 1 persona seleccionada, con la fecha límite para confirmar que tenía la convocatoria cuando se envió. Nadie recibe un aviso del cambio.",
    ]);
    expect(
      mentorshipCallEditWarnings({
        ...quietRound,
        next: { ...quietRound.current, confirmBy: "2027-01-22" },
        selectedEmailsUnconfirmed: 1,
      }),
    ).toEqual([
      "El correo a una persona seleccionada puede haber salido, con la fecha límite para confirmar que tenía la convocatoria entonces. Nadie recibe un aviso del cambio.",
    ]);
  });

  it("says nothing when it is set for the first time, or nobody was told it", () => {
    expect(
      mentorshipCallEditWarnings({
        ...quietRound,
        current: { ...quietRound.current, confirmBy: null },
        next: { ...quietRound.current, confirmBy: "2027-01-22" },
        selectedEmailDeadlines: [],
      }),
    ).toEqual([]);
    expect(
      mentorshipCallEditWarnings({
        ...quietRound,
        next: { ...quietRound.current, confirmBy: "2027-01-22" },
        resultEmailsSent: 4,
        selectedEmailDeadlines: [],
      }),
    ).toEqual([]);
  });

  it("names the send whose deadline differs, sent or unconfirmed", () => {
    // One selected email went out and another hangs. The round is put back
    // to the day the sent one stated: only the hanging one differs.
    const round = {
      ...quietRound,
      current: { ...quietRound.current, confirmBy: "2027-01-22" },
      next: { ...quietRound.current, confirmBy: "2027-01-15" },
      resultEmailsSent: 1,
      selectedEmailsSent: 1,
      resultEmailsUnconfirmed: 1,
      selectedEmailsUnconfirmed: 1,
    };
    expect(
      mentorshipCallEditWarnings({
        ...round,
        selectedEmailDeadlines: ["2027-01-15"],
        selectedUnconfirmedEmailDeadlines: ["2027-01-22"],
      }),
    ).toEqual([
      "El correo a una persona seleccionada puede haber salido, con la fecha límite para confirmar que tenía la convocatoria entonces. Nadie recibe un aviso del cambio.",
    ]);
    // The other way round, it is the sent one that says another day.
    expect(
      mentorshipCallEditWarnings({
        ...round,
        selectedEmailDeadlines: ["2027-01-22"],
        selectedUnconfirmedEmailDeadlines: ["2027-01-15"],
      }),
    ).toEqual([
      "Ya salió el correo a 1 persona seleccionada, con la fecha límite para confirmar que tenía la convocatoria cuando se envió. Nadie recibe un aviso del cambio.",
    ]);
    // Every stored deadline is the restored day: nothing to say.
    expect(
      mentorshipCallEditWarnings({
        ...round,
        selectedEmailDeadlines: ["2027-01-15"],
        selectedUnconfirmedEmailDeadlines: ["2027-01-15"],
      }),
    ).toEqual([]);
  });

  it("compares against what the emails stated, not the last deadline saved", () => {
    const told = {
      ...quietRound,
      resultEmailsSent: 1,
      selectedEmailsSent: 1,
      selectedEmailDeadlines: ["2027-01-15"],
    };
    // Cleared after the email went out, and now set to another day.
    expect(
      mentorshipCallEditWarnings({
        ...told,
        current: { ...quietRound.current, confirmBy: null },
        next: { ...quietRound.current, confirmBy: "2027-01-22" },
      }),
    ).toHaveLength(1);
    // Put back to the day the email stated: nothing differs for that person.
    expect(
      mentorshipCallEditWarnings({
        ...told,
        current: { ...quietRound.current, confirmBy: "2027-01-22" },
        next: { ...quietRound.current, confirmBy: "2027-01-15" },
      }),
    ).toEqual([]);
  });

  it("is past only from the day after, on La Paz's calendar", () => {
    // 03:00 UTC on the 16th is still the 15th in La Paz.
    expect(
      isMentorshipConfirmByPast("2027-01-15", new Date("2027-01-16T03:00:00Z")),
    ).toBe(false);
    expect(
      isMentorshipConfirmByPast("2027-01-15", new Date("2027-01-16T05:00:00Z")),
    ).toBe(true);
  });
});

describe("the other inputs", () => {
  it("requires a note, trimmed, within its length", () => {
    const parse = (body: string) =>
      mentorshipNoteInputSchema.safeParse({
        callId: 1,
        applicationId: 2,
        body,
      });
    expect(parse("  Buen portafolio.  ").data?.body).toBe("Buen portafolio.");
    expect(parse("   ").error?.issues[0]?.message).toBe(
      MENTORSHIP_REVIEW_COPY.noteRequired,
    );
    expect(
      parse("a".repeat(MENTORSHIP_NOTE_MAX_LENGTH + 1)).error?.issues[0]
        ?.message,
    ).toBe(MENTORSHIP_REVIEW_COPY.noteTooLong);
  });

  it("sends a bounded batch of reviewed recipients", () => {
    const recipients = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        applicationId: index + 1,
        kind: "rejected" as const,
      }));
    const parse = (count: number) =>
      mentorshipResultSendInputSchema.safeParse({
        callId: 1,
        recipients: recipients(count),
        reviewed: { places: 1, confirmBy: null, resultsOn: "2027-01-08" },
      }).success;
    expect(parse(0)).toBe(false);
    expect(parse(MENTORSHIP_RESULT_SEND_BATCH)).toBe(true);
    expect(parse(MENTORSHIP_RESULT_SEND_BATCH + 1)).toBe(false);
  });

  it("requires what the admin reviewed of the round", () => {
    expect(
      mentorshipResultSendInputSchema.safeParse({
        callId: 1,
        recipients: [{ applicationId: 1, kind: "rejected" }],
      }).success,
    ).toBe(false);
    // The results day too: the page's "too early" warning came from it.
    expect(
      mentorshipResultSendInputSchema.safeParse({
        callId: 1,
        recipients: [{ applicationId: 1, kind: "rejected" }],
        reviewed: { places: 1, confirmBy: null },
      }).success,
    ).toBe(false);
  });

  it("refuses a result email kind that does not exist", () => {
    expect(
      mentorshipResultSendInputSchema.safeParse({
        callId: 1,
        recipients: [{ applicationId: 1, kind: "pending" }],
        reviewed: { places: 1, confirmBy: null, resultsOn: "2027-01-08" },
      }).success,
    ).toBe(false);
  });
});
