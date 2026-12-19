# Keyloop Assessment Working Agreement

## Project Scope

- Implement the backend for **Scenario A — The Unified Service Scheduler** using TypeScript, Node.js, Express, Prisma, and PostgreSQL. The project uses npm and ESM.
- The core booking flow accepts a request, checks that a bay and a qualified technician at the selected dealership are both free for the full service duration, then confirms and persists the appointment.
- The brief is `Keyloop Coding Challange.pdf`. The client layer is mocked or stubbed (cURL examples, a test harness, or the OpenAPI spec).
- Build the core booking flow before optional features. Current progress is listed under "Project status" in `README.md`.

## Deliverables and Evaluation

- System Design Document: architecture diagram, component roles, data flow, technology choices with justifications, observability strategy (logging, metrics, tracing), and how GenAI assisted the design. Record assumptions about ambiguous requirements there.
- Git repository: `README.md` with build, run, and test instructions and an "AI Collaboration Narrative" section (how the AI was guided, how its output was verified and refined, how code quality was ensured), plus tests that validate the core business logic.
- A 5–10 minute video: introduction and scenario, design and implementation highlights, AI collaboration (1–2 minutes), demo, and lessons and challenges.
- The design and code should consider scalability, performance, reliability, maintainability, and observability.
- Evaluation covers problem solving and system design, technical execution, AI engineering and verification, and communication.

## Design Decisions and Documentation

- Distinguish assessment requirements, open questions, proposed assumptions, and agreed decisions. Label examples as illustrative. Record the rationale for a decision once the user agrees. Leave unresolved points open.
- Update `DISCUSSION.md` in English and `SCENARIOS-VI.md` in Vietnamese when the user asks to record discussion. Use `BOOKING-WORKFLOW-VI.md` for agreed booking rules.
- Maintain the working design in `docs/system-design/SYSTEM-DESIGN-VI.md`. Generate the English `docs/system-design/SYSTEM-DESIGN.md` from that draft when preparing the submission.
- Keep the DBML, ERD, and Prisma schema aligned with agreed model changes. Preserve PostgreSQL constraints that require custom SQL in the migration.
- Use `README.md` for project overview and instructions to install, configure, run, and test the project. Keep coding rules in this file.

## Coding Conventions

- Use `PascalCase` for Prisma models and TypeScript classes and types, such as `Appointment` and `AppError`.
- Use `snake_case` for project-defined fields in Prisma, TypeScript, and JSON, such as `scheduled_start_at`. PostgreSQL table and column names also use `snake_case`.
- Preserve the shared JSON response contract and update Swagger route annotations when an endpoint's contract changes.
- Keep development and test PostgreSQL configurations separate. Docker Compose and Prisma use the same connection settings from the environment file for each environment.

## Changes and Verification

- Prefer `apply_patch` when it is available.
- Run checks relevant to the change. For Prisma schema changes, validate the schema and regenerate the client. For code changes, use the existing npm scripts for typechecking, tests, and build as appropriate.
- Use English for Git commit messages.
- After editing, briefly summarize the changes and link to the edited files. Include a unified diff only when the user requests it.
