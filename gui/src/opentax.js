'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');

const execFileAsync = promisify(execFile);

const GUI_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = process.env.OPENTAX_CWD
  ? path.resolve(process.env.OPENTAX_CWD)
  : path.resolve(GUI_ROOT, '..');
const STATE_RETURNS_DIR = path.join(PROJECT_ROOT, '.state', 'returns');

function resolveCliCommand() {
  if (process.env.OPENTAX_BIN) {
    return { cmd: process.env.OPENTAX_BIN, prefixArgs: [] };
  }
  const candidateBins = [
    path.join(PROJECT_ROOT, 'bin', 'opentax'),
    path.join(PROJECT_ROOT, 'opentax'),
    path.join(GUI_ROOT, 'bin', 'opentax'),
  ];
  for (const candidate of candidateBins) {
    if (fsSync.existsSync(candidate)) {
      return { cmd: candidate, prefixArgs: [] };
    }
  }
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const binPath = path.join(dir, process.platform === 'win32' ? 'opentax.exe' : 'opentax');
    if (fsSync.existsSync(binPath)) {
      return { cmd: binPath, prefixArgs: [] };
    }
  }
  const cliEntry = path.join(PROJECT_ROOT, 'cli', 'main.ts');
  if (fsSync.existsSync(cliEntry)) {
    return { cmd: 'bun', prefixArgs: [cliEntry] };
  }
  return { cmd: 'opentax', prefixArgs: [] };
}

const CLI = resolveCliCommand();

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

class OpenTaxError extends Error {
  constructor(message, statusCode = 400, details = null) {
    super(message);
    this.name = 'OpenTaxError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

function assertSafeId(id, label = 'id') {
  if (!id || typeof id !== 'string' || !SAFE_ID_RE.test(id)) {
    throw new OpenTaxError(`Invalid ${label}`, 400);
  }
  return id;
}

function assertSafeFilename(name) {
  if (
    !name ||
    typeof name !== 'string' ||
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('..') ||
    /["\r\n\0]/.test(name)
  ) {
    throw new OpenTaxError('Invalid filename', 400);
  }
  return name;
}

async function runCli(args, { parseJson = true, timeoutMs = 30000 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(CLI.cmd, [...CLI.prefixArgs, ...args], {
      cwd: PROJECT_ROOT,
      maxBuffer: 16 * 1024 * 1024,
      timeout: timeoutMs,
    });
    const out = (stdout || '').trim();
    if (!parseJson) {
      return { stdout: out, stderr: (stderr || '').trim() };
    }
    if (!out) {
      return null;
    }
    try {
      return JSON.parse(out);
    } catch {
      return { raw: out, stderr: (stderr || '').trim() };
    }
  } catch (err) {
    const stderr = (err.stderr || '').trim();
    const stdout = (err.stdout || '').trim();
    const combined = [stderr, stdout].filter(Boolean).join('\n') || err.message || 'OpenTax CLI error';
    throw new OpenTaxError(combined, 400, { code: err.code, stdout, stderr });
  }
}

/**
 * Parse indented schema lines returned by `opentax node inspect --json`.
 */
function parseSchemaLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return [];

  const root = { indent: -1, children: [] };
  const stack = [root];

  for (const rawLine of lines) {
    if (!rawLine || !rawLine.trim()) continue;
    const indent = rawLine.search(/\S/);
    const trimmed = rawLine.trim();

    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];

    if (trimmed === 'items:') {
      if (parent && parent.name) {
        parent.itemsContainer = true;
      }
      continue;
    }

    // Format: `<name>  <type>[  constraints...]  [— description]  [(optional)]`
    const optional = trimmed.endsWith('(optional)');
    let work = optional ? trimmed.slice(0, -'(optional)'.length).trim() : trimmed;

    let defaultVal = null;
    const defaultMatch = work.match(/\(default:\s*([^)]+)\)\s*$/);
    if (defaultMatch) {
      defaultVal = defaultMatch[1].trim();
      work = work.slice(0, defaultMatch.index).trim();
    }

    let description = '';
    const descIdx = work.indexOf(' — ');
    if (descIdx !== -1) {
      description = work.slice(descIdx + 3).trim();
      work = work.slice(0, descIdx).trim();
    }

    const parts = work.split(/\s{2,}/);
    const name = parts[0] || '';
    const typeRaw = parts[1] || 'string';
    const extra = parts.slice(2).join(' ');

    const node = {
      indent,
      name,
      type: typeRaw,
      required: !optional,
      description,
      defaultVal,
      enumValues: null,
      children: [],
      itemFields: [],
    };

    if (typeRaw === 'enum' && extra) {
      node.enumValues = extra
        .split('|')
        .map((s) => s.trim())
        .filter((s) => s && s !== '...');
    } else if (typeRaw.startsWith('"') && typeRaw.endsWith('"')) {
      node.type = 'literal';
      node.literalValue = typeRaw.slice(1, -1);
    }

    if (parent.itemsContainer) {
      parent.itemFields.push(node);
    } else {
      parent.children.push(node);
    }
    stack.push(node);
  }

