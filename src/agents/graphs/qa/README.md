# Q&A Subgraph

Handles informational queries where users ask questions about the codebase.

## Flow (from Mermaid Diagram)

```
buildContext → [confidence check] → generateAnswer → addCitations
              ↓ (if low)
          expandContext → generateAnswer
```

## Nodes

1. **buildContext** - Build initial context from STM + LTM
2. **expandContext** - Add more context if confidence is low
3. **generateAnswer** - LLM generates answer
4. **addCitations** - Format with provenance

## Implementation Status

- [ ] State definition
- [ ] Node implementations
- [ ] Graph definition
- [ ] Utility functions

## References

- Mermaid diagram: `docs/architecture.md`
- Context Manager: `src/services/context-manager/`
- LLM Service: `src/services/llm/`
- Memory Service: `src/services/memory/`
