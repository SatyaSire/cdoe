# Contribution Workflow

1. Read root `AGENTS.md`, the relevant module page, and current API/database documentation.
2. Inspect implementation and identify existing services, endpoints, shared UI, data models, and tests before planning a change.
3. Keep the plan concise and confirm scope against existing behavior.
4. Implement a targeted change, integrate it through existing navigation/auth/data flows, and preserve backward compatibility.
5. Update relevant Markdown and add/update tests using existing frameworks.
6. Stop before executing tests/build/browser QA until the user explicitly starts the testing phase. Clearly report what was not run.

Do not create fabricated records, duplicate collections, or parallel API/configuration sources. Document unknowns and technical debt rather than guessing or silently broadening scope.
