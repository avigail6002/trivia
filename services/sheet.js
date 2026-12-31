// קריאה וכתיבה של גיליונות: אקסל (xlsx, בלי חבילה חיצונית) ו-CSV.
// הקובץ מגיע מהמשתמש ולכן לא סומכים עליו: סוג הקובץ נקבע לפי התוכן, והגודל הפרוס, השורות והעמודות מוגבלים
const path = require('node:path');
const zlib = require('node:zlib');
const { parse } = require('csv-parse/sync');

const MAX_INFLATED = 30 * 1024 * 1024;   // סך כל מה שנפרס מתוך ה-xlsx (הגנה מפצצת ZIP)
const MAX_ROWS = 5000;                   // שורות שיש בהן תוכן
const MAX_COLS = 100;

class SheetError extends Error {
  constructor(message) { super(message); this.status = 400; }
}
const broken = () => new SheetError('לא ניתן לקרוא את הקובץ. ודאו שזה קובץ אקסל (xlsx) או CSV תקין, שמרו אותו שוב ונסו שוב');
const tooBig = () => new SheetError('הקובץ גדול מדי. מחקו ממנו שורות ועמודות מיותרות ונסו שוב');

// הקובץ → [{ line, cells }]: line – מספר השורה האמיתי בקובץ, cells – מחרוזות. שורות ריקות מדולגות (המספור נשמר)
function readRows(buffer) {
  const sig = buffer.length >= 4 ? buffer.readUInt32BE(0) : 0;
  if (sig === 0xd0cf11e0) {
    // גם xlsx שמוגן בסיסמה נשמר במבנה הישן
    throw new SheetError(buffer.includes(Buffer.from('EncryptedPackage', 'utf16le'))
      ? 'הקובץ מוגן בסיסמה. הסירו את הסיסמה ונסו שוב'
      : 'זהו קובץ אקסל ישן (xls). שמרו אותו כ-xlsx ונסו שוב');
  }
  try {
    const rows = sig >>> 16 === 0x504b ? readXlsx(buffer) : readCsv(buffer);
    if (rows.length > MAX_ROWS) throw tooBig();
    return rows;
  } catch (err) {
    throw err instanceof SheetError ? err : broken();
  }
}

// ---------- CSV ----------
// פענוח הטקסט: UTF-16 / UTF-8, ואם לא תקין – קידוד עברית ישן של אקסל (windows-1255)
function decode(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1255').decode(buffer);
  }
}

function readCsv(buffer) {
  const text = decode(buffer).replace(/^﻿/, '');
  if (text.includes('\0')) throw broken();   // קובץ בינרי כלשהו
  // דף אינטרנט שנשמר בשם xls (ייצוא של אתרים)
  if (/^\s*<(!doctype|html|\?xml|table)/i.test(text)) throw new SheetError('הקובץ אינו קובץ אקסל אמיתי. פתחו אותו באקסל, שמרו כ-xlsx ונסו שוב');
  const first = (/^.*\S.*$/m.exec(text)?.[0] || '').replace(/"[^"]*"/g, '');
  const delimiter = [',', ';', '\t'].reduce((best, d) => (first.split(d).length > first.split(best).length ? d : best), ',');
  return parse(text, { delimiter, relax_column_count: true, relax_quotes: true, trim: true })
    .map((cells, i) => ({ line: i + 1, cells: cells.slice(0, MAX_COLS) }))
    .filter((r) => r.cells.some((c) => c !== ''));
}

