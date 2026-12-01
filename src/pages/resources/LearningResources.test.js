import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./LearningResources.jsx", import.meta.url), "utf8");

test("Learning Resources uses persisted APIs for listing, filtering, uploads and lifecycle actions", () => {
  for (const endpoint of [
    'api.get("/learning-resources"',
    'api.get("/learning-resources/summary"',
    'api.post("/learning-resources/upload"',
    'api.post(`/learning-resources/${resource.id}/${action}`)',
    'api.get(`/learning-resources/${resource.id}/download`',
  ]) assert.ok(source.includes(endpoint), `Expected API integration: ${endpoint}`);
  assert.match(source, /page_size: PAGE_SIZE/);
  assert.match(source, /\.\.\.filters, search, page, page_size: PAGE_SIZE, tab/);
  assert.match(source, /setSort\(\{ sort_by, sort_order \}\)/);
});

test("role-aware resource tabs and publication controls are represented in the interface", () => {
  assert.match(source, /requestedTab !== "categories".*isAdmin/);
  assert.match(source, /requestedTab !== "my-uploads".*canViewUploads/);
  assert.match(source, /meta\?\.can_upload/);
  assert.match(source, /isAdmin && resource\.status === "published"/);
  assert.match(source, /Resources are saved as drafts and require administrator publication/);
});

test("resource statistics import their icon and category archival requires confirmation", () => {
  assert.match(source, /ExternalLink, FileText, Library/);
  assert.match(source, /setCategoryArchiveTarget\(category\)/);
  assert.match(source, /Archive this category\?/);
});
