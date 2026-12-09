import { EventEmitter } from "node:events";
import { Readable, Writable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import expressApp from "../../../server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type HeaderValue = string | number | string[];

class ExpressResponse extends Writable {
  private readonly responseHeaders = new Map<string, HeaderValue>();
  private didSendHeaders = false;
  statusCode = 200;
  statusMessage = "OK";
  locals: Record<string, unknown> = {};

  constructor(private readonly streamController: ReadableStreamDefaultController<Uint8Array>, private readonly onFirstWrite: () => void) {
    super();
  }

  _write(chunk: Buffer | string, encoding: BufferEncoding, callback: (error?: Error | null) => void) {
    try {
      this.didSendHeaders = true;
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
      this.streamController.enqueue(new Uint8Array(bytes));
      this.onFirstWrite();
      callback();
    } catch (error) {
      callback(error as Error);
    }
  }

  _final(callback: (error?: Error | null) => void) {
    try {
      this.streamController.close();
      callback();
    } catch (error) {
      callback(error as Error);
    }
  }

  setHeader(name: string, value: HeaderValue) { this.responseHeaders.set(name.toLowerCase(), value); return this; }
  getHeader(name: string) { return this.responseHeaders.get(name.toLowerCase()); }
  hasHeader(name: string) { return this.responseHeaders.has(name.toLowerCase()); }
  removeHeader(name: string) { this.responseHeaders.delete(name.toLowerCase()); }
  getHeaders() { return Object.fromEntries(this.responseHeaders.entries()); }
  getHeaderNames() { return Array.from(this.responseHeaders.keys()); }
  get headersSent() { return this.didSendHeaders; }
  get finished() { return this.writableEnded; }
  flushHeaders() { this.didSendHeaders = true; this.onFirstWrite(); }

  writeHead(statusCode: number, statusMessageOrHeaders?: string | Record<string, HeaderValue>, headers?: Record<string, HeaderValue>) {
    this.statusCode = statusCode;
    if (typeof statusMessageOrHeaders === "string") {
      this.statusMessage = statusMessageOrHeaders;
      if (headers) Object.entries(headers).forEach(([key, value]) => this.setHeader(key, value));
    } else if (statusMessageOrHeaders) {
      Object.entries(statusMessageOrHeaders).forEach(([key, value]) => this.setHeader(key, value));
    }
    this.didSendHeaders = true;
    return this;
  }
}

async function dispatch(request: NextRequest) {
  const url = new URL(request.url);
  const body = ["GET", "HEAD"].includes(request.method) ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
  const headers = Object.fromEntries(request.headers.entries());
  if (!headers.host) headers.host = url.host;
  const socket = Object.assign(new EventEmitter(), {
    remoteAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
    encrypted: url.protocol === "https:",
    setTimeout: () => socket,
    destroy: () => socket.emit("close")
  });

  const incoming = Readable.from(body.length ? [body] : []) as any;
  Object.assign(incoming, {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    rawHeaders: Object.entries(headers).flatMap(([key, value]) => [key, value]),
    httpVersion: "1.1",
    httpVersionMajor: 1,
    httpVersionMinor: 1,
    socket,
    connection: socket,
    complete: true,
    aborted: false,
    trailers: {},
    rawTrailers: []
  });

  let resolveStarted!: () => void;
  let rejectStarted!: (error: Error) => void;
  let started = false;
  const startedPromise = new Promise<void>((resolve, reject) => {
    resolveStarted = resolve;
    rejectStarted = reject;
  });
  let outgoingRef: ExpressResponse | null = null;
  const responseStream = new ReadableStream<Uint8Array>({
    start(controller) {
      const outgoing = new ExpressResponse(controller, () => {
        if (!started) { started = true; resolveStarted(); }
      }) as any;
      outgoingRef = outgoing;
      outgoing.socket = socket;
      outgoing.connection = socket;
      outgoing.once("finish", () => {
        if (!started) { started = true; resolveStarted(); }
      });
      outgoing.once("error", (error: Error) => {
        if (!started) { started = true; rejectStarted(error); }
        else { try { controller.error(error); } catch { /* stream already closed */ } }
      });
      try {
        (expressApp as unknown as { handle: (req: unknown, res: unknown) => void }).handle(incoming, outgoing);
      } catch (error) {
        if (!started) { started = true; rejectStarted(error as Error); }
        else { try { controller.error(error); } catch { /* stream already closed */ } }
      }
    }
  });

  // Wait only until Express has produced its first bytes (or completed an empty response).
  // The response body then streams directly to the client instead of buffering until the
  // model finishes, which keeps SSE chat visibly responsive.
  await startedPromise;

  const responseHeaders = new Headers();
  for (const [name, value] of Object.entries(outgoingRef?.getHeaders() || {})) {
    if (name === "transfer-encoding" || value === undefined) continue;
    if (Array.isArray(value)) value.forEach((item) => responseHeaders.append(name, String(item)));
    else responseHeaders.set(name, String(value));
  }
  const status = outgoingRef?.statusCode || 200;
  const noBody = request.method === "HEAD" || [204, 304].includes(status);
  return new NextResponse(noBody ? null : responseStream, { status, headers: responseHeaders });
}

export const GET = dispatch;
export const HEAD = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
export const OPTIONS = dispatch;
