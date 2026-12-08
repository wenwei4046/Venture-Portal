import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// A refusal is never SQLSTATE 40001 (2026-12-08).
//
// PostgREST runs every request inside hasql-transaction's transaction, which runs a
// transaction that fails with 40001 (serialization_failure) again — at once, with no
// limit. Marketing's builders refused a stale draft ("X changed this template since you
// opened it") with 40001, so a stale save never answered: it ran again about ten times
// a second, holding one of PostgREST's connections, and the builder kept saving as its
// user typed until every connection was held. From 16:45 to 20:09 the database's CPU
// stood at 100 % and every request — the portal, the Revenue app, the CRM, Meta's
// webhooks, the ERP's feed — got 504. Migration 20261208201500 made the nineteen
// functions that did it raise PT409 (HTTP 409) instead; a migration after it may not
// raise 40001 again, nor 40P01 (deadlock_detected, the other code a client may run again).

// Vitest runs from the repository root.
const MIGRATIONS = join(process.cwd(), 'supabase/migrations')
const SINCE = '20261208201500'

/** The SQL without its comments — a comment may name what it replaced. */
function code(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '')
}

const RAISES_A_RETRIED_CODE: Array<[string, RegExp]> = [
  ["ERRCODE = '40001' / '40P01'", /errcode\s*=\s*'(40001|40p01)'/i],
  ["ERRCODE = 'serialization_failure' / 'deadlock_detected'", /errcode\s*=\s*'(serialization_failure|deadlock_detected)'/i],
  ["RAISE SQLSTATE '40001' / '40P01'", /raise\s+sqlstate\s+'(40001|40p01)'/i],
  ['RAISE serialization_failure / deadlock_detected', /raise\s+(serialization_failure|deadlock_detected)\b/i],
]

function retriedRaises(sql: string): string[] {
  const body = code(sql)
  return RAISES_A_RETRIED_CODE.filter(([, re]) => re.test(body)).map(([name]) => name)
}

describe('no function raises a code PostgREST runs again for ever', () => {
  it('finds the raise where it hides, and nothing else', () => {
    expect(retriedRaises("RAISE EXCEPTION '% changed this template', v_by USING ERRCODE = '40001';")).toEqual(["ERRCODE = '40001' / '40P01'"])
    expect(retriedRaises("raise exception 'stale' using errcode='40P01';")).toEqual(["ERRCODE = '40001' / '40P01'"])
    expect(retriedRaises("RAISE EXCEPTION 'stale' USING ERRCODE = 'serialization_failure';")).toEqual([
      "ERRCODE = 'serialization_failure' / 'deadlock_detected'",
    ])
    expect(retriedRaises("RAISE SQLSTATE '40001' USING MESSAGE = 'stale';")).toEqual(["RAISE SQLSTATE '40001' / '40P01'"])
    expect(retriedRaises('RAISE serialization_failure USING MESSAGE = $$stale$$;')).toEqual(['RAISE serialization_failure / deadlock_detected'])
    // What a conflict is now; a comment naming the old code; a postcode; a handler that only catches.
    expect(retriedRaises("RAISE EXCEPTION 'stale' USING ERRCODE = 'PT409';")).toEqual([])
    expect(retriedRaises("-- was USING ERRCODE = '40001'\nRAISE EXCEPTION 'stale' USING ERRCODE = 'PT409';")).toEqual([])
    expect(retriedRaises("/* RAISE SQLSTATE '40001' */ SELECT 1;")).toEqual([])
    expect(retriedRaises("INSERT INTO postcodes VALUES ('40001', 'Shah Alam');")).toEqual([])
    expect(retriedRaises('EXCEPTION WHEN serialization_failure THEN RETURN NULL;')).toEqual([])
  })

  it(`no migration after ${SINCE} raises 40001 or 40P01`, () => {
    const offenders = readdirSync(MIGRATIONS)
      .filter((file) => file.endsWith('.sql') && file.slice(0, 14) > SINCE)
      .flatMap((file) =>
        retriedRaises(readFileSync(join(MIGRATIONS, file), 'utf8')).map(
          (found) => `${file}: ${found} — PostgREST runs the transaction again for ever; raise a conflict USING ERRCODE = 'PT409'`,
        ),
      )
    expect(offenders).toEqual([])
  })

  it(`${SINCE} itself is the swap, and the app reads PT409 where it read 40001`, () => {
    const migration = readFileSync(join(MIGRATIONS, `${SINCE}_conflicts_raise_pt409_not_40001.sql`), 'utf8')
    expect(code(migration)).toContain("rep text := 'USING ERRCODE = ''PT409''';")
    const passedThrough = [
      'src/app/(portal)/revenue/kpi-actions.ts',
      'src/app/(member)/member/(app)/products/actions.ts',
    ].map((path) => readFileSync(join(process.cwd(), path), 'utf8'))
    for (const source of passedThrough) {
      expect(source).toContain("=== 'PT409'")
      expect(source).not.toContain("'40001'")
    }
  })
})
