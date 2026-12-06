/** the formats a file is converted to: an Office file, or the text of the document */
export type Target = 'docx' | 'xlsx' | 'pptx' | 'pdf' | 'txt' | 'md' | 'html' | 'csv' | 'tsv';
export declare const TARGETS: readonly Target[];
/** what a file opens as: a document, a workbook or a presentation */
export type Kind = 'docx' | 'xlsx' | 'pptx';
/** what each kind of document can be written as; the first is what it opens as (`docx` for a .doc, an .odt, a .md…) */
export declare const WRITES: Record<Kind, readonly Target[]>;
export interface ConvertOptions {
    /** the format to write (default: the Office format the file opens as: `docx` for a .doc, `xlsx` for a .csv…) */
    to?: Target;
    /** the file's name: its extension helps tell the format of text files (.md, .csv, .puml…) and names the result */
    name?: string;
    /** CSV / TSV output: the sheet written (its index or its name; default the sheet the file was saved on) */
    sheet?: number | string;
    /** text files: the encoding the bytes are read in (a `TextDecoder` label), instead of a guess */
    encoding?: string;
    /** the file is source code in this language ("typescript", "py"…), whatever its name says */
    language?: string;
    /** bytes the file written may have (default 1 GB): a larger one fails with a `ConvertError` `too-large` */
    maxOutput?: number;
    /** bytes a gzip-compressed input (.csv.gz, .svgz) may unpack to (default 1 GB) */
    maxUnpacked?: number;
    /** gives up the conversion: the promise rejects with an `AbortError` */
    signal?: AbortSignal;
}
export interface Converted {
    data: Uint8Array;
    /** the name the file is given: the input's, with the extension of what was written */
    name: string;
    /** the file's MIME type */
    type: string;
    /** the format written; an Office file may keep its own variant (`docm`, `xltx`…) */
    ext: string;
    /** what the file opened as */
    kind: Kind;
    /** the format the file was read from when it is not an Office Open XML file ('doc', 'odt', 'pages', 'csv', 'markdown'…) */
    from?: string;
    /** what the document lost on the way (more columns than a sheet holds…) */
    warnings: string[];
}
/** A request the converter cannot do (a format it does not write, from this kind of document): the HTTP service answers 400 / 501 */
export declare class ConvertError extends Error {
    readonly code: 'unsupported' | 'not-implemented' | 'too-large';
    constructor(message: string, code: 'unsupported' | 'not-implemented' | 'too-large');
}
/** `to` read from a request or a command line: lower case, without a dot; null when it names no format */
export declare function targetOf(s: string | null | undefined): Target | null;
/** Converts one file: opens it, waits until it is read whole, writes it as `to`. */
export declare function convert(input: Uint8Array | ArrayBuffer | Blob, opts?: ConvertOptions): Promise<Converted>;
