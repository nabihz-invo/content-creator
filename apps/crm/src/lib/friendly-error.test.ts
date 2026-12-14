import { describe, expect, it } from "vitest";
import { errorCode, friendlyError } from "./friendly-error";

describe("friendlyError", () => {
  const pg = { message: "limit_reached: 2 ideas left this month", hint: "limit_reached", code: "P0001" };
  it("reads the code from the hint or the message", () => {
    expect(errorCode(pg)).toBe("limit_reached");
    expect(errorCode(new Error("plan_required: the company is suspended"))).toBe("plan_required");
    expect(errorCode(new Error("boom"))).toBeNull();
  });
  it("says it in the user's language, with the detail in English", () => {
    expect(friendlyError(pg, "en")).toBe("You've reached your plan's limit for this month. (2 ideas left this month)");
    expect(friendlyError(pg, "ar")).toBe("وصلت إلى حد باقتك لهذا الشهر.");
    expect(friendlyError(new Error("boom"), "ar")).toBe("boom");
  });
});
