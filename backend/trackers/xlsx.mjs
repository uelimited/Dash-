// Minimal .xlsx reader shared by the tracker Excel importers (no extra dependency).
import {readFileSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';

function unzip(buffer){
  let eocd=buffer.length-22;
  while(eocd>=0&&buffer.readUInt32LE(eocd)!==0x06054b50)eocd--;
  if(eocd<0)throw new Error('Not a valid .xlsx file.');
  const count=buffer.readUInt16LE(eocd+10);let p=buffer.readUInt32LE(eocd+16);
  const files=new Map();
  for(let i=0;i<count;i++){
    const method=buffer.readUInt16LE(p+10),size=buffer.readUInt32LE(p+20),nameLen=buffer.readUInt16LE(p+28),extra=buffer.readUInt16LE(p+30),comment=buffer.readUInt16LE(p+32),local=buffer.readUInt32LE(p+42);
    const name=buffer.toString('utf8',p+46,p+46+nameLen);
    const start=local+30+buffer.readUInt16LE(local+26)+buffer.readUInt16LE(local+28);
    const data=buffer.subarray(start,start+size);
    files.set(name,method===8?inflateRawSync(data).toString('utf8'):data.toString('utf8'));
    p+=46+nameLen+extra+comment;
  }
  return files;
}
const decode=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&amp;/g,'&');

export const openWorkbook=file=>unzip(readFileSync(file));

/** Returns Map(rowNumber → {columnLetter: cellText}). The sheet name is matched case-insensitively. */
export function readSheet(files,sheetName){
  const shared=[...(files.get('xl/sharedStrings.xml')||'').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m=>decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x=>x[1]).join('')));
  const workbook=files.get('xl/workbook.xml'),rels=files.get('xl/_rels/workbook.xml.rels');
  const sheet=[...workbook.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].find(m=>decode(m[1]).trim().toUpperCase()===sheetName.toUpperCase());
  if(!sheet)throw new Error(`Sheet "${sheetName}" not found in the workbook.`);
  const target=[...rels.matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].find(m=>m[1]===sheet[2])[2].replace(/^\/?xl\//,'');
  const xml=files.get('xl/'+target);
  const rows=new Map();
  for(const r of xml.matchAll(/<row [^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)){
    const cells={};
    for(const c of r[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      const type=(c[2].match(/t="(\w+)"/)||[])[1],v=(c[3]||'').match(/<v>([\s\S]*?)<\/v>/),inline=(c[3]||'').match(/<t[^>]*>([\s\S]*?)<\/t>/);
      cells[c[1]]=type==='s'&&v?shared[+v[1]]:type==='inlineStr'&&inline?decode(inline[1]):v?decode(v[1]):'';
    }
    rows.set(+r[1],cells);
  }
  return rows;
}

// --- value cleaning ------------------------------------------------------------
export const text=v=>String(v??'').replace(/\r\n/g,'\n').trim();
export const oneOf=(v,list)=>{const t=text(v).toLowerCase();return list.find(x=>x.toLowerCase()===t)??null;};
export const int=v=>{const n=Number(text(v));return text(v)&&Number.isFinite(n)?Math.round(n):null;};
export const num=v=>{const n=Number(text(v));return text(v)&&Number.isFinite(n)?Number(n.toFixed(3)):null;};
/** Excel serial numbers and date strings → 'YYYY-MM-DD'. */
export function date(v){
  const t=text(v);if(!t)return null;
  if(/^\d+(\.\d+)?$/.test(t))return new Date(Date.UTC(1899,11,30)+Math.floor(+t)*86400000).toISOString().slice(0,10);
  const d=new Date(t);return Number.isNaN(d.getTime())?null:d.toISOString().slice(0,10);
}
/** Numeric quantities are tidied ("2.0000001" → "2"); text such as "Incl. in MS pipe rates" is kept. */
export const quantity=v=>{const t=text(v);return /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(t)?String(Number(Number(t).toFixed(3))):t;};
