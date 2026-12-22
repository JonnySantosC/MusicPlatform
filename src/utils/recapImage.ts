// Draws the recap as a picture to keep or share. Text only, so it always works.
export interface RecapPicture {
  period: string;
  minutes: number;
  plays: number;
  songs: { title: string; artist: string }[];
  artists: { name: string }[];
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let short = text;
  while (short && ctx.measureText(`${short}…`).width > width) short = short.slice(0, -1);
  return `${short}…`;
}

export function drawRecap(data: RecapPicture) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d")!;

  const background = ctx.createLinearGradient(0, 0, 1080, 1350);
  background.addColorStop(0, "#3a1c71");
  background.addColorStop(0.55, "#8e2a6b");
  background.addColorStop(1, "#0f1024");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1080, 1350);

  const write = (text: string, x: number, y: number, size: number, weight = 700, alpha = 1) => {
    ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.fillText(fit(ctx, text, 1080 - x - 80), x, y);
  };

  write("Aura Recap", 80, 140, 84, 800);
  write(data.period, 80, 200, 38, 600, 0.75);
  write(data.minutes.toLocaleString(), 80, 350, 120, 800);
  write(data.minutes === 1 ? "minute listened" : "minutes listened", 80, 405, 36, 600, 0.75);
  write(`${data.plays.toLocaleString()} play${data.plays === 1 ? "" : "s"}`, 80, 460, 36, 600, 0.75);

  write("Top songs", 80, 570, 44, 800);
  data.songs.slice(0, 5).forEach((song, i) => {
    write(`${i + 1}  ${song.title}`, 80, 640 + i * 78, 38);
    write(song.artist, 126, 672 + i * 78, 26, 500, 0.65);
  });

  write("Top artists", 80, 1070, 44, 800);
  data.artists.slice(0, 3).forEach((artist, i) => write(`${i + 1}  ${artist.name}`, 80, 1140 + i * 58, 38));
  return canvas;
}

export function saveCanvas(canvas: HTMLCanvasElement, fileName: string) {
  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) return resolve(false);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      resolve(true);
    }, "image/png");
  });
}
