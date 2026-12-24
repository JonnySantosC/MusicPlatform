// A picture of a few lyric lines, like Spotify's lyric share cards.
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function drawLyricCard(lyrics: string[], title: string, artist: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d")!;
  const background = ctx.createLinearGradient(0, 0, 1080, 1080);
  background.addColorStop(0, "#0f766e");
  background.addColorStop(1, "#1e1b4b");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1080, 1080);

  const font = (size: number, weight: number) => `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.fillStyle = "#ffffff";
  ctx.font = font(62, 800);
  const rows = lyrics.flatMap((line) => wrap(ctx, line, 920)).slice(0, 9);
  let y = 500 - (rows.length * 84) / 2;
  for (const row of rows) {
    ctx.fillText(row, 80, (y += 84));
  }
  ctx.font = font(38, 800);
  ctx.fillText(wrap(ctx, title, 920)[0] ?? "", 80, 950);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = font(30, 500);
  ctx.fillText(`${artist} · Monkey Music`, 80, 1000);
  return canvas;
}
