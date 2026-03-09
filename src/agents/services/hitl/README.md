# Human-in-the-Loop (HITL) Service

Manages human intervention when the agent encounters errors or needs approval.

## Purpose

Implements Node 9 from the mermaid diagram - pauses graph execution and waits for human input.

## Flow

1. **Notify** - Alert human that input is needed (webhook, email, etc.)
2. **Pause** - Graph pauses automatically (interruptBefore)
3. **Wait** - System waits for human decision
4. **Resume** - Graph continues with human guidance

## API

```typescript
class HITLService {
  notifyHuman(threadId: string, context: HITLContext): Promise<void>
  getPendingReview(threadId: string): Promise<HITLRequest>
  submitDecision(threadId: string, decision: HITLDecision): Promise<void>
}
```

## Notification Methods

- **Webhook** - POST to configured URL (for UI)
- **Email** - Send email notification (optional)
- **Slack** - Slack message (optional)

## Human Decisions

- `retry` - Try again with optional guidance
- `approve` - Accept current state and proceed
- `reject` - Stop the workflow

## Implementation

This is a **CLASS** because it manages notification state and connections.

## Configuration

- `HITL_WEBHOOK_URL` - URL to notify
- `HITL_EMAIL` - Email address (optional)
- `HITL_SLACK_WEBHOOK` - Slack webhook (optional)

## Implementation Status

- [ ] HITLService class
- [ ] Notification methods
- [ ] State management
- [ ] Type definitions
