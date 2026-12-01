export class AppError extends Error {
  readonly isAppError = true;
  constructor(message: string, public status = 400) { super(message); }
}
/** Flag check, not instanceof: the shared repository can throw from another route bundle's copy of this class. */
export const isAppError = (e: unknown): e is AppError => !!e && typeof e === "object" && (e as AppError).isAppError === true;
export const notFound = (what: string) => new AppError(`${what} not found`, 404);
