import type { IncomingMessage, ServerResponse } from "node:http";

export function loadKey(file: string): string;
export function createLanGate(key: string, options?: { manifestFile?: string }): (req: IncomingMessage, res: ServerResponse) => boolean;
export function isLoopbackAddress(address: string | undefined): boolean;
