// Every picture that goes with a note (the screenshot, pasted or attached ones) is made small enough
// for NoteTree: JPEG, longest edge 1600 px, at most 1.2 MB each (four stay under 5 MB together).

export const MAX_PICTURES = 4;
const EDGE = 1600;
const MOST = 1_200_000;

export interface Picture { id: string; blob: Blob; url: string; width: number; height: number }

const encode = (c: HTMLCanvasElement, quality: number) => new Promise<Blob>((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('picture failed'))), 'image/jpeg', quality));

export async function makePicture(source: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(source);
  const canvas = document.createElement('canvas');
  try {
    for (let edge = EDGE; ; edge = Math.round(edge * 0.75)) {
      const k = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * k));
      canvas.height = Math.max(1, Math.round(bitmap.height * k));
      const pen = canvas.getContext('2d')!;
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const q of [0.86, 0.72]) {
        const blob = await encode(canvas, q);
        if (blob.size <= MOST || edge < 500) return { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height };
      }
    }
  } finally {
    bitmap.close();
  }
}

export const dataUrl = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const f = new FileReader();
    f.onload = () => done(f.result as string);
    f.onerror = () => fail(f.error);
    f.readAsDataURL(blob);
  });

/** the image files in a paste or a drop */
export const imagesIn = (data: DataTransfer | null) => Array.from(data?.files ?? []).filter((f) => /^image\/(png|jpe?g|webp|gif)$/.test(f.type));
