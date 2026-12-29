const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids are UUIDs; anything else (such as "..") could make the request reach another path with your key. `what` starts the message of the error. */
export function checkUuid(value: unknown, what: string): void {
  if (typeof value !== 'string' || !UUID.test(value)) throw new RangeError(`${what}, like 7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d`);
}