  const stripIndent = (n) => ({
    name: n.name,
    type: n.type,
    required: n.required,
    description: n.description,
    defaultVal: n.defaultVal,
    literalValue: n.literalValue,
    enumValues: n.enumValues,
    children: n.children.map(stripIndent),
    itemFields: n.itemFields.map(stripIndent),
  });

  return root.children.map(stripIndent);
}

const cache = {
  catalog: null,
  nodeSchemas: new Map(),
};

async function getVersion() {
  const { stdout } = await runCli(['version'], { parseJson: false });
  return stdout;
}

async function getNodeCatalog() {
  if (cache.catalog) return cache.catalog;

  const [listRes, docsRes, graphRes] = await Promise.all([
    runCli(['node', 'list'], { parseJson: false }),
    runCli(['node', 'template', '--list-documents', '--json']),
    runCli(['node', 'graph', '--node_type', 'start', '--depth', '1', '--json']),
  ]);

  const rawText = listRes.stdout || '';
  const registeredNodes = [];
  const keyedInputs = [];
  let section = null;
  for (const line of rawText.split('\n')) {
    if (line.startsWith('Registered Nodes')) {
      section = 'registered';
      continue;
    }
    if (line.startsWith('Keyed Inputs')) {
      section = 'keyed';
      continue;
    }
    const tokens = line.trim().split(/\s+/).filter(Boolean);
    if (section === 'registered') registeredNodes.push(...tokens);
    if (section === 'keyed') keyedInputs.push(...tokens);
  }

  const NON_DIRECT_INPUTS = new Set(['form6251', 'form8960', 'form4797', 'disabled_access_limit']);
  const startChildren = Array.from(new Set((graphRes?.children || []).map((c) => c.nodeType))).filter(
    (n) => !NON_DIRECT_INPUTS.has(n)
  );

  cache.catalog = {
    documents: Array.isArray(docsRes) ? docsRes : [],
    startInputs: startChildren,
    registeredNodes: Array.from(new Set(registeredNodes)).sort(),
    keyedInputs: Array.from(new Set(keyedInputs)).sort(),
  };
  return cache.catalog;
}

