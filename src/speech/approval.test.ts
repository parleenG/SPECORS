import { describe, expect, it } from "vitest";
import { canRequestHandoff, classifyApprovalResponse, stripApprovalControlPhrase } from "./approval";

describe("voice approval response", () => {
  it.each(["yes", "yeah", "yep", "sure", "go ahead", "you can", "yes you can", "yes please", "okay"])("%s approves insertion", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("approve");
  });

  it.each(["no", "not yet", "wait", "hold on", "keep listening", "continue", "don't", "no, add a settings page"])("%s declines insertion", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("decline");
  });

  it.each(["maybe", "what?", "I am thinking", "yes, but add a settings page"])("%s is not treated as approval", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("unclear");
  });

  it("preserves new instructions after a decline phrase", () => {
    expect(stripApprovalControlPhrase("No, add a settings page too.")).toBe("add a settings page too.");
  });
});

describe("prompt handoff readiness", () => {
  const ready = {
    reviewConfirmed: true,
    fidelityPassed: true,
    actionable: true,
    clarificationCount: 0,
  };

  it("allows handoff only after review and successful intent validation", () => {
    expect(canRequestHandoff(ready)).toBe(true);
  });

  it.each([
    { ...ready, reviewConfirmed: false },
    { ...ready, fidelityPassed: false },
    { ...ready, actionable: false },
    { ...ready, clarificationCount: 1 },
  ])("blocks handoff when a required safety condition is missing", (readiness) => {
    expect(canRequestHandoff(readiness)).toBe(false);
  });
});
