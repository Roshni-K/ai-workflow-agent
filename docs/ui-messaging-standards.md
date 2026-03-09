# UI Messaging Standards

Standardized messaging patterns for AURA chat messages, logging, and toast notifications.

---

## Status Types

| Status    | Color  | When to Use                |
| --------- | ------ | -------------------------- |
| `loading` | Blue   | Operation in progress      |
| `success` | Green  | Operation completed        |
| `warning` | Yellow | Needs attention            |
| `error`   | Red    | Operation failed           |
| `info`    | Gray   | Neutral information        |

---

## Status Icons

| Icon | Phase | Emoji |
| ---- | ----- | ----- |
| `SEARCH` | Research | 🔍 |
| `ANALYZE` | AI Processing | 🤖 |
| `PLAN` | Planning | 📋 |
| `CODE` | Coding | 🔨 |
| `BUILD` | Building | ⚙️ |
| `TEST` | Testing | 🧪 |
| `SHIP` | Shipping | 🚀 |
| `SAVE` | Storage | 💾 |
| `THINK` | Memory | 🧠 |
| `SUCCESS` | Success | ✅ |
| `ERROR` | Error | ❌ |
| `WARNING` | Warning | ⚠️ |
| `INFO` | Info | 💡 |
| `LOADING` | Loading | ⏳ |

---

## Stream Writer

Send status messages from backend nodes to the UI:

```typescript
import * as stream from '@/agents/utils/status-writer';
import { StatusIcon } from '@/agents/utils/status-writer';

stream.writeLoading(config, 'Analyzing codebase...', StatusIcon.SEARCH);
stream.writeSuccess(config, 'Analysis complete!');
stream.writeError(config, 'Build failed');
stream.writeWarning(config, 'Rate limit approaching');
stream.writeInfo(config, 'No patterns found', StatusIcon.THINK);
```

---

## Logger

```typescript
import { streamLogger } from '@/lib/utils/logger';

streamLogger.debug('Details', { data });
streamLogger.info('Operation started');
streamLogger.warn('Potential issue');
streamLogger.error('Failed', { error });
```

---

## Toast Notifications

```typescript
import { toast } from '@/lib/utils/toast';

toast.success('Done!');
toast.error('Failed', { description: 'Details' });
toast.warning('Caution');
toast.info('Note');

// Loading with update
const id = toast.loading('Working...');
toast.update(id, 'Complete!', 'success');
```

---

## Best Practices

- Use `StatusIcon` enum instead of emoji strings
- Use appropriate status levels (`loading` → `success`/`error`)
- Types in `@/lib/types/messages`, helpers in `@/lib/helpers/message`
- Keep toast messages under 100 characters
- Always dismiss loading toasts
