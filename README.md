# AURA - AI Agent Platform

**AURA (Autonomous UI Rendering Agent)** is an AI agent platform built with LangGraph and Next.js for building coding assistants with human-in-the-loop workflows.

## Features

- **LangGraph Workflows** - Graph-based orchestration with subgraph composition
- **Real-time Streaming** - Server-Sent Events for live progress updates
- **Human-in-the-Loop** - Approval gates for plan review and code changes
- **Next.js UI** - Modern React interface with plan visualization
- **State Persistence** - SQLite checkpointing for conversation continuity

## Quick Start

### Prerequisites

- Node.js 22.14.0
- npm 10.9.2
- gcloud CLI (for GCP authentication)

### Installation

```bash
npm install
```

### Environment Setup

```bash
cp .env.example .env
```

Configure your `.env`:

```bash
# Required
GOOGLE_APPLICATION_CREDENTIALS=./gcp_creds.json
GOOGLE_CLOUD_PROJECT=your-project-id

# Optional (for GitHub PR creation)
GITHUB_TOKEN=your-github-token
MITHRIL_REPO_URL=https://github.com/your-org/repo
```

### Running the Application

```bash
npm run dev              # Start Next.js dev server (port 3000)
```

The dev server runs both the UI and API endpoints.

**GCP Authentication**: If using Vertex AI, authenticate with GCP:
```bash
gcloud auth application-default login
```

## Architecture

```
User Query → Intent Analysis → [Q&A | Coding] → Response
                                    ↓
                              HITL Approval
                                    ↓
                              Execute & Ship
```

- **Q&A Flow**: Research → Answer → Citations
- **Coding Flow**: Research → Plan → Build Context → Generate → Validate → Ship

## Project Structure

```
aura/
├── src/
│   ├── agents/          # LangGraph agent implementation
│   │   ├── graphs/      # Router, QA, and Coding workflows
│   │   ├── nodes/       # Individual workflow nodes
│   │   ├── services/    # LLM, memory, context services
│   │   ├── tools/       # Agent tools (filesystem, GitHub, etc.)
│   │   ├── utils/       # Helper utilities
│   │   └── prompts/     # LLM prompt templates
│   ├── app/             # Next.js App Router
│   │   ├── api/agent/   # Chat and resume API endpoints
│   │   └── page.tsx     # Main UI page
│   ├── components/      # React UI components
│   │   └── ui/          # Shadcn UI components
│   ├── lib/             # Utility functions
│   └── tests/           # Test files
├── docs/                # Documentation
└── workspace/           # Runtime workspace (gitignored)
```

## Development

```bash
npm run build            # Build for production
npm run typecheck        # Type checking
npm test                 # Run tests
npm run lint             # Lint code
npm run format           # Format code with Prettier
```

## Key Technologies

- **@langchain/langgraph** - Workflow orchestration
- **@langchain/google-vertexai** - LLM integration
- **Next.js 15** - Full-stack framework
- **better-sqlite3** - State persistence
- **TypeScript** - Type safety

## License

MIT
