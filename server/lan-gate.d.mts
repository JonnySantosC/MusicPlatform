import type { IncomingMessage, ServerResponse } from "node:http";

export function loadKey(file: string): string;
export function createLanGate(key: string, options?: { manifestFile?: string }): (req: IncomingMessage, res: ServerResponse) => boolean;
export function forget(wrong: Map<string, number[]>, now: number, most?: number): void;
export function isLoopbackAddress(address: string | undefined): boolean;
export declare const OPEN_FILES: Set<string>;
