import { describe, expect, it } from "vitest";
import {
  checkInInstantIST,
  evaluateCancellation,
  policyDetails,
} from "@/lib/booking-policy";
import type { CancellationPolicyKey } from "@/lib/constants";

const CHECK_IN = "2027-01-10";
const CHECK_IN_MS = checkInInstantIST(CHECK_IN, "13:00") as number;

function atHoursBefore(hours: number): Date {
  return new Date(CHECK_IN_MS - hours * 3_600_000);
}

function decide(policy: CancellationPolicyKey, hoursBefore: number) {
  return evaluateCancellation({
    policy,
    checkIn: CHECK_IN,
    checkInTime: "13:00",
    now: atHoursBefore(hoursBefore),
  });
}

describe("checkInInstantIST", () => {
  it("converts a 13:00 IST check-in to the correct UTC instant", () => {
    expect(new Date(CHECK_IN_MS).toISOString()).toBe("2027-01-10T07:30:00.000Z");
  });

  it("honours the listing's check-in time", () => {
    const at15 = checkInInstantIST(CHECK_IN, "15:00") as number;
    expect(new Date(at15).toISOString()).toBe("2027-01-10T09:30:00.000Z");
  });

  it("returns null for malformed dates", () => {
    expect(checkInInstantIST("not-a-date", "13:00")).toBeNull();
  });
});

describe("evaluateCancellation — FLEXIBLE", () => {
  it("allows a full refund at least 24h before check-in", () => {
    const decision = decide("FLEXIBLE", 25);
    expect(decision).toMatchObject({
      allowed: true,
      refundEligible: true,
      refundPct: 100,
    });
    expect(decide("FLEXIBLE", 24)).toMatchObject({
      allowed: true,
      refundEligible: true,
      refundPct: 100,
    });
  });

  it("still allows cancellation inside 24h but with no refund", () => {
    const decision = decide("FLEXIBLE", 1);
    expect(decision).toMatchObject({
      allowed: true,
      refundEligible: false,
      refundPct: 0,
    });
    expect(decision.message).toContain("free-cancellation window");
  });

  it("refuses cancellation once check-in has started", () => {
    expect(decide("FLEXIBLE", 0)).toMatchObject({
      allowed: false,
      refundEligible: false,
      refundPct: 0,
    });
    expect(decide("FLEXIBLE", -2).allowed).toBe(false);
  });
});

describe("evaluateCancellation — MODERATE", () => {
  it("gives 100% at 120h or more before check-in", () => {
    expect(decide("MODERATE", 121)).toMatchObject({
      allowed: true,
      refundPct: 100,
      refundEligible: true,
    });
    expect(decide("MODERATE", 120).refundPct).toBe(100);
  });

  it("gives 50% between 48h and 120h", () => {
    expect(decide("MODERATE", 119)).toMatchObject({
      allowed: true,
      refundPct: 50,
      refundEligible: true,
    });
    expect(decide("MODERATE", 48).refundPct).toBe(50);
    expect(decide("MODERATE", 49).message).toContain("50% refund");
  });

  it("allows cancellation with 0% refund inside 48h", () => {
    const decision = decide("MODERATE", 47);
    expect(decision).toMatchObject({
      allowed: true,
      refundPct: 0,
      refundEligible: false,
    });
    expect(decision.message).toContain("refund window");
  });
});

describe("evaluateCancellation — STRICT", () => {
  it("allows a 50% refund at 336h (14 days) or more before check-in", () => {
    expect(decide("STRICT", 337)).toMatchObject({
      allowed: true,
      refundPct: 50,
      refundEligible: true,
    });
    expect(decide("STRICT", 336)).toMatchObject({
      allowed: true,
      refundPct: 50,
      refundEligible: true,
    });
  });

  it("blocks self-cancellation inside 14 days", () => {
    const decision = decide("STRICT", 335);
    expect(decision).toMatchObject({
      allowed: false,
      refundPct: 0,
      refundEligible: false,
    });
    expect(decision.message).toContain("contact support");
  });
});

describe("policyDetails", () => {
  it("returns the label + summary for each policy", () => {
    const flexible = policyDetails("FLEXIBLE");
    expect(flexible.key).toBe("FLEXIBLE");
    expect(flexible.label).toBe("Flexible");
    expect(flexible.summary.length).toBeGreaterThan(10);
    expect(policyDetails("STRICT").label).toBe("Strict");
  });
});
