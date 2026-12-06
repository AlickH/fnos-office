import { type Converter } from './pool.js';
export interface ServiceOptions {
    /** largest request body, in bytes (default 100 MB): larger requests are answered 413 */
    maxBytes?: number;
    /** files in one request (default 20) */
    maxFiles?: number;
    /** bytes of request bodies held at once, being read or converted (default 1 GB): past it requests are answered 503 */
    maxPending?: number;
    /** the version `/version` answers */
    version?: string;
}
/** A `fetch` handler serving the conversion routes; conversions run on `converter`. */
export declare function createHandler(converter: Converter, opts?: ServiceOptions): (req: Request) => Promise<Response>;
