import { describe, it, expect } from "vitest";
import {
  buildOnboardingSmsMessage,
  DEFAULT_PLAY_STORE_URL,
} from "@/server/lib/communication";

describe("Onboarding Congratulations SMS Builder", () => {
  it("includes congratulations and new E-Code for standard Employee without Manager Play Store instructions", () => {
    const msg = buildOnboardingSmsMessage({
      firstName: "Aarav",
      employeeCode: "SR0042",
      role: "Employee",
    });

    expect(msg).toContain("Congratulations Aarav");
    expect(msg).toContain("SR0042");
    expect(msg).not.toContain(DEFAULT_PLAY_STORE_URL);
    expect(msg.toLowerCase()).not.toContain("login instructions");
  });

  it("includes Google Play Store link and login instructions when registered as Manager", () => {
    const msg = buildOnboardingSmsMessage({
      firstName: "Pradeep",
      employeeCode: "MGR0011",
      role: "Manager",
    });

    expect(msg).toContain("Congratulations Pradeep");
    expect(msg).toContain("MGR0011");
    expect(msg).toContain(DEFAULT_PLAY_STORE_URL);
    expect(msg.toLowerCase()).toContain("login instructions");
    expect(msg.toLowerCase()).toContain("play store");
  });
});
