import { EventEmitter } from "node:events";
import { Readable, Writable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import expressApp from "../../../server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type HeaderValue = string | number | string[];

class ExpressResponse extends Writable {
  readonly chunks: Buffer[] = [];
  private readonly responseHeaders = new Map<string, HeaderValue>();
  private didSendHeaders = false;
  statusCode = 200;
  statusMessage = "OK";
  locals: Record<string, unknown> = {};

  _write(chunk: Buffer | string, encoding: BufferEncoding, callback: (error?: Error | null) => void) {
    this.didSendHeaders = true;
    this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
    callback();
  }

  setHeader(name: string, value: HeaderValue) {
    this.responseHeaders.set(name.toLowerCase(), value);
    return this;
  }

  getHeader(name: string) { return this.responseHeaders.get(name.toLowerCase()); }
  hasHeader(name: string) { return this.responseHeaders.has(name.toLowerCase()); }
  removeHeader(name: string) { this.responseHeaders.delete(name.toLowerCase()); }
  getHeaders() { return Object.fromEntries(this.responseHeaders.entries()); }
  getHeaderNames() { return Array.from(this.responseHeaders.keys()); }
  get headersSent() { return this.didSendHeaders; }
  get finished() { return this.writableEnded; }

  flushHeaders() { this.didSendHeaders = true; }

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

  const outgoing = new ExpressResponse() as any;
  outgoing.socket = socket;
  outgoing.connection = socket;

  await new Promise<void>((resolve, reject) => {
    outgoing.once("finish", resolve);
    outgoing.once("error", reject);
    try {
      (expressApp as unknown as { handle: (req: unknown, res: unknown) => void }).handle(incoming, outgoing);
    } catch (error) {
      reject(error);
    }
  });

  const responseHeaders = new Headers();
  for (const [name, value] of Object.entries(outgoing.getHeaders())) {
    if (name === "transfer-encoding" || value === undefined) continue;
    if (Array.isArray(value)) value.forEach((item) => responseHeaders.append(name, String(item)));
    else responseHeaders.set(name, String(value));
  }

  const noBody = request.method === "HEAD" || [204, 304].includes(outgoing.statusCode);
  const output = Buffer.concat(outgoing.chunks);
  const responseBody = noBody ? null : output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer;
  return new NextResponse(responseBody, { status: outgoing.statusCode, headers: responseHeaders });
}

export const GET = dispatch;
export const HEAD = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
export const OPTIONS = dispatch;
