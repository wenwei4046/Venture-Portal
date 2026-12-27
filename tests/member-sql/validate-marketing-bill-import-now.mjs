// Finance's import (validate-marketing-bill-import.mjs), check for check, over the database as it is today: every Marketing migration since
// has run on top of it. A file of its own, because a share of CI's runs plain files (run-share.mjs).
process.argv.push('--now')
await import('./validate-marketing-bill-import.mjs')
