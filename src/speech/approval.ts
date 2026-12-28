export type ApprovalResponse = "approve" | "decline" | "unclear";

export function classifyApprovalResponse(transcript: string): ApprovalResponse {
  const normalized = transcript.toLowerCase().replace(/[^\\p{L}\\p{N}\\s']/gu, " ").replace(/\\s+/g, " ").trim();
  if (/\\b(no|not yet|wait|hold on|keep listening|continue|not now|don't|do not)\\b/.test(normalized)) return "decline";
  if (/\\b(yes|yeah|yep|sure|go ahead|you can|do it|okay|ok|please)\\b/.test(normalized)) return "approve";
  return "unclear";
}