async function getNodeSchema(nodeType, year = 2025) {
  assertSafeId(nodeType, 'nodeType');
  const key = `${nodeType}:${year}`;
  if (cache.nodeSchemas.has(key)) {
    return cache.nodeSchemas.get(key);
  }

  const [templateRes, inspectRes] = await Promise.allSettled([
    runCli(['node', 'template', nodeType, '--year', String(year), '--json']),
    runCli(['node', 'inspect', '--node_type', nodeType, '--json']),
  ]);

  const template = templateRes.status === 'fulfilled' ? templateRes.value : null;
  const inspect = inspectRes.status === 'fulfilled' ? inspectRes.value : null;

  if (!template && !inspect) {
    throw new OpenTaxError(`Unknown node type: ${nodeType}`, 404);
  }

  let fields = [];
  const templateKeys = new Set([
    ...Object.keys(template?.data || {}),
    ...(template?.optional_fields || []),
  ]);

  if (inspect && Array.isArray(inspect.schema)) {
    const parsed = parseSchemaLines(inspect.schema);
    if (template?.repeatable) {
      // Find the array container whose itemFields match the template fields (e.g. `w2s`, `f1099bs`)
      const matchingArray = parsed.find(
        (n) =>
          n.type.startsWith('array') &&
          n.itemFields.length > 0 &&
          n.itemFields.some((item) => templateKeys.has(item.name))
      );
      if (matchingArray) {
        fields = matchingArray.itemFields;
      } else if (parsed.length === 1 && parsed[0].type.startsWith('array') && parsed[0].itemFields.length > 0) {
        fields = parsed[0].itemFields;
      } else {
        fields = parsed;
      }
    } else {
      fields = parsed;
    }
  }

  // Ensure any fields advertised by `node template` that weren't in `inspect` are still exposed
  if (templateKeys.size > 0) {
    const existingNames = new Set(fields.map((f) => f.name));
    for (const keyName of templateKeys) {
      if (!existingNames.has(keyName)) {
        const sample = template?.data?.[keyName];
        const inferredType =
          typeof sample === 'number'
            ? 'number'
            : typeof sample === 'boolean'
            ? 'boolean'
            : 'string';
        fields.push({
          name: keyName,
          type: inferredType,
          required: Object.prototype.hasOwnProperty.call(template?.data || {}, keyName),
          description: template?._help?.[keyName] || '',
          defaultVal: null,
          literalValue: null,
          enumValues: null,
          children: [],
          itemFields: [],
        });
      }
    }
  }

  const result = {
    nodeType,
    year,
    repeatable: template?.repeatable ?? true,
    templateData: template?.data || {},
    help: template?._help || {},
    optionalFields: template?.optional_fields || [],
    outputNodes: inspect?.outputNodes || [],
    fields,
  };

  cache.nodeSchemas.set(key, result);
  return result;
}

async function listReturns() {
  await fs.mkdir(STATE_RETURNS_DIR, { recursive: true });
  const entries = await fs.readdir(STATE_RETURNS_DIR, { withFileTypes: true });
  const returns = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !SAFE_ID_RE.test(entry.name)) continue;
    const filePath = path.join(STATE_RETURNS_DIR, entry.name, 'return.json');
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const data = JSON.parse(raw);
      const general = data?.inputs?.general?.[0]?.fields || {};
      const formCount = Object.values(data?.inputs || {}).reduce(
        (acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0),
        0
      );

      let summary = null;
      let complete = false;
      try {
        const computed = await runCli(['return', 'get', '--returnId', entry.name, '--json']);
        summary = computed?.summary || null;
        complete = Boolean(computed?.complete);
      } catch {
        // Return might not yet have enough inputs to compute
      }

      returns.push({
        returnId: data?.meta?.returnId || entry.name,
        year: data?.meta?.year || 2025,
        formType: data?.meta?.formType || 'f1040',
        createdAt: data?.meta?.createdAt || null,
        filingStatus: general.filing_status || null,
        taxpayerName: [general.taxpayer_first_name, general.taxpayer_last_name].filter(Boolean).join(' ') || null,
        spouseName: [general.spouse_first_name, general.spouse_last_name].filter(Boolean).join(' ') || null,
        formCount,
        summary,
        complete,
      });
    } catch {
      // Skip malformed directories
    }
  }

  returns.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return returns;
}

