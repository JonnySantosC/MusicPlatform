import { subscribeAudioLevel } from "./audioLevelBridge";
import type { AudioEnvelope } from "./audioEnvelope";
import { BaseBackgroundRender } from "./BaseBackgroundRender";
import backgroundWorkerUrl from "./webWorkerBackground.worker.ts?worker&url";

type WorkerCommand =
  | { type: "init"; canvas: OffscreenCanvas; width: number; height: number; colors: string[] }
  | { type: "resize"; width: number; height: number }
  | { type: "colors"; colors: string[] }
  | { type: "play"; isPlaying: boolean }
  | { type: "beat"; enabled: boolean }
  | ({ type: "audio" } & AudioEnvelope)
  | { type: "pause"; paused: boolean }
  | { type: "coverImage"; imageData: ImageBitmap }
  | { type: "clearCover" }
  | { type: "dispose" };

type WorkerEvent = { type: "disposed" } | { type: "failed" };

let webGl2: boolean | undefined;

function hasWebGl2() {
  if (webGl2 === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2");
    webGl2 = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webGl2;
}

export class WebWorkerBackgroundRender extends BaseBackgroundRender {
  private canvas: HTMLCanvasElement;
  private worker: Worker | null = null;
  private request = 0;
  private controller: AbortController | null = null;
  private unlisten: (() => void) | null = null;
  private beat = false;
  private playing = false;
  /** The cover last asked for, so that asking again does not fetch it again. */
  private cover: string | null = null;

  /** Called once if the worker cannot draw, so something else can. */
  private readonly onFailure: () => void;

  constructor(canvas: HTMLCanvasElement, onFailure: () => void = () => {}, targetFps: number = 60) {
    super(targetFps);
    this.canvas = canvas;
    this.onFailure = onFailure;
  }

  start(colors: string[]) {
    if (!WebWorkerBackgroundRender.isSupported(this.canvas)) {
      console.warn("WebWorker background renderer requires OffscreenCanvas support");
      return;
    }

    this.stop();

    try {
      const offscreen = this.canvas.transferControlToOffscreen();
      this.canvas.dataset.offscreenTransferred = "true";
      const worker = new Worker(backgroundWorkerUrl, { type: "module" });
      this.worker = worker;
      worker.addEventListener("message", (event: MessageEvent<WorkerEvent>) => {
        if (event.data.type === "failed" && this.worker === worker) this.fail();
      });
      // Any error inside the worker, at start or later.
      worker.addEventListener("error", () => {
        if (this.worker === worker) this.fail();
      });
      const command: WorkerCommand = {
        type: "init",
        canvas: offscreen,
        width: this.canvas.clientWidth,
        height: this.canvas.clientHeight,
        colors,
      };
      this.worker.postMessage(command, [offscreen]);
      this.setBeat(this.beat);
    } catch (error) {
      console.error("Failed to initialize web worker renderer", error);
      this.fail();
    }
  }

  private fail() {
    this.worker?.terminate();
    this.worker = null;
    this.onFailure();
  }

  stop() {
    const worker = this.worker;
    this.request++;
    this.controller?.abort();
    this.controller = null;
    this.cover = null;
    this.unlisten?.();
    this.unlisten = null;
    if (!worker) return;

    this.worker = null;
    const finish = () => {
      window.clearTimeout(timer);
      worker.removeEventListener("message", listen);
      worker.terminate();
    };
    const listen = (event: MessageEvent<WorkerEvent>) => {
      if (event.data.type === "disposed") finish();
    };
    const timer = window.setTimeout(finish, 1000);
    worker.addEventListener("message", listen);
    try {
      worker.postMessage({ type: "dispose" });
    } catch (error) {
      console.warn("Failed to release worker renderer cleanly", error);
      finish();
    }
  }

  resize(width: number, height: number) {
    if (this.worker) {
      const command: WorkerCommand = { type: "resize", width, height };
      this.worker.postMessage(command);
    }
  }

  override setPaused(paused: boolean) {
    super.setPaused(paused);
    this.listen();
    if (this.worker) {
      this.worker.postMessage({ type: "pause", paused });
    }
  }

  setPlaying(isPlaying: boolean) {
    this.playing = isPlaying;
    this.listen();
    if (this.worker) {
      this.worker.postMessage({ type: "play", isPlaying });
    }
  }

  setBeat(enabled: boolean) {
    this.beat = enabled;
    this.worker?.postMessage({ type: "beat", enabled });
    this.listen();
  }

  private listen() {
    const enabled = this.beat && this.playing && !this.isPaused && !!this.worker;
    if (enabled === !!this.unlisten) return;
    this.unlisten?.();
    // Only what the worker reads: the spectrum would be copied for nothing.
    this.unlisten = enabled ? subscribeAudioLevel(({ level, bass, onset }) => {
      this.worker?.postMessage({ type: "audio", level, bass, onset });
    }) : null;
  }

  setColors(colors: string[]) {
    if (this.worker) {
      this.worker.postMessage({ type: "colors", colors });
    }
  }

  /**
   * Send the complete artwork for blur and texture mapping onto the mesh.
   * The bitmap is transferred (zero-copy) to the worker thread.
   */
  async setCoverImage(url: string) {
    const worker = this.worker;
    if (!worker || url === this.cover) return;
    this.cover = url;
    const request = ++this.request;
    this.controller?.abort();
    this.controller = new AbortController();
    if (!url) {
      worker.postMessage({ type: "clearCover" });
      return;
    }
    try {
      const response = await fetch(url, { signal: this.controller.signal });
      if (!response.ok) throw new Error(`Artwork HTTP ${response.status}`);
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      if (this.worker !== worker || this.request !== request) {
        bitmap.close();
        return;
      }
      const command: WorkerCommand = { type: "coverImage", imageData: bitmap };
      try {
        worker.postMessage(command, [bitmap]);
      } catch (error) {
        bitmap.close();
        throw error;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.warn("Failed to load cover image for worker renderer", error);
      if (this.worker === worker && this.request === request) {
        this.cover = null; // may be asked for again
        worker.postMessage({ type: "clearCover" });
      }
    }
  }

  static isSupported(canvas: HTMLCanvasElement) {
    return (
      typeof window !== "undefined" &&
      typeof OffscreenCanvas !== "undefined" &&
      typeof canvas.transferControlToOffscreen === "function" &&
      // Checked first: handing the canvas to the worker cannot be undone.
      hasWebGl2()
    );
  }
}
