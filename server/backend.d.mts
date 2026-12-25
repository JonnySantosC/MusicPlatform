import type { IncomingMessage, ServerResponse } from "node:http";

export function createMonkeyApiMiddleware(options?: {
  lan?: boolean;
  lanKey?: string | null;
}): (req: IncomingMessage, res: ServerResponse, next?: () => void) => Promise<void>;
export function killAllChildren(): void;
export function downloaderReady(): Promise<void>;
export function isDeleted(root: string): boolean;
export function keepUnpacked(dir: string, options?: unknown): boolean;
export function installedHere(env?: Record<string, string | undefined>, platform?: string): boolean;
export function updateYtDlp(run?: unknown): Promise<boolean>;
export function keepYtDlpFresh(stamp: string, run?: unknown): void;
export function playlistIdFromUrl(raw: string): string | null;
export function videoIdFromUrl(raw: string): string | null;
export function isGone(message: unknown): boolean;
export function isAllowedLocalPath(filePath: string, roots?: Iterable<string>): boolean;
