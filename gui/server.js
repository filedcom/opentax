'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const opentax = require('./src/opentax');

const PORT = Number(process.env.PORT) || 3456;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new opentax.OpenTaxError('Request body too large', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new opentax.OpenTaxError('Invalid JSON request body', 400));
      }
    });
    req.on('error', reject);
  });
}

async function serveStatic(res, pathname) {
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, relPath);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }
  try {
    const content = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch (err) {
    if (err.code === 'ENOENT') {
      // Fallback to index.html for unknown frontend routes
      try {
        const html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
      } catch {
        sendJson(res, 404, { error: 'Not found' });
      }
    } else {
      sendJson(res, 500, { error: 'Failed to read static asset' });
    }
  }
}

async function handleApi(req, res, urlObj) {
  const method = req.method || 'GET';
  const pathname = urlObj.pathname;
  const parts = pathname.split('/').filter(Boolean); // ['api', ...]

  // GET /api/health
  if (method === 'GET' && pathname === '/api/health') {
    const version = await opentax.getVersion();
    return sendJson(res, 200, { ok: true, version });
  }

  // GET /api/nodes
  if (method === 'GET' && pathname === '/api/nodes') {
    const catalog = await opentax.getNodeCatalog();
    return sendJson(res, 200, catalog);
  }

  // GET /api/nodes/:nodeType/schema
  if (method === 'GET' && parts.length === 4 && parts[1] === 'nodes' && parts[3] === 'schema') {
    const nodeType = decodeURIComponent(parts[2]);
    const year = Number(urlObj.searchParams.get('year')) || 2025;
    const schema = await opentax.getNodeSchema(nodeType, year);
    return sendJson(res, 200, schema);
  }

  // GET /api/returns
  if (method === 'GET' && pathname === '/api/returns') {
    const returns = await opentax.listReturns();
    return sendJson(res, 200, { returns });
  }

  // POST /api/returns
  if (method === 'POST' && pathname === '/api/returns') {
    const body = await readJsonBody(req);
    const created = await opentax.createReturn(body);
    return sendJson(res, 201, created);
  }

  // Routes starting with /api/returns/:id
  if (parts[1] === 'returns' && parts[2]) {
    const returnId = decodeURIComponent(parts[2]);

    // GET /api/returns/:id
    if (method === 'GET' && parts.length === 3) {
      const details = await opentax.getReturnDetails(returnId);
      return sendJson(res, 200, details);
    }

    // DELETE /api/returns/:id
    if (method === 'DELETE' && parts.length === 3) {
      const result = await opentax.deleteReturn(returnId);
      return sendJson(res, 200, result);
    }

    // POST /api/returns/:id/forms
    if (method === 'POST' && parts.length === 4 && parts[3] === 'forms') {
      const body = await readJsonBody(req);
      const result = await opentax.addForm(returnId, body.nodeType, body.data);
      return sendJson(res, 201, result);
    }

    // PUT /api/returns/:id/forms/:entryId
    if (method === 'PUT' && parts.length === 5 && parts[3] === 'forms') {
      const entryId = decodeURIComponent(parts[4]);
      const body = await readJsonBody(req);
      const result = await opentax.updateForm(returnId, entryId, body.data);
      return sendJson(res, 200, result);
    }

    // DELETE /api/returns/:id/forms/:entryId
    if (method === 'DELETE' && parts.length === 5 && parts[3] === 'forms') {
      const entryId = decodeURIComponent(parts[4]);
      const result = await opentax.deleteForm(returnId, entryId);
      return sendJson(res, 200, result);
    }

    // POST /api/returns/:id/validate
    if (method === 'POST' && parts.length === 4 && parts[3] === 'validate') {
      const result = await opentax.validateReturn(returnId);
      return sendJson(res, 200, result);
    }

    // POST /api/returns/:id/export
    if (method === 'POST' && parts.length === 4 && parts[3] === 'export') {
      const body = await readJsonBody(req);
      const result = await opentax.exportReturn(returnId, body);
      return sendJson(res, 200, result);
    }

    // GET /api/returns/:id/exports/:filename
    if (method === 'GET' && parts.length === 5 && parts[3] === 'exports') {
      const filename = decodeURIComponent(parts[4]);
      const { buffer, contentType } = await opentax.getExportFile(returnId, filename);
      const download = urlObj.searchParams.get('download') === '1';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': buffer.length,
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
      });
      res.end(buffer);
      return;
    }

    // POST /api/returns/:id/attach
    if (method === 'POST' && parts.length === 4 && parts[3] === 'attach') {
      const body = await readJsonBody(req);
      const result = await opentax.attachFile(returnId, body);
      return sendJson(res, 200, result);
    }
  }

  return sendJson(res, 404, { error: `Unknown API route: ${method} ${pathname}` });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else {
      await serveStatic(res, urlObj.pathname);
    }
  } catch (err) {
    const status = err.statusCode || 500;
    sendJson(res, status, {
      error: err.message || 'Internal Server Error',
      details: err.details || undefined,
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`OpenTax 1040 GUI running at http://${HOST}:${PORT}`);
});
