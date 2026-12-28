import { describe, expect, it } from "vitest";
import { classifyApprovalResponse } from "./approval";

describe("voice approval response", () => {
  it.each(["yes", "yes you can", "go ahead", "sure, do it", "okay"])("%s approves insertion", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("approve");
  });

  it.each(["no", "not yet", "wait", "keep listening", "don't insert yet"])("%s declines insertion", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("decline");
  });

  it.each(["maybe", "what?", "I am thinking"])("%s is not treated as approval", (answer) => {
    expect(classifyApprovalResponse(answer)).toBe("unclear");
  });
});
