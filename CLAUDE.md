@AGENTS.md

<!-- CODEGRAPH_START -->
## CodeGraph

This repository is indexed by CodeGraph (`.codegraph/` directory exists at the repo root). Reach for CodeGraph BEFORE grep/find or reading files when you need to understand, locate, or trace code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.
- **Syncing after changes**: `codegraph sync` updates the index incrementally after multi-file edits.
- **Symbol / Dependency Queries**:
  - `codegraph callers <symbol>`
  - `codegraph callees <symbol>`
  - `codegraph impact <symbol>`
<!-- CODEGRAPH_END -->

## Project Commands

- **Next.js Frontend**: `npm run dev` (development on port 3000)
- **FastAPI Backend**: `python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --reload`
- **TypeScript Compiler Check**: `npx tsc --noEmit`
- **Turbopack Build**: `npm run build`
- **Full CI Quality Gate**: `npm run test:ci`
  - `npm run eval`: 310-case clinical evaluation suite
  - `npm run eval:redteam`: 59 prompt injection test vectors
  - `npm run eval:ratelimit`: Distributed shared rate limiting
  - `npm run eval:trace`: OpenTelemetry 5-stage pipeline trace
- **Backend Pytest**: `python -m pytest backend/tests -v`
- **Production Benchmarks**: `python -m backend.benchmarks.run_benchmarks`
