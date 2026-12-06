import { type ConvertOptions, type Converted } from './convert.js';
export interface ConverterOptions {
    /** threads converting at once (default: the number of CPUs); 0 converts on this thread, without time limits */
    workers?: number;
    /** conversions waiting for a thread before more are refused with a `BusyError` (default 100) */
    queue?: number;
    /** bytes of input running and waiting before more are refused with a `BusyError` (default 1 GB; one file is always taken when none is) */
    bytes?: number;
    /** milliseconds a conversion may take before its thread is ended (default 120000; 0: no limit) */
    timeout?: number;
    /** megabytes of JavaScript heap a thread may use (Node only: Bun has no such limit) */
    memory?: number;
}
/** the conversion took longer than `timeout` */
export declare class TimeoutError extends Error {
    constructor(ms: number);
}
/** the thread converting the file stopped (out of memory, a crash) */
export declare class ThreadError extends Error {
    constructor(message: string);
}
/** every thread is busy and the queue is full */
export declare class BusyError extends Error {
    constructor();
}
/** Converts files on a pool of worker threads, one file per thread at a time. */
export declare class Converter {
    readonly workers: number;
    readonly timeout: number;
    private readonly queueMax;
    private readonly bytesMax;
    private readonly memory?;
    /** input bytes of the conversions running and waiting */
    private bytes;
    private tasks;
    private readonly idle;
    private readonly busy;
    private readonly waiting;
    private seq;
    private closed;
    constructor(opts?: ConverterOptions);
    /** conversions running and waiting */
    get load(): {
        running: number;
        queued: number;
    };
    convert(data: Uint8Array, opts?: ConvertOptions): Promise<Converted>;
    /** the next conversion waiting, its abort listener gone */
    private dequeue;
    /** ends every thread; conversions under way and waiting are rejected */
    close(): Promise<void>;
    private spawn;
    private run;
    /** the thread is done with its task: it takes the next one, or waits */
    private release;
    private next;
    /** ends a thread in the middle of its conversion; a new one takes the queue on */
    private kill;
    private discard;
    private end;
}
