import assert from "node:assert/strict";
import { parseClinicalTriage, buildSrt, buildSignSpeakUploadForm, toAslGlossPreview, CLINICAL_SCENARIOS } from "../public/app.js";
import { onRequest } from "../functions/api/sign-speak/[[path]].js";

// 1. Clinical Triage Parser tests
const chest = parseClinicalTriage(CLINICAL_SCENARIOS["chest-pain"].text);
assert.equal(chest.isUrgent, true);
assert.equal(chest.painScore, 8);
assert.equal(chest.allergy.toLowerCase(), "penicillin");
assert.ok(chest.redFlags.length >= 2);

const peds = parseClinicalTriage(CLINICAL_SCENARIOS["pediatric-fever"].text);
assert.equal(peds.painScore, 6);
assert.equal(peds.allergy, "NKDA (None)");

// 2. SRT export format
const srt = buildSrt(CLINICAL_SCENARIOS["chest-pain"].segments);
assert.ok(srt.includes("00:00:00,000 --> 00:00:04,600"));
assert.ok(srt.includes("penicillin"));

// 3. Sign-Speak FormData field order (purpose MUST come before file)
const form = buildSignSpeakUploadForm(new Blob(["test"]), "sample.mp4");
const keys = [...form.keys()];
assert.deepEqual(keys, ["purpose", "file"]);
assert.equal(form.get("purpose"), "input");

// 4. ASL gloss preview
assert.equal(toAslGlossPreview("The nurse is checking your vitals now."), "NURSE · CHECKING · YOUR · VITALS · NOW");

// 5. Cloudflare Pages Function health & security guard
const healthResp = await onRequest({
  request: new Request("https://clearward.pages.dev/api/sign-speak/health", { method: "GET" }),
  env: {},
  params: { path: ["health"] }
});
assert.equal(healthResp.status, 200);
const healthJson = await healthResp.json();
assert.equal(healthJson.ok, true);
assert.equal(healthJson.hasServerKey, false);

const forbiddenResp = await onRequest({
  request: new Request("https://clearward.pages.dev/api/sign-speak/admin/api_keys", { method: "GET" }),
  env: { SIGN_SPEAK_API_KEY: "s8k_sk_test" },
  params: { path: ["admin", "api_keys"] }
});
assert.equal(forbiddenResp.status, 403);

console.log("ALL CLEARWARD IRIS 5 TESTS PASSED (5/5)");
