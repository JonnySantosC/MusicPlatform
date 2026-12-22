import type { IncomingMessage, ServerResponse } from "node:http";

export function createAuraApiMiddleware(options?: {
  lan?: boolean;
}): (req: IncomingMessage, res: ServerResponse, next?: () => void) => Promise<void>;
export function killAllChildren(): void;
export function playlistIdFromUrl(raw: string): string | null;
export function videoIdFromUrl(raw: string): string | null;
