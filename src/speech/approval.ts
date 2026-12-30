export type ApprovalResponse = "approve" | "decline" | "unclear";

export function classifyApprovalResponse(transcript: string): ApprovalResponse {
  const normalized = transcript.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();
  if (/^(no|not yet|wait|hold on|keep listening|continue|not now|don't|do not)(?:\s|$)/.test(normalized)) return "decline";
  if (/^(yes|yeah|yep|sure|go ahead|you can|do it|okay|ok|yes you can|yes please|go ahead please)$/.test(normalized)) return "approve";
  return "unclear";
}

export function stripApprovalControlPhrase(transcript: string): string {
  return transcript
    .replace(/^\s*(no|not yet|wait|hold on|keep listening|continue|not now|don't|do not)(?:\s+please)?[\s,!.:-]*/i, "")
    .trim();
}

export interface HandoffReadiness {
  reviewConfirmed: boolean;
  fidelityPassed: boolean;
  actionable: boolean;
  clarificationCount: number;
}

/** A handoff is allowed only after a human review and a clean intent check. */
export function canRequestHandoff(readiness: HandoffReadiness): boolean {
  return readiness.reviewConfirmed
    && readiness.fidelityPassed
    && readiness.actionable
    && readiness.clarificationCount === 0;
}
