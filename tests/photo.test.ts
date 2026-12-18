import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { normalizePhoto, PhotoError, MAX_UPLOAD_BYTES } from "../lib/photo";
import { readMemoryForm, MemoryFormError } from "../lib/memory-form";

test("uploads are oriented, bounded, and stripped of embedded metadata", async () => {
  const original = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#ebc09b" } })
    .withMetadata({ orientation: 6 }).withExifMerge({ IFD0: { Artist: "private fixture author" } }).jpeg().toBuffer();
  const photo = await normalizePhoto(new File([new Uint8Array(original)], "sensitive-filename.jpg", { type: "image/jpeg" }));
  const metadata = await sharp(photo.bytes).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 800);
  assert.equal(metadata.height, 1600);
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.orientation, undefined);
  assert.equal(metadata.iptc, undefined);
  assert.equal(metadata.xmp, undefined);
  assert.equal(photo.contentType, "image/webp");
});

test("untrusted file labels cannot turn scripts or invalid data into photos", async () => {
  for (const content of ["not an image", '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" /></svg>']) {
    await assert.rejects(() => normalizePhoto(new File([content], "photo.jpg", { type: "image/jpeg" })), PhotoError);
  }
  await assert.rejects(() => normalizePhoto(new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "large.jpg", { type: "image/jpeg" })), PhotoError);
});

function formRequest(form: FormData) {
  return new Request("https://manitto.example/api/memories", { method: "POST", body: form });
}
function validForm() {
  const form = new FormData();
  form.set("title", "  따뜻한 커피 한 잔  ");
  form.set("note", "  회의 전에 몰래 놓아 두었어요.  ");
  form.set("happenedOn", "2026-11-10");
  return form;
}

test("a text-only memory stays valid without a photo", async () => {
  const form = await readMemoryForm(formRequest(validForm()));
  assert.deepEqual(form.input, { title: "따뜻한 커피 한 잔", note: "회의 전에 몰래 놓아 두었어요.", happenedOn: "2026-11-10" });
  assert.equal(form.photo, null);
  assert.equal(form.removePhoto, false);
});

test("multipart cannot inject a recipient, duplicate a field, or request conflicting photo changes", async () => {
  const recipient = validForm(); recipient.set("recipient", "누군가");
  const duplicate = validForm(); duplicate.append("title", "another title");
  const conflict = validForm(); conflict.set("photo", new File(["test"], "image.jpg", { type: "image/jpeg" })); conflict.set("removePhoto", "true");
  for (const form of [recipient, duplicate, conflict]) await assert.rejects(() => readMemoryForm(formRequest(form)), MemoryFormError);
});

test("upload byte limits are enforced without trusting Content-Length", async () => {
  const form = validForm();
  form.set("photo", new File([new Uint8Array(2 * 1024 * 1024 + 1)], "photo.jpg", { type: "image/jpeg" }));
  const encoded = formRequest(form);
  const request = new Request(encoded.url, { method: "POST", body: await encoded.arrayBuffer(),
    headers: { "content-type": encoded.headers.get("content-type")!, "content-length": "1" } });
  await assert.rejects(() => readMemoryForm(request), { status: 413 });
});
