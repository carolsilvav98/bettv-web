#!/usr/bin/env node
// Valida news.json, picks.json, deportes.json y photos.json contra los esquemas de /schemas.
// Sin dependencias: node scripts/validar-datos.mjs   (sale con código 1 si algo no cumple)
// Además revisa que los textos no traigan etiquetas HTML ni código.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['news', 'picks', 'deportes', 'photos'];
const SUSPICIOUS = /<\s*\/?\s*[a-z!]|javascript:|data:text\/html|on[a-z]+\s*=/i;

const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const typeOk = (v, t) => [].concat(t).some(x => x === typeOf(v) || (x === 'number' && typeof v === 'number'));

function check(v, s, path, errs) {
  if (s.anyOf) { if (!s.anyOf.some(x => { const e = []; check(v, x, path, e); return !e.length; })) errs.push(`${path}: no cumple ninguna opción permitida`); return; }
  if (s.enum && !s.enum.includes(v)) { errs.push(`${path}: valor no permitido (${JSON.stringify(v)})`); return; }
  if (s.type && !typeOk(v, s.type)) { errs.push(`${path}: se esperaba ${[].concat(s.type).join(' o ')}, llegó ${typeOf(v)}`); return; }
  if (typeof v === 'string') {
    if (s.maxLength != null && v.length > s.maxLength) errs.push(`${path}: texto demasiado largo (${v.length} > ${s.maxLength})`);
    if (s.pattern && !new RegExp(s.pattern).test(v)) errs.push(`${path}: formato no válido`);
    if (SUSPICIOUS.test(v)) errs.push(`${path}: contiene HTML o código, no permitido`);
  }
  if (typeof v === 'number') {
    if (s.minimum != null && v < s.minimum) errs.push(`${path}: menor que ${s.minimum}`);
    if (s.maximum != null && v > s.maximum) errs.push(`${path}: mayor que ${s.maximum}`);
  }
  if (Array.isArray(v)) {
    if (s.maxItems != null && v.length > s.maxItems) errs.push(`${path}: demasiados elementos (${v.length})`);
    if (s.items) v.forEach((x, i) => check(x, s.items, `${path}[${i}]`, errs));
  }
  if (typeOf(v) === 'object') {
    for (const r of s.required || []) if (!(r in v)) errs.push(`${path}: falta "${r}"`);
    const keys = Object.keys(v);
    if (s.maxProperties != null && keys.length > s.maxProperties) errs.push(`${path}: demasiadas claves`);
    for (const k of keys) {
      if (SUSPICIOUS.test(k)) errs.push(`${path}: clave no permitida "${k}"`);
      const ps = s.properties && s.properties[k];
      if (ps) check(v[k], ps, `${path}.${k}`, errs);
      else if (s.additionalProperties === false) errs.push(`${path}: campo no permitido "${k}"`);
      else if (s.additionalProperties && typeof s.additionalProperties === 'object') check(v[k], s.additionalProperties, `${path}.${k}`, errs);
    }
  }
}

let total = 0;
for (const f of FILES) {
  let data, errs = [];
  try { data = JSON.parse(readFileSync(join(root, `${f}.json`), 'utf8')); }
  catch (e) { console.error(`✗ ${f}.json: no se pudo leer o no es JSON válido (${e.message})`); total++; continue; }
  const schema = JSON.parse(readFileSync(join(root, 'schemas', `${f}.schema.json`), 'utf8'));
  check(data, schema, f, errs);
  if (errs.length) { console.error(`✗ ${f}.json: ${errs.length} problema(s)`); errs.slice(0, 50).forEach(e => console.error('   - ' + e)); total += errs.length; }
  else console.log(`✓ ${f}.json`);
}
process.exit(total ? 1 : 0);
