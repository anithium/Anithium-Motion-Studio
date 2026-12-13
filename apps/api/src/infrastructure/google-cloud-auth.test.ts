import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import test from "node:test";
import {
  createServiceAccountJwtAssertion,
  GoogleCloudAuthenticator,
  type GoogleCloudCredentials,
} from "./google-cloud-auth.js";

function decodeJwtPart(value: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<string, unknown>;
}

test("service-account assertion contains cloud-platform scope and a verifiable RS256 signature", () => {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privateKey = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const publicKey = keys.publicKey;
  const tokenUri = "https://oauth2.googleapis.com/token";
  const assertion = createServiceAccountJwtAssertion({
    type: "service_account",
    client_email: "motion-studio@example.iam.gserviceaccount.com",
    private_key: privateKey,
    token_uri: tokenUri,
  }, 1_800_000_000);
  const [header, claims, signature] = assertion.split(".");
  assert.ok(header && claims && signature);
  assert.deepEqual(decodeJwtPart(header), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(decodeJwtPart(claims), {
    iss: "motion-studio@example.iam.gserviceaccount.com",
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: tokenUri,
    iat: 1_800_000_000,
    exp: 1_800_003_600,
  });
  assert.equal(verify("RSA-SHA256", Buffer.from(header + "." + claims), publicKey, Buffer.from(signature, "base64url")), true);
});

test("Google Cloud authenticator exchanges service-account JWT and caches the token", async () => {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const credentials: GoogleCloudCredentials = {
    type: "service_account",
    project_id: "anithium-test-project",
    client_email: "motion-studio@example.iam.gserviceaccount.com",
    private_key: keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
  let fetchCount = 0;
  const authenticator = new GoogleCloudAuthenticator({
    loadCredentials: async () => credentials,
    now: () => 1_800_000_000_000,
    fetchImpl: async (_input, init) => {
      fetchCount += 1;
      assert.equal(init?.method, "POST");
      const form = new URLSearchParams(String(init?.body ?? ""));
      assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
      assert.ok(form.get("assertion"));
      return new Response(JSON.stringify({ access_token: "cloud-token", expires_in: 3600 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  assert.equal(await authenticator.getProjectId(), "anithium-test-project");
  assert.equal(await authenticator.getAccessToken(), "cloud-token");
  assert.equal(await authenticator.getAccessToken(), "cloud-token");
  assert.equal(fetchCount, 1);
});

test("Google Cloud authenticator refreshes authorized-user ADC credentials", async () => {
  const credentials: GoogleCloudCredentials = {
    type: "authorized_user",
    project_id: "anithium-local-project",
    client_id: "local-client-id",
    client_secret: "local-client-secret",
    refresh_token: "local-refresh-token",
  };
  const authenticator = new GoogleCloudAuthenticator({
    loadCredentials: async () => credentials,
    fetchImpl: async (_input, init) => {
      const form = new URLSearchParams(String(init?.body ?? ""));
      assert.equal(form.get("grant_type"), "refresh_token");
      assert.equal(form.get("client_id"), "local-client-id");
      assert.equal(form.get("refresh_token"), "local-refresh-token");
      return new Response(JSON.stringify({ access_token: "refreshed-token", expires_in: 1800 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  assert.equal(await authenticator.getProjectId(), "anithium-local-project");
  assert.equal(await authenticator.getAccessToken(), "refreshed-token");
});

test("rejects unknown ADC credential types instead of guessing authentication", async () => {
  const authenticator = new GoogleCloudAuthenticator({
    loadCredentials: async () => ({ type: "external_account" }),
    fetchImpl: async () => {
      throw new Error("The token endpoint must not be called.");
    },
  });
  await assert.rejects(
    () => authenticator.getAccessToken(),
    /Use gcloud user Application Default Credentials or a Google service-account JSON file/,
  );
});
