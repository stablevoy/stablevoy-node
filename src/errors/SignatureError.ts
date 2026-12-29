import { StablevoyError } from './StablevoyError.js';

/** A webhook did not pass the signature check; the message says why. Answer such a request with HTTP 401. */
export class SignatureError extends StablevoyError {}
