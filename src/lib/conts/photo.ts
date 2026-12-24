"use client";
// A photo IR gives a SKU itself (the user, 2026-12-24: "我要在crm能加，不影响erp"): shrunk in the browser, then into Quote settings' own
// picture bucket under the editor's session. The bucket's policies decide: Product List · Edit writes, whoever quotes reads.
import { createClient } from "@/lib/supabase/client";
import { fileRoute } from "@/lib/storage/browser";

const BUCKET = "ir-quote", EDGE = 1000, MAX = 25 * 1024 * 1024;

/** The size a picture is kept at: its longer side at most 1000 px, never enlarged. */
export function fitWithin(w: number, h: number, edge = EDGE): [number, number] {
  const k = Math.min(1, edge / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) throw new Error("This picture could not be opened. Use a JPG, PNG or WebP.");
  const canvas = document.createElement("canvas"), [w, h] = fitWithin(bitmap.width, bitmap.height);
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("This picture could not be opened. Try another browser.");
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bitmap, 0, 0, w, h); bitmap.close();
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/jpeg", 0.86));
  if (!blob) throw new Error("This picture could not be opened. Use a JPG, PNG or WebP.");
  return blob;
}

/** Keeps the picture and answers its address in this app (/files/ir-quote/…). */
export async function uploadSkuPhoto(file: File): Promise<string> {
  if (file.size > MAX) throw new Error("The picture is over 25 MB. Choose a smaller one.");
  const db = createClient(), { data } = await db.auth.getUser();
  if (!data.user) throw new Error("Sign in again to upload.");
  const path = `config/${data.user.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await db.storage.from(BUCKET).upload(path, await shrink(file), { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error("The picture could not be uploaded. Check the connection and try again.");
  return fileRoute(BUCKET, path);
}
