import assert from "node:assert/strict";
import test from "node:test";
import { downloadOpenverseImage, normalizeOpenverseImages } from "./openverse.provider.js";

const validImage = {
  id: "portrait-1",
  title: "Data centre server racks",
  creator: "Example Creator",
  url: "https://images.example.test/server-racks.jpg",
  foreign_landing_url: "https://commons.wikimedia.org/wiki/File:Server_racks.jpg",
  license: "by",
  license_url: "https://creativecommons.org/licenses/by/4.0/",
  width: 1200,
  height: 2000,
};

test("Openverse results keep commercial-use licenses and discard restricted licenses", () => {
  const results = normalizeOpenverseImages({
    results: [
      validImage,
      { ...validImage, id: "non-commercial", license: "by-nc" },
      { ...validImage, id: "no-derivatives", license: "by-nd" },
      { ...validImage, id: "insecure-url", url: "http://images.example.test/image.jpg" },
      { ...validImage, id: "tiny", width: 160, height: 200 },
    ],
  });

  assert.equal(results.length, 1);
  assert.equal(results[0]?.license, "CC_BY");
  assert.equal(results[0]?.id, "portrait-1");
});

test("Openverse results prefer portrait-friendly images for a vertical reel", () => {
  const results = normalizeOpenverseImages({
    results: [
      { ...validImage, id: "wide", width: 2400, height: 1200 },
      { ...validImage, id: "portrait", width: 1200, height: 2000 },
    ],
  });
  assert.equal(results[0]?.id, "portrait");
});

test("remote image downloader validates HTTPS hosts and file signatures", async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const fetchImpl: typeof fetch = async () => new Response(png, {
    status: 200,
    headers: { "content-type": "image/png", "content-length": String(png.length) },
  });
  const lookupImpl = (async () => [{ address: "93.184.216.34", family: 4 }]) as unknown as typeof import("node:dns/promises").lookup;

  const downloaded = await downloadOpenverseImage("https://images.example.test/asset.png", { fetchImpl, lookupImpl });
  assert.equal(downloaded.mimeType, "image/png");
  assert.deepEqual(downloaded.buffer, png);
});

test("remote image downloader blocks private network destinations before fetching", async () => {
  let fetched = false;
  const fetchImpl: typeof fetch = async () => {
    fetched = true;
    return new Response("unexpected");
  };

  await assert.rejects(
    () => downloadOpenverseImage("https://127.0.0.1/private.png", { fetchImpl }),
    /Private network destinations are not allowed/,
  );
  assert.equal(fetched, false);
});

test("remote image downloader revalidates redirect destinations", async () => {
  let fetchCount = 0;
  const fetchImpl: typeof fetch = async () => {
    fetchCount += 1;
    return new Response(null, { status: 302, headers: { location: "https://127.0.0.1/private.png" } });
  };
  const lookupImpl = (async () => [{ address: "93.184.216.34", family: 4 }]) as unknown as typeof import("node:dns/promises").lookup;

  await assert.rejects(
    () => downloadOpenverseImage("https://images.example.test/redirect.png", { fetchImpl, lookupImpl }),
    /Private network destinations are not allowed/,
  );
  assert.equal(fetchCount, 1);
});
