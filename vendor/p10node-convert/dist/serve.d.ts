export interface Listening {
    url: string;
    close(): Promise<void>;
}
type Handler = (req: Request) => Promise<Response>;
export declare function listen(handler: Handler, opts?: {
    port?: number;
    host?: string;
    maxBytes?: number;
}): Promise<Listening>;
export {};
