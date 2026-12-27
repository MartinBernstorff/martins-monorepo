import { z } from "zod";
import { encodePhoto } from "@/entities/recipe";
import type { Base64Photo } from "@/shared/api";
import type { RemotePhotoUrl } from "../model/recipe-draft";

const JPEG = "image/jpeg";
const JPEG_QUALITY = 0.9;

const ProxiedPhotoUrlSchema = z.string().startsWith("/image?").brand<"ProxiedPhotoUrl">();
type ProxiedPhotoUrl = z.infer<typeof ProxiedPhotoUrlSchema>;

export function proxiedPhotoUrl(url: RemotePhotoUrl): ProxiedPhotoUrl {
  return ProxiedPhotoUrlSchema.parse(`/image?${new URLSearchParams({ url }).toString()}`);
}

async function toJpeg(image: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("This browser cannot convert the photo.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) reject(new Error("Could not convert the photo to JPEG."));
        else resolve(blob);
      },
      JPEG,
      JPEG_QUALITY,
    );
  });
}

export async function fetchPhoto(url: RemotePhotoUrl): Promise<Base64Photo> {
  const response = await fetch(proxiedPhotoUrl(url));
  if (!response.ok) {
    const reason = await response.text().catch(() => "");
    throw new Error(
      reason === "" ? `The photo could not be fetched (${response.status}).` : reason,
    );
  }
  const image = await response.blob();
  return encodePhoto(image.type === JPEG ? image : await toJpeg(image));
}
