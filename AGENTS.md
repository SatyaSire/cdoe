# Copilot Agent Instructions

## Project preservation

- This is an existing University of Mumbai CDOE Student Hub application. Extend the implementation; do not rebuild or replace working modules.
- Inspect the relevant code and this file before changing behavior. Confirm real file paths, routes, data relationships, and conventions.
- Reuse existing components, API helpers, services, authorization dependencies, and MongoDB collections. Avoid duplicate business logic and configuration sources.
- Preserve existing routes, navigation, response contracts, records, and historical enrollment context unless a requested change explicitly requires a compatible extension.
- Never add fabricated business records or expose credentials, tokens, or private connection strings.

## Required development lifecycle

Follow **Inspect → Plan → Implement → Integrate → Document → Create Tests → Stop** for every feature.

- Keep the plan concise and implementation-focused.
- Integrate each feature through the existing route, navigation, authentication, and data layers.
- Update relevant Markdown documentation to match code that exists, not proposed behavior.
- Add or update tests alongside the implementation using frameworks already present.
- **Do not execute tests, builds, or browser QA until the user explicitly starts the testing phase.** Never report a test as passing unless it was actually run.

## Documentation checklist

For each changed feature, document the relevant architecture and data flow, actual API methods/paths, database collections and relationships, authentication/permissions, validation, dependencies, error handling, edge cases, and known limitations. Mark unknown or unverified behavior instead of guessing.

## Efficient and safe changes

- Prefer small, targeted edits and the simplest complete implementation.
- Read enough context before editing; preserve unrelated functionality and existing user changes.
- Do not install dependencies unless an inspected requirement demonstrates they are needed.
- Do not change database architecture or add collections merely to improve documentation.
- Explain necessary architectural decisions and any remaining limitations in the final response.
- Avoid unrelated refactors and unrelated technical-debt fixes.
