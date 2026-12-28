import { describe, expect, it } from "vitest";
import { classifyApprovalResponse, stripApprovalControlPhrase } from "./approval";

describe("voice approval response", () => {
  it.each(["yes", "yeah", "yep", "sure", "go ahead", "you can", "yes you can", "yes please", "okay"])("%s approves insertion", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("approve");
  });

  it.each(["no", "not yet", "wait", "hold on", "keep listening", "continue", "don't"])("%s declines insertion", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("decline");
  });

  it.each(["maybe", "what?", "I am thinking", "yes, but add a settings page", "no, add a settings page"])("%s is not treated as approval", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("unclear");
  });

  it("preserves new instructions after a decline phrase", () => {
    expect(stripApprovalControlPhrase("No, add a settings page too.")).toBe("add a settings page too.");
  });
});
