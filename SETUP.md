# AURA Setup Guide

## Current Project Structure

The project has been restructured to consolidate the Next.js UI and LangGraph backend into a single application:

```
aura/
├── src/
│   ├── app/                    # Next.js App Router (UI + API routes)
│   │   ├── page.tsx           # Homepage with chat interface
│   │   ├── layout.tsx         # Root layout
│   │   ├── globals.css        # Global styles
│   │   └── api/               # API endpoints
│   │       ├── agent/chat/route.ts       # Agent chat SSE endpoint
│   │       ├── agent/status/[threadId]/route.ts
│   │       └── health/route.ts
│   ├── components/            # React UI components
│   │   ├── ui/               # shadcn/ui components
│   │   └── chat-interface.tsx
│   ├── lib/                  # Utility functions
│   ├── agents/               # LangGraph backend code
│   │   ├── graphs/          # LangGraph workflows
│   │   ├── services/        # Business logic services
│   │   ├── nodes/           # Graph node implementations
│   │   ├── tools/           # LangChain tools
│   │   └── utils/           # Backend utilities
│   └── tests/               # Test files
├── package.json          # Merged dependencies
├── next.config.ts        # Next.js configuration
├── tsconfig.json         # TypeScript configuration
└── tailwind.config.ts    # Tailwind CSS configuration
```

## Setup Instructions

### Step 1: Clean Install Dependencies

Due to the restructuring, you need to reinstall dependencies:

```bash
# Remove old node_modules and lock file
rm -rf node_modules package-lock.json

# Fresh install
npm install
```

If you encounter permission errors, you may need to use sudo (not recommended) or fix permissions:

```bash
# Fix permissions (macOS/Linux)
sudo chown -R $(whoami) node_modules

# Then retry
npm install
```

### Step 2: Configure Environment

Make sure your `.env` file has the required variables:

```bash
# API Server Port
PORT=3000

# LangChain/LangGraph Configuration
OPENAI_API_KEY=your_openai_api_key_here

# Optional: LangSmith for tracing
LANGSMITH_API_KEY=your_langsmith_key_here
LANGSMITH_TRACING=false

# Optional: Database configuration
# POSTGRES_CONNECTION_STRING=postgresql://user:password@localhost:5432/dbname
```

### Step 3: Start the Server

Now you can run everything from a single command:

```bash
# Start Next.js development server (includes UI + API)
npm run dev
```

This will start:
- **Frontend UI** at http://localhost:3000
- **API endpoints** at http://localhost:3000/api/*

## Available Scripts

```bash
# Development
npm run dev              # Start Next.js dev server (UI + API)
npm run dev:cli          # Run the CLI tool

# Building
npm run build            # Build Next.js for production
npm run build:agent      # Build LangGraph agent
npm run build:tsc        # Build TypeScript (legacy)

# Production
npm start                # Start production Next.js server

# Testing & Quality
npm test                 # Run tests
npm run typecheck        # TypeScript type checking
npm run lint             # Lint code
npm run format           # Format code

# Docker
npm run docker:up        # Start Docker services (Qdrant, Neo4j)
npm run docker:down      # Stop Docker services
```

## API Endpoints

All endpoints are now served from the Next.js server on port 3000:

### Agent Chat (SSE Streaming)
```bash
POST http://localhost:3000/api/agent/chat
Content-Type: application/json

{
  "query": "Your question here",
  "threadId": "optional-thread-id"
}
```

### Agent Status
```bash
GET http://localhost:3000/api/agent/status/{threadId}
```

### Health Check
```bash
GET http://localhost:3000/ok
```

## Development Workflow

### 1. Frontend Development (UI)
- Edit files in `src/app/`, `src/components/`, `src/lib/`
- Changes hot-reload automatically
- Access at http://localhost:3000

### 2. Backend Development (Agent Logic)
- Edit files in `src/agents/graphs/`, `src/agents/services/`, `src/agents/nodes/`
- Changes require server restart
- API routes in `src/app/api/` integrate with backend

### 3. Full Stack Development
- Single server, single port (3000)
- No CORS issues
- Shared TypeScript types via `@/` imports

## Troubleshooting

### "next: command not found"
```bash
rm -rf node_modules package-lock.json
npm install
```

### Port 3000 already in use
```bash
# Kill process on port 3000
lsof -ti:3000 | xargs kill -9

# Or use a different port
PORT=3001 npm run dev
```

### Import errors with @/agents/*
```bash
# Make sure tsconfig.json has correct paths
# Should have: "@/*": ["./src/*"]
npm run typecheck
```

### Module not found errors
```bash
# Clear Next.js cache
rm -rf .next

# Reinstall dependencies
npm install

# Restart server
npm run dev
```

### Permission denied errors on node_modules
If you encounter "Permission denied" errors when trying to remove node_modules:

```bash
# Option 1: Use sudo to fix ownership (recommended)
sudo chown -R $(whoami) node_modules package-lock.json .next

# Then remove and reinstall
rm -rf node_modules package-lock.json .next
npm install

# Option 2: Use sudo to remove (use with caution)
sudo rm -rf node_modules package-lock.json .next
npm install
```

This issue can occur after copying files between directories. The fresh install should resolve it.

## Migration from Old Structure

### What Changed:
1. All code moved into `/src` directory
2. `/agent-ui/*` → `/` (root level)
3. Single package.json with merged dependencies
4. API routes moved to Next.js `/src/app/api/`
5. Single server on port 3000 (was: frontend 3000 + backend 8123)

### What Stayed the Same:
- LangGraph workflows and logic
- Service layer architecture
- UI components and styling
- Environment variables (mostly)

## Architecture

### Request Flow:
1. User accesses http://localhost:3000
2. Next.js serves the React UI
3. UI calls `/api/agent/chat` (same origin, no CORS)
4. API route imports LangGraph from `src/agents/graphs/`
5. LangGraph executes agent workflow
6. SSE streams results back to UI

### Benefits:
- **Single server**: Simplified deployment
- **No CORS**: Same-origin requests
- **Better DX**: Hot reload for UI, integrated debugging
- **Type safety**: Shared types between frontend and backend

## Production Deployment

```bash
# Build for production
npm run build

# Start production server
npm start
```

Or deploy to Vercel/Netlify/Railway with zero configuration.

## Additional Resources

- [Next.js Documentation](https://nextjs.org/docs)
- [LangGraph Documentation](https://langchain-ai.github.io/langgraph/)
- [shadcn/ui Documentation](https://ui.shadcn.com)
- [CLAUDE.md](./CLAUDE.md) - Claude Code assistant guidance
- [README.md](./README.md) - Original project documentation
