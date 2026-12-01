import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const pageSource = readFileSync(new URL("./QuestionPaperManagement.jsx", import.meta.url), "utf8");
const appSource = readFileSync(new URL("../../App.jsx", import.meta.url), "utf8");

test("Question Papers is a dedicated role-routed module with URL-backed views", () => {
  assert.match(appSource, /r\.slug === "question-papers"\) return <QuestionPaperManagement \/>/);
  assert.match(pageSource, /useSearchParams\(\)/);
  assert.match(pageSource, /api\.get\("\/question-papers\/meta"\)/);
  assert.match(pageSource, /api\.get\("\/question-papers", \{ params \}\)/);
  assert.match(pageSource, /page_size: PAGE_SIZE, tab/);
  assert.match(pageSource, /summary\.by_status\?\.draft/);
  assert.match(pageSource, /maximum_marks/);
  assert.match(pageSource, /upload_types/);
});

test("Question Papers wires draft, review, publication, version and protected download actions", () => {
  for (const route of [
    "/question-papers/upload",
    "/question-papers/${paper.id}/submit",
    "/question-papers/${selected.id}/review",
    "/question-papers/${paper.id}/${action}",
    "/question-papers/${selected.id}/upload",
    "/question-papers/${selected.id}/versions",
    "/question-papers/${paper.id}/download",
  ]) {
    assert.ok(pageSource.includes(route), `Missing Question Paper API action ${route}`);
  }
  assert.match(pageSource, /new FormData\(\)/);
  assert.match(pageSource, /Review queue/);
  assert.match(pageSource, /Version and review history/);
  assert.match(pageSource, /No question papers match this view/);
});
