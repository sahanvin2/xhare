import assert from "node:assert/strict";
import test from "node:test";
import { allowsActivityEmail, allowsNotification, escapeEmailHtml, hasVerifiedActivityEmail } from "./notification-policy";

test("Activity emails always respect email opt-out", () => {
  for (const type of ["LIKE", "MESSAGE", "CREATOR_UPDATE", "ANNOUNCEMENT", "INACTIVITY_REMINDER"]) {
    assert.equal(allowsActivityEmail(type, { emailDigest: false }), false);
  }
});

test("Promotions preference controls creator updates, announcements and reminders", () => {
  for (const type of ["CREATOR_UPDATE", "ANNOUNCEMENT", "INACTIVITY_REMINDER"]) {
    assert.equal(allowsNotification(type, { promotions: false }), false);
    assert.equal(allowsActivityEmail(type, { promotions: false, emailDigest: true }), false);
  }
});

test("Interaction preferences apply to jobs that bypass the API dispatcher", () => {
  assert.equal(allowsNotification("LIKE", { likes: false }), false);
  assert.equal(allowsNotification("COMMENT_LIKE", { likes: false }), false);
  assert.equal(allowsNotification("MESSAGE", { messages: false }), false);
  assert.equal(allowsNotification("SYSTEM", { system: false }), true);
});

test("Display names, subjects and content are escaped in activity emails", () => {
  const result = escapeEmailHtml('<script>alert("x")</script> & \'');
  assert.equal(result, '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;');
});

test("Activity emails require a verified address and exclude demo or unverified users", () => {
  assert.equal(hasVerifiedActivityEmail("demo@example.com", null, []), false);
  assert.equal(hasVerifiedActivityEmail("person@gmail.com", null, [{ provider: "google", scope: "different@gmail.com" }]), false);
  assert.equal(hasVerifiedActivityEmail("person@gmail.com", null, [{ provider: "google", scope: "person@gmail.com" }]), true);
  assert.equal(hasVerifiedActivityEmail("person@example.com", "1", []), true);
});
