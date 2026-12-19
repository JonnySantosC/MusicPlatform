export function createAuraApiMiddleware(): (
  req: unknown,
  res: unknown,
  next?: () => void
) => Promise<void> | void;