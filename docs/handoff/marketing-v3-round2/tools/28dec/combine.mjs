// node combine.mjs <out.sql> <a.sql> <b.sql> … — several migrations as one transaction, for a dry run of them together. Never applied.
import fs from 'node:fs'
const [out, ...files] = process.argv.slice(2)
const body = f => { const s = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'); const a = s.startsWith('BEGIN;\n') ? 0 : s.indexOf('\nBEGIN;\n') + 1; return s.slice(a + 7, s.lastIndexOf('\nCOMMIT;') + 1) }
fs.writeFileSync(out, 'BEGIN;\n' + files.map(body).join('\n') + '\nCOMMIT;\n')
console.log('written', out, files.length)