async function createReturn({ year = 2025, form = 'f1040', filingStatus = 'single' } = {}) {
  const yr = Number(year);
  if (!Number.isInteger(yr) || yr < 2018 || yr > 2030) {
    throw new OpenTaxError('Invalid tax year', 400);
  }
  const allowedForms = ['f1040', 'f4868'];
  if (!allowedForms.includes(form)) {
    throw new OpenTaxError('Invalid form type (expected f1040 or f4868)', 400);
  }
  const created = await runCli(['return', 'create', '--year', String(yr), '--form', form, '--json']);
  if (form === 'f1040' && created?.returnId) {
    await runCli([
      'form',
      'add',
      '--returnId',
      created.returnId,
      '--node_type',
      'general',
      JSON.stringify({ filing_status: filingStatus, digital_assets: false }),
      '--json',
    ]);
  }
  return created;
}

async function deleteReturn(returnId) {
  assertSafeId(returnId, 'returnId');
  const dirPath = path.join(STATE_RETURNS_DIR, returnId);
  await fs.rm(dirPath, { recursive: true, force: true });
  return { deleted: true, returnId };
}

async function getReturnDetails(returnId) {
  assertSafeId(returnId, 'returnId');
  const filePath = path.join(STATE_RETURNS_DIR, returnId, 'return.json');
  let rawReturn;
  try {
    rawReturn = JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    throw new OpenTaxError(`Return ${returnId} not found`, 404);
  }

  if (rawReturn?.meta?.formType === 'f1040' && (!Array.isArray(rawReturn?.inputs?.general) || rawReturn.inputs.general.length === 0)) {
    await runCli([
      'form',
      'add',
      '--returnId',
      returnId,
      '--node_type',
      'general',
      JSON.stringify({ filing_status: 'single', digital_assets: false }),
      '--json',
    ]);
  }

  const [forms, computationResult] = await Promise.all([
    runCli(['form', 'list', '--returnId', returnId, '--json']),
    runCli(['return', 'get', '--returnId', returnId, '--json']).catch((err) => ({
      error: err.message,
      summary: {},
      lines: {},
      forms: [],
      warnings: [],
      carryforwards: {},
      complete: false,
      failedNodes: [],
    })),
  ]);

  const attachmentsDir = path.join(STATE_RETURNS_DIR, returnId, 'attachments');
  let attachments = [];
  try {
    const files = await fs.readdir(attachmentsDir);
    attachments = files.filter((f) => !f.startsWith('.'));
  } catch {
    // No attachments directory yet
  }

  const exportsDir = path.join(STATE_RETURNS_DIR, returnId, 'exports');
  let exportsList = [];
  try {
    const files = await fs.readdir(exportsDir);
    const items = await Promise.all(
      files
        .filter((f) => !f.startsWith('.'))
        .map(async (f) => {
          const st = await fs.stat(path.join(exportsDir, f));
          const ext = path.extname(f).toLowerCase();
          return {
            filename: f,
            type: ext === '.xml' ? 'mef' : ext === '.zip' ? 'mef-submission' : 'pdf',
            size: st.size,
            mtimeMs: st.mtimeMs,
            downloadUrl: `/api/returns/${encodeURIComponent(returnId)}/exports/${encodeURIComponent(f)}`,
          };
        })
    );
    exportsList = items.sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    // No exports directory yet
  }

  return {
    meta: rawReturn.meta,
    forms: Array.isArray(forms) ? forms : [],
    computation: computationResult,
    attachments,
    exports: exportsList,
  };
}

async function addForm(returnId, nodeType, data) {
  assertSafeId(returnId, 'returnId');
  assertSafeId(nodeType, 'nodeType');
  const payload = JSON.stringify(data || {});
  const created = await runCli(['form', 'add', '--returnId', returnId, '--node_type', nodeType, payload, '--json']);
  const details = await getReturnDetails(returnId);
  return { created, ...details };
}

async function updateForm(returnId, entryId, data) {
  assertSafeId(returnId, 'returnId');
  assertSafeId(entryId, 'entryId');
  const payload = JSON.stringify(data || {});
  const updated = await runCli(['form', 'update', '--returnId', returnId, '--entryId', entryId, payload, '--json']);
  const details = await getReturnDetails(returnId);
  return { updated, ...details };
}

