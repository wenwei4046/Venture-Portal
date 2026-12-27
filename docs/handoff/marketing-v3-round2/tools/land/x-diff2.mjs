import fs from 'node:fs'
const [a, b, name] = process.argv.slice(2)
const l = /\$function\$([\s\S]*?)\$function\$/.exec(fs.readFileSync(a, 'utf8').replace(/\r/g, ''))[1]
const m = fs.readFileSync(b, 'utf8').replace(/\r/g, ''), f = m.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${name}(`), r = /AS (\$[a-z_]*\$)([\s\S]*?)\1/.exec(m.slice(f))[2]
fs.writeFileSync('x-live.txt', l); fs.writeFileSync('x-repo.txt', r)
console.log(l === r ? 'the same' : 'they differ')
