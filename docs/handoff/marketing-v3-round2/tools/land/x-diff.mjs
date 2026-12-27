import fs from 'node:fs'
const [a, b] = process.argv.slice(2)
const live = fs.readFileSync(a, 'utf8').replace(/\r/g, ''), at = live.indexOf('-- mkt_product_save(uuid,integer,jsonb)')
const lb = live.slice(at), l = /\$function\$([\s\S]*?)\$function\$/.exec(lb)[1]
const m = fs.readFileSync(b, 'utf8').replace(/\r/g, ''), f = m.indexOf('CREATE OR REPLACE FUNCTION public.mkt_product_save(p_id uuid'), r = /AS (\$[a-z_]*\$)([\s\S]*?)\1/.exec(m.slice(f))[2]
fs.writeFileSync('x-live.txt', l); fs.writeFileSync('x-repo.txt', r)
console.log(l === r ? 'the same' : 'they differ')