// ---------- קריאת xlsx ----------
// מחזיר פונקציה: שם קובץ בתוך ה-ZIP → Buffer (או null אם אינו קיים)
function openZip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw broken();
  const files = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw broken();
    const nameLen = buf.readUInt16LE(at + 28);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen).replace(/\\/g, '/').replace(/^\//, '');
    files.set(name.toLowerCase(), {
      encrypted: buf.readUInt16LE(at + 8) & 1, method: buf.readUInt16LE(at + 10),
      size: buf.readUInt32LE(at + 20), local: buf.readUInt32LE(at + 42),
    });
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  let left = MAX_INFLATED;
  return (name) => {
    const f = files.get(name.toLowerCase());
    if (!f) return null;
    if (f.encrypted || (f.method !== 0 && f.method !== 8) || buf.readUInt32LE(f.local) !== 0x04034b50) throw broken();
    const start = f.local + 30 + buf.readUInt16LE(f.local + 26) + buf.readUInt16LE(f.local + 28);
    let data = buf.subarray(start, start + f.size);
    if (f.method === 8) {
      try {
        data = zlib.inflateRawSync(data, { maxOutputLength: Math.max(1, left) });
      } catch (err) {
        throw err.code === 'ERR_BUFFER_TOO_LARGE' ? tooBig() : broken();
      }
    }
    left -= data.length;
    if (left < 0) throw tooBig();
    return data;
  };
}

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unescapeXml = (s) => (s.includes('&') ? s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,4});/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n <= 0x10ffff ? String.fromCodePoint(n) : '';
}) : s);

