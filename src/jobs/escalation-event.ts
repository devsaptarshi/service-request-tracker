export interface RequestEscalatedEvent {
  requestId: string;
  requestTitle: string;
  branchName: string;
  organizationName: string;
  /** ISO timestamp of the escalation; part of the job ID so retries dedupe. */
  escalatedAt: string;
  recipientEmails: string[];
}
