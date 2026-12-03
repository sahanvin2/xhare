import assert from "node:assert/strict";
import test from "node:test";
import {
  POST_GATE_PLAIN_TEXT_THRESHOLD,
  POST_TEASER_MAX_CHARS,
  buildPostTeaser,
  isGatedPost,
  redactPostForViewer,
  toPlainText,
} from "./post-access";

function attachment(id = "att_1") {
  return {
    id,
    label: "Download",
    url: "https://example.com/file.zip",
    provider: "DIRECT",
    downloads: 0,
  };
}

test("short public posts stay fully public for anonymous viewers", () => {
  const post = {
    id: "post_short",
    kind: "POST",
    body: "A short public post.",
    attachments: [] as unknown[],
    collabEntries: [] as unknown[],
  };

  assert.equal(isGatedPost(post), false);
  const view = redactPostForViewer(post, undefined);
  assert.equal(view.requiresAuth, false);
  assert.equal(view.isLongForm, false);
  assert.equal(view.body, post.body);
  assert.deepEqual(view.attachments, []);
  assert.equal(typeof view.teaser, "string");
});

test("long posts are gated and anonymous viewers receive only the teaser", () => {
  const body = "word ".repeat(160);
  const post = { id: "post_long", kind: "ARTICLE", body, attachments: [] as unknown[], collabEntries: [] as unknown[] };

  assert.equal(isGatedPost(post), true);
  const view = redactPostForViewer(post, undefined);
  assert.equal(view.requiresAuth, true);
  assert.equal(view.isLongForm, true);
  assert.ok(view.body.length > 0);
  assert.ok(view.body.length <= POST_TEASER_MAX_CHARS);
  assert.equal(view.body, buildPostTeaser(body));
  assert.deepEqual(view.attachments, []);
  assert.deepEqual(view.collabEntries, []);
});

test("authenticated viewers receive full gated fields", () => {
  const body = "word ".repeat(160);
  const attachments = [attachment()];
  const collabEntries = [{ id: "c1", content: "collab body" }];
  const post = { id: "post_long", kind: "ARTICLE", body, attachments, collabEntries };

  const view = redactPostForViewer(post, "usr_viewer");
  assert.equal(view.requiresAuth, false);
  assert.equal(view.isLongForm, true);
  assert.equal(view.body, body);
  assert.equal(view.attachments, attachments);
  assert.equal(view.collabEntries, collabEntries);
  assert.equal(typeof view.teaser, "string");
});

test("attachments trigger gating even for a short body", () => {
  const post = {
    id: "post_file",
    kind: "POST",
    body: "Short body with a file.",
    attachments: [attachment()],
  };

  assert.equal(isGatedPost(post), true);
  const anon = redactPostForViewer(post, undefined);
  assert.equal(anon.requiresAuth, true);
  assert.deepEqual(anon.attachments, []);
  assert.equal(anon.body, buildPostTeaser(post.body));

  const authed = redactPostForViewer(post, "usr_viewer");
  assert.equal(authed.requiresAuth, false);
  assert.equal(authed.attachments.length, 1);
});

test("RESOURCE, COLLAB, and is_collab posts are gated without long bodies", () => {
  const base = { body: "Short body.", attachments: [] as unknown[] };
  assert.equal(isGatedPost({ ...base, kind: "RESOURCE" }), true);
  assert.equal(isGatedPost({ ...base, kind: "COLLAB" }), true);
  assert.equal(isGatedPost({ ...base, kind: "POST", isCollab: true }), true);
  assert.equal(isGatedPost({ ...base, kind: "POST", is_collab: true }), true);
  assert.equal(isGatedPost({ ...base, kind: "POST", isCollab: false, is_collab: false }), false);
});

test("gate threshold uses 520 plain-text characters and ignores read_time_min", () => {
  const atLimit = { body: "a".repeat(POST_GATE_PLAIN_TEXT_THRESHOLD), read_time_min: 99 };
  const overLimit = { body: "a".repeat(POST_GATE_PLAIN_TEXT_THRESHOLD + 1), read_time_min: 0 };

  assert.equal(isGatedPost(atLimit), false);
  assert.equal(isGatedPost(overLimit), true);
  assert.equal(isGatedPost({ body: "short", read_time_min: 60 }), false);
});

test("markdown and HTML are stripped to collapsed plain text", () => {
  const rich = `<h1>Hello</h1><script>alert("xss")</script><p>This is <strong>bold</strong>.</p> **bold** [link](https://x.test) \`code\` &amp; \`\`\`js
const x = 1;
\`\`\``;
  const plain = toPlainText(rich);

  assert.equal(plain.includes("<"), false);
  assert.equal(plain.includes(">"), false);
  assert.equal(plain.includes("#"), false);
  assert.equal(plain.includes("**"), false);
  assert.equal(plain.includes("`"), false);
  assert.equal(plain.includes("](http"), false);
  assert.equal(plain.includes("alert"), false);
  assert.ok(plain.includes("Hello"));
  assert.ok(plain.includes("This is bold."));
  assert.ok(plain.includes("link"));
  assert.ok(plain.includes("&"));
  assert.equal(plain, plain.replace(/\s+/g, " ").trim());
});

test("teasers are capped at 320 plain-text characters", () => {
  const teaser = buildPostTeaser("<p>" + "x".repeat(1000) + "</p>");
  assert.equal(teaser.length, POST_TEASER_MAX_CHARS);
  assert.ok(teaser.length <= POST_TEASER_MAX_CHARS);
  assert.equal(teaser, "x".repeat(POST_TEASER_MAX_CHARS));
});

test("redaction never mutates the input post", () => {
  const post = {
    id: "post_mutation",
    kind: "POST",
    body: "word ".repeat(160),
    attachments: [attachment("att_1"), attachment("att_2")],
    collabEntries: [{ id: "c1", content: "secret" }],
  };
  const snapshot = JSON.stringify(post);

  const view = redactPostForViewer(post, undefined);
  assert.notEqual(view, post);
  assert.equal(JSON.stringify(post), snapshot);
  assert.equal(post.body.length > POST_TEASER_MAX_CHARS, true);
  assert.equal(post.attachments.length, 2);
  assert.equal(post.collabEntries.length, 1);
  assert.notEqual(view.attachments, post.attachments);
  assert.notEqual(view.collabEntries, post.collabEntries);
});

test("discovery keeps authenticated truncation but caps anonymous gated body", () => {
  const truncatedBody = "b".repeat(500);
  const post = {
    id: "post_discovery",
    kind: "ARTICLE",
    body: truncatedBody,
    attachments: [attachment()],
  };

  const anon = redactPostForViewer(post, undefined, { discovery: true });
  assert.equal(anon.requiresAuth, true);
  assert.equal(anon.body.length, POST_TEASER_MAX_CHARS);
  assert.deepEqual(anon.attachments, []);

  const authed = redactPostForViewer(post, "usr_viewer", { discovery: true });
  assert.equal(authed.requiresAuth, false);
  assert.equal(authed.body, truncatedBody);
  assert.equal(authed.attachments, post.attachments);
});
