import type { Config, Context } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import serverless from 'serverless-http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BLOB_STORE = 'vyapaarvoice-db';
const BLOB_KEY = 'vyapaarvoice.db';
const TMP_DATA_DIR = path.join(os.tmpdir(), 'vyapaarvoice-data');
const TMP_DB_PATH = path.join(TMP_DATA_DIR, 'vyapaarvoice.db');

type SlsHandler = (
  event: Record<string, unknown>,
  context: Record<string, unknown>
) => Promise<{
  statusCode: number;
  headers?: Record<string, string | string[]>;
  multiValueHeaders?: Record<string, string[]>;
  body?: string;
  isBase64Encoded?: boolean;
}>;

let bootPromise: Promise<{ slsHandler: SlsHandler; persistDb: () => Promise<void> }> | null = null;
let persistQueue: Promise<void> = Promise.resolve();

function getDbStore() {
  try {
    return getStore({ name: BLOB_STORE });
  } catch {
    return null;
  }
}

async function ensureBooted(): Promise<{ slsHandler: SlsHandler; persistDb: () => Promise<void> }> {
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    process.env.VYAPAAR_DATA_DIR = TMP_DATA_DIR;
    if (!fs.existsSync(TMP_DATA_DIR)) {
      fs.mkdirSync(TMP_DATA_DIR, { recursive: true });
    }

    const store = getDbStore();
    let hadExistingBlob = false;
    if (store && !fs.existsSync(TMP_DB_PATH)) {
      try {
        const existing = await store.get(BLOB_KEY, { type: 'arrayBuffer' });
        if (existing && existing.byteLength > 0) {
          fs.writeFileSync(TMP_DB_PATH, Buffer.from(existing));
          hadExistingBlob = true;
        }
      } catch {
        // Proceed with initial schema/seed if Blobs read fails
      }
    } else if (fs.existsSync(TMP_DB_PATH)) {
      hadExistingBlob = true;
    }

    const { app } = await import('../../server/index.js');
    const slsHandler = serverless(app, {
      binary: ['audio/*', 'image/*', 'application/octet-stream'],
    }) as unknown as SlsHandler;

    const persistDb = async () => {
      if (!store || !fs.existsSync(TMP_DB_PATH)) return;
      persistQueue = persistQueue
        .then(async () => {
          try {
            const buf = fs.readFileSync(TMP_DB_PATH);
            const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
            await store.set(BLOB_KEY, ab);
          } catch {
            // Avoid failing API response if Blobs write hits transient error
          }
        })
        .catch(() => undefined);
      await persistQueue;
    };

    if (!hadExistingBlob) {
      await persistDb();
    }

    return { slsHandler, persistDb };
  })();

  return bootPromise;
}

export default async (req: Request, context: Context): Promise<Response> => {
  const { slsHandler, persistDb } = await ensureBooted();
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const bodyBuf = hasBody ? Buffer.from(await req.arrayBuffer()) : undefined;

  const headersObj: Record<string, string> = {};
  req.headers.forEach((v, k) => {
    const lk = k.toLowerCase();
    if (lk !== 'host' && lk !== 'content-length' && lk !== 'connection') {
      headersObj[lk] = v;
    }
  });

  const awsEvent = {
    version: '2.0',
    routeKey: '$default',
    rawPath: url.pathname,
    rawQueryString: url.search.startsWith('?') ? url.search.slice(1) : '',
    headers: headersObj,
    queryStringParameters: Object.fromEntries(url.searchParams.entries()),
    requestContext: {
      http: {
        method,
        path: url.pathname,
        sourceIp: context?.ip || '127.0.0.1',
      },
    },
    body: bodyBuf && bodyBuf.length > 0 ? bodyBuf.toString('base64') : undefined,
    isBase64Encoded: Boolean(bodyBuf && bodyBuf.length > 0),
  };

  const out = await slsHandler(awsEvent, (context || {}) as unknown as Record<string, unknown>);

  if (hasBody && (out.statusCode || 200) < 500) {
    await persistDb();
  }

  const resHeaders = new Headers();
  if (out.headers) {
    for (const [k, v] of Object.entries(out.headers)) {
      if (Array.isArray(v)) {
        v.forEach((item) => resHeaders.append(k, String(item)));
      } else if (v !== undefined) {
        resHeaders.set(k, String(v));
      }
    }
  }
  if (out.multiValueHeaders) {
    for (const [k, arr] of Object.entries(out.multiValueHeaders)) {
      arr.forEach((item) => resHeaders.append(k, String(item)));
    }
  }

  const resBody =
    out.body !== undefined
      ? out.isBase64Encoded
        ? Buffer.from(out.body, 'base64')
        : out.body
      : null;

  return new Response(resBody, {
    status: out.statusCode || 200,
    headers: resHeaders,
  });
};

export const config: Config = {
  path: '/api/*',
};