// מאפייני תגית: r="A1" s="3" → { r: 'A1', s: '3' }
function attrsOf(tag) {
  const out = {};
  const re = /\s*([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  re.lastIndex = /^[^\s/]*/.exec(tag)[0].length;
  for (let m = re.exec(tag); m; m = re.exec(tag)) out[m[1]] = unescapeXml(m[2] ?? m[3]);
  return out;
}

// מעבר על XML לפי הסדר: open(שם, מאפיינים()) / close(שם) / text(טקסט). השמות בלי קידומת (x:row → row).
// בלי DTD וישויות חיצוניות, ובזמן ליניארי (בלי ביטויים רגולריים על הקובץ כולו)
function walkXml(xml, { open, close = () => {}, text = () => {} }) {
  const skipTo = (end, from) => {
    const i = xml.indexOf(end, from);
    if (i < 0) throw broken();
    return i;
  };
  let at = 0;
  for (let lt = xml.indexOf('<'); lt >= 0; lt = xml.indexOf('<', at)) {
    if (lt > at) text(unescapeXml(xml.slice(at, lt)));
    if (xml.startsWith('<!--', lt)) { at = skipTo('-->', lt) + 3; continue; }
    if (xml.startsWith('<![CDATA[', lt)) {
      const e = skipTo(']]>', lt);
      text(xml.slice(lt + 9, e));
      at = e + 3;
      continue;
    }
    if (xml[lt + 1] === '?') { at = skipTo('?>', lt) + 2; continue; }
    if (xml[lt + 1] === '!') throw broken();
    let gt = lt + 1;
    for (let quote = 0; ; gt++) {
      if (gt >= xml.length) throw broken();
      const c = xml.charCodeAt(gt);
      if (quote) { if (c === quote) quote = 0; } else if (c === 34 || c === 39) quote = c;
      else if (c === 62) break;
    }
    at = gt + 1;
    const closing = xml[lt + 1] === '/';
    const tag = xml.slice(lt + (closing ? 2 : 1), gt);
    const name = /^[^\s/]*/.exec(tag)[0].replace(/^.*:/, '');
    if (!closing) open(name, () => attrsOf(tag));
    if (closing || tag.endsWith('/')) close(name);
  }
}

// טקסט של תא / מחרוזת משותפת: כל ה-<t> שבפנים, חוץ מסימני ההגייה (rPh)
function textCollector() {
  let depth = 0;
  let on = false;
  return {
    value: '',
    open(name) { if (name === 'rPh') depth++; else if (name === 't') on = depth === 0; },
    close(name) { if (name === 'rPh') depth--; else if (name === 't') on = false; },
    text(s) { if (on) this.value += s; },
  };
}
// תווים מיוחדים שאקסל מקודד בטקסט: ‎_x000D_
const excelText = (s) => s.replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\r\n?/g, '\n').trim();

function sharedStrings(xml) {
  const out = [];
  let cur = null;
  walkXml(xml, {
    open(name) { if (name === 'si') cur = textCollector(); else cur?.open(name); },
    close(name) { if (name === 'si' && cur) { out.push(excelText(cur.value)); cur = null; } else cur?.close(name); },
    text(s) { cur?.text(s); },
  });
  return out;
}

// לכל עיצוב תא: האם הוא מוצג באחוזים (בתא כזה 80% שמור כ-0.8)
function percentStyles(xml) {
  const formats = new Map();
  const ids = [];
  let inCells = false;
  walkXml(xml, {
    open(name, attrs) {
      if (name === 'cellXfs') inCells = true;
      else if (name === 'numFmt') { const a = attrs(); formats.set(a.numFmtId, a.formatCode || ''); }
      else if (name === 'xf' && inCells) ids.push(attrs().numFmtId);
    },
    close(name) { if (name === 'cellXfs') inCells = false; },
  });
  return ids.map((id) => id === '9' || id === '10' || (formats.get(id) || '').replace(/"[^"]*"|\\./g, '').includes('%'));
}

// מספר כפי שהוא נראה: בלי זנבות של נקודה צפה (0.30000000000000004) ובלי ‎.0
function numberText(v, percent) {
  const n = Number(v);
  if (v === '' || !Number.isFinite(n)) return v;
  return String(Number((percent ? n * 100 : n).toPrecision(15)));
}

// "C5" → 2
function columnOf(ref) {
  const letters = /^[A-Z]{1,3}/i.exec(ref || '');
  if (!letters) return -1;
  let n = 0;
  for (const ch of letters[0].toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

function readSheet(xml, strings, percents) {
  const rows = [];
  let inData = false;
  let row = null;
  let line = 0;
  let cell = null;
  let inValue = false;
  const valueOf = (c) => {
    if (c.type === 's') return strings[Number(c.v)] ?? '';
    if (c.type === 'inlineStr') return excelText(c.inline.value);
    if (c.type === 'str') return excelText(c.v);
    if (c.type === 'b') return c.v === '1' ? 'TRUE' : 'FALSE';
    if (c.type === 'e') return '';
    return numberText(c.v.trim(), percents[c.style]);
  };
  walkXml(xml, {
    open(name, attrs) {
      if (name === 'sheetData') inData = true;
      if (!inData) return;
      if (name === 'row') { line = Number(attrs().r) || line + 1; row = { line, cells: [], next: 0 }; }
      else if (name === 'c' && row) {
        const a = attrs();
        const col = columnOf(a.r);
        cell = { col: col < 0 ? row.next : col, type: a.t || 'n', style: Number(a.s) || 0, v: '', inline: textCollector() };
        row.next = cell.col + 1;
      } else if (name === 'v') inValue = true;
      else cell?.inline.open(name);
    },
    close(name) {
      if (name === 'sheetData') inData = false;
      else if (name === 'v') inValue = false;
      else if (name === 'c' && cell) {
        if (row && cell.col < MAX_COLS) row.cells[cell.col] = valueOf(cell);
        cell = null;
      } else if (name === 'row' && row) {
        const cells = Array.from(row.cells, (v) => v ?? '');
        if (cells.some((v) => v !== '')) rows.push({ line: row.line, cells });
        if (rows.length > MAX_ROWS) throw tooBig();
        row = null;
      } else cell?.inline.close(name);
    },
    text(s) { if (cell) { if (inValue) cell.v += s; else cell.inline.text(s); } },
  });
  return rows;
}

function readXlsx(buffer) {
  const part = openZip(buffer);
  const xmlOf = (name) => { const b = part(name); return b && decode(b); };
  // הקישורים של קובץ פנימי: [{ id, type, target }] – הנתיב מוחלט בתוך ה-ZIP
  const relsOf = (name) => {
    const dir = path.posix.dirname(name);
    const out = [];
    const xml = xmlOf(path.posix.join(dir, '_rels', path.posix.basename(name) + '.rels'));
    if (xml) walkXml(xml, {
      open(tag, attrs) {
        if (tag !== 'Relationship') return;
        const a = attrs();
        const target = String(a.Target || '');
        out.push({ id: a.Id, type: String(a.Type || '').split('/').pop(), target: target.startsWith('/') ? target.slice(1) : path.posix.join(dir, target) });
      },
    });
    return out;
  };

  const book = relsOf('').find((r) => r.type === 'officeDocument')?.target || 'xl/workbook.xml';
  const bookXml = xmlOf(book);
  if (!bookXml || !/\.xml$/i.test(book)) throw new SheetError('הקובץ אינו קובץ אקסל תקין. שמרו אותו כ-xlsx ונסו שוב');
  const sheets = [];
  walkXml(bookXml, {
    open(name, attrs) {
      if (name !== 'sheet') return;
      const a = attrs();
      sheets.push({ rel: a[Object.keys(a).find((k) => /:id$/.test(k))], hidden: /hidden/i.test(a.state || '') });
    },
  });
  const rels = relsOf(book);
  const target = (s) => rels.find((r) => r.id === s.rel && r.type === 'worksheet')?.target;
  const list = sheets.filter(target);
  const sheet = list.find((s) => !s.hidden) || list[0];   // הגיליון הראשון שרואים
  const sheetXml = sheet && xmlOf(target(sheet));
  if (!sheetXml) throw broken();
  const extra = (type) => { const r = rels.find((x) => x.type === type); return r ? xmlOf(r.target) : null; };
  const stringsXml = extra('sharedStrings');
  const stylesXml = extra('styles');
  return readSheet(sheetXml, stringsXml ? sharedStrings(stringsXml) : [], stylesXml ? percentStyles(stylesXml) : []);
}

// ---------- כתיבת xlsx ----------
const escapeXml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
  .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// 0 → A, 27 → AB
function columnName(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content, 'utf8');
    const packed = zlib.deflateRawSync(data);
    const nameBuf = Buffer.from(name, 'utf8');
    // גרסה, שמות ב-UTF-8, דחיסה, שעה, תאריך (קבוע: 1.1.2026), CRC, גדלים, אורך השם – משותף לשתי הכותרות
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE((46 << 9) | (1 << 5) | 1, 8);
    common.writeUInt32LE(zlib.crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBuf.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, nameBuf]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, nameBuf);
    parts.push(local, packed);
    offset += local.length + packed.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

// sheets: [{ name, rows, widths, textCols, validations }] → קובץ xlsx (מימין לשמאל, שורה ראשונה = כותרות מוקפאות)
//   rows – תאים: מחרוזת / מספר / { v, fill: '#RRGGBB' } (רקע צבעוני, כתב לבן גדול)
//   textCols – עמודות (מ-0) בתבנית טקסט, כדי שה-0 שבתחילת מספר טלפון לא ייעלם
//   validations – [{ col, list: [...] (עד 255 תווים יחד) | ref: טווח בגיליון אחר | whole: [מ, עד], title, prompt }] – רשימה נפתחת / הסבר שמופיע בבחירת תא. לא חוסם ערכים אחרים
const VALID_ROWS = 1000;   // עד איזו שורה חלות הרשימות הנפתחות
function writeXlsx({ sheets }) {
  const fills = [];   // צבעי הרקע של תאים צבעוניים
  const styleOf = (fill) => {
    const rgb = fill.slice(1).toUpperCase();
    if (!fills.includes(rgb)) fills.push(rgb);
    return 3 + fills.indexOf(rgb);
  };

  const sheetXml = ({ rows, widths = [], textCols = [], validations = [] }, index) => {
    const cellXml = (cell, r, c) => {
      const v = cell && typeof cell === 'object' ? cell.v : cell;
      const style = r === 0 ? 1 : cell && cell.fill ? styleOf(cell.fill) : textCols.includes(c) ? 2 : 0;
      const at = `r="${columnName(c)}${r + 1}"${style ? ` s="${style}"` : ''}`;
      if (v === '' || v == null) return style ? `<c ${at}/>` : '';
      if (typeof v === 'number') return `<c ${at}><v>${v}</v></c>`;
      return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${escapeXml(v)}</t></is></c>`;
    };
    const cols = Array.from({ length: Math.max(widths.length, rows[0].length) }, (_, c) =>
      `<col min="${c + 1}" max="${c + 1}" width="${widths[c] || 14}" customWidth="1"${textCols.includes(c) ? ' style="2"' : ''}/>`);
    const range = (c) => `${columnName(c)}2:${columnName(c)}${VALID_ROWS}`;
    const rules = validations.map(({ col, list, ref, whole, title, prompt }) => {
      const type = list || ref ? ' type="list"' : whole ? ' type="whole"' : '';
      const note = prompt ? ` showInputMessage="1" promptTitle="${escapeXml(title || '')}" prompt="${escapeXml(prompt)}"` : '';
      const formula = ref ? `<formula1>${escapeXml(ref)}</formula1>` : list ? `<formula1>"${escapeXml(list.join(','))}"</formula1>`
        : whole ? `<formula1>${whole[0]}</formula1><formula2>${whole[1]}</formula2>` : '';
      return `<dataValidation${type} allowBlank="1"${note} sqref="${range(col)}">${formula}</dataValidation>`;
    });
    return `${XML_HEAD}<worksheet xmlns="${NS}"><sheetViews><sheetView rightToLeft="1"${index ? '' : ' tabSelected="1"'} workbookViewId="0">`
      + '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'
      + `<sheetFormatPr defaultRowHeight="15"/><cols>${cols.join('')}</cols><sheetData>`
      + rows.map((row, r) => `<row r="${r + 1}"${r ? '' : ' ht="22" customHeight="1"'}>${row.map((cell, c) => cellXml(cell, r, c)).join('')}</row>`).join('')
      + '</sheetData>'
      + (rules.length ? `<dataValidations count="${rules.length}">${rules.join('')}</dataValidations>` : '')
      + (textCols.length ? `<ignoredErrors>${textCols.map((c) => `<ignoredError sqref="${range(c)}" numberStoredAsText="1"/>`).join('')}</ignoredErrors>` : '')
      + '</worksheet>';
  };
  const bodies = sheets.map(sheetXml);   // לפני העיצובים – כאן נאספים צבעי הרקע

  const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const center = '<alignment horizontal="center" vertical="center"/>';
  const styles = `${XML_HEAD}<styleSheet xmlns="${NS}">`
    + '<fonts count="3"><font><sz val="11"/><name val="Arial"/></font>'
    + '<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>'
    + '<font><sz val="16"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>'
    + `<fills count="${3 + fills.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['1B2A41', ...fills].map(solid).join('')}</fills>`
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${3 + fills.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
    + `<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1">${center}</xf>`
    + '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + fills.map((_, i) => `<xf numFmtId="0" fontId="2" fillId="${3 + i}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${center}</xf>`).join('')
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
  const relations = (list) => `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.join('')}</Relationships>`;
  const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>`
      + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`).join('') + '</Types>'],
    ['_rels/.rels', relations([rel('rId1', 'officeDocument', 'xl/workbook.xml')])],
    ['xl/workbook.xml', `${XML_HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>`
      + sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', relations([...sheets.map((_, i) => rel(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)),
      rel(`rId${sheets.length + 1}`, 'styles', 'styles.xml')])],
    ['xl/styles.xml', styles],
    ...bodies.map((xml, i) => [`xl/worksheets/sheet${i + 1}.xml`, xml]),
  ]);
}

// הורדה של קובץ xlsx
function sendXlsx(res, filename, buffer) {
  res.setHeader('Content-Type', XLSX_MIME);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

module.exports = { readRows, writeXlsx, sendXlsx, SheetError, zip };
