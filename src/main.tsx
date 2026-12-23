// Must stay first: it has to run before any audio element is created.
import "./prodApiPatch";
import { startDeviceCopy } from "./deviceCopy";

// Saved users are put back, if need be, before anything reads them.
void startDeviceCopy().finally(() => import("./boot"));
