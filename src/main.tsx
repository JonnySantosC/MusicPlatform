// These two must stay first: storage is checked before anything reads it, and the
// patch runs before any audio element is created.
import { storageBlocked } from "./storageGuard";
import "./prodApiPatch";
import { startDeviceCopy } from "./deviceCopy";
import { applyPendingReset } from "./reset";

// A reset asked for in Settings happens now, before anything is read.
applyPendingReset(window.localStorage);

// Saved users are put back, if need be, before anything reads them. With storage
// blocked nothing here can be trusted as theirs, so the copy is left as it is.
void (storageBlocked ? Promise.resolve() : startDeviceCopy()).finally(() => import("./boot"));