async function deleteForm(returnId, entryId) {
  assertSafeId(returnId, 'returnId');
  assertSafeId(entryId, 'entryId');
  const deleted = await runCli(['form', 'delete', '--returnId', returnId, '--entryId', entryId, '--json']);
  const details = await getReturnDetails(returnId);
  return { deleted, ...details };
}

async function validateReturn(returnId) {
  assertSafeId(returnId, 'returnId');
  return runCli(['return', 'validate', '--returnId', returnId, '--format', 'json']);
}

async function exportReturn(returnId, { type = 'pdf', draft = true, force = false, efin = '', softwareId = '', sequence = '' } = {}) {
  assertSafeId(returnId, 'returnId');
  const extMap = {
    pdf: 'pdf',
    mef: 'xml',
    'mef-submission': 'zip',
    'form4972-paper': 'pdf',
  };
  const ext = extMap[type];
  if (!ext) {
    throw new OpenTaxError(`Unsupported export type: ${type}`, 400);
  }

  const exportsDir = path.join(STATE_RETURNS_DIR, returnId, 'exports');
  await fs.mkdir(exportsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${type}-${draft ? 'draft' : 'final'}-${stamp}.${ext}`;
  const outPath = path.join(exportsDir, filename);

  const args = ['return', 'export', '--returnId', returnId, '--type', type, '--output', outPath];
  if (draft && type === 'pdf') args.push('--draft');
  if (force && type !== 'mef-submission') args.push('--force');
  if (efin) args.push('--efin', String(efin));
  if (softwareId) args.push('--software-id', String(softwareId));
  if (sequence) args.push('--sequence', String(sequence));

  const res = await runCli(args, { parseJson: false, timeoutMs: 60000 });
  const stat = await fs.stat(outPath);

  return {
    filename,
    type,
    size: stat.size,
    downloadUrl: `/api/returns/${encodeURIComponent(returnId)}/exports/${encodeURIComponent(filename)}`,
    log: [res.stdout, res.stderr].filter(Boolean).join('\n'),
  };
}

async function getExportFile(returnId, filename) {
  assertSafeId(returnId, 'returnId');
  assertSafeFilename(filename);
  const filePath = path.join(STATE_RETURNS_DIR, returnId, 'exports', filename);
  const buffer = await fs.readFile(filePath);
  const ext = path.extname(filename).toLowerCase();
  const contentType =
    ext === '.pdf'
      ? 'application/pdf'
      : ext === '.xml'
      ? 'application/xml; charset=utf-8'
      : ext === '.zip'
      ? 'application/zip'
      : 'application/octet-stream';
  return { buffer, contentType, filename };
}

async function attachFile(returnId, { filename, contentBase64, description = '' }) {
  assertSafeId(returnId, 'returnId');
  const safeName = assertSafeFilename(path.basename(filename || 'attachment.pdf'));
  if (!contentBase64 || typeof contentBase64 !== 'string') {
    throw new OpenTaxError('Missing file content', 400);
  }
  const uploadsDir = path.join(STATE_RETURNS_DIR, returnId, 'uploads');
  await fs.mkdir(uploadsDir, { recursive: true });
  const tempPath = path.join(uploadsDir, safeName);
  await fs.writeFile(tempPath, Buffer.from(contentBase64, 'base64'));

  try {
    const args = ['return', 'attach', '--returnId', returnId, '--file', tempPath, '--name', safeName];
    if (description) {
      args.push('--description', description);
    }
    await runCli(args, { parseJson: false });
  } finally {
    await fs.rm(tempPath, { force: true }).catch(() => {});
  }
  return getReturnDetails(returnId);
}

module.exports = {
  OpenTaxError,
  getVersion,
  getNodeCatalog,
  getNodeSchema,
  listReturns,
  createReturn,
  deleteReturn,
  getReturnDetails,
  addForm,
  updateForm,
  deleteForm,
  validateReturn,
  exportReturn,
  getExportFile,
  attachFile,
};
