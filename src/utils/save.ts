// Saving a file works differently in a browser and in the Android app.
import { isAndroidApp } from "../android";

export function saveBlob(fileName: string, blob: Blob): Promise<boolean> {
  if (isAndroidApp()) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = String(reader.result).split(",")[1] ?? "";
        resolve(window.MonkeyAndroid!.saveFile(fileName, blob.type || "application/octet-stream", base64));
      };
      reader.onerror = () => resolve(false);
      reader.readAsDataURL(blob);
    });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return Promise.resolve(true);
}
