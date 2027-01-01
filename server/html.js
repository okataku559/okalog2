// HTMLの組み立て。h`...` に差し込んだ値は必ず文字として扱われる（タグは効かない）
import {escapeHtml} from '../safe.js';
class Raw { constructor(s) { this.s = s; } }
export const raw = s => new Raw(s);
const put = v => v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : escapeHtml(v);
export const h = (s, ...v) => raw(s.reduce((a, x, i) => a + x + (i < v.length ? put(v[i]) : ''), ''));
// 構造化データ：</script> で閉じられないようにする
export const jsonld = o => raw(`<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')}</script>`);
