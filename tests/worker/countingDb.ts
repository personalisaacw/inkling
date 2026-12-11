/** Wraps a D1Database and counts awaited round trips (first/all/run/raw/batch) and result rows returned by all()/batch(). */
export interface DbStats {
  /** Awaited D1 calls. A batch counts once; Promise.all of two statements counts twice. */
  count: number;
  /** Total result rows returned by .all() and db.batch(). */
  rows: number;
}

const REAL = Symbol('realStatement');

type Wrapped = D1PreparedStatement & { [REAL]: D1PreparedStatement };

export function countingDb(db: D1Database): { db: D1Database; stats: DbStats; reset(): void } {
  const stats: DbStats = { count: 0, rows: 0 };
  const wrap = (stmt: D1PreparedStatement): Wrapped => {
    const w = {
      [REAL]: stmt,
      bind: (...v: unknown[]) => wrap(stmt.bind(...v)),
      first: (...a: unknown[]) => {
        stats.count++;
        return (stmt.first as (...x: unknown[]) => Promise<unknown>)(...a);
      },
      run: () => {
        stats.count++;
        return stmt.run();
      },
      raw: (...a: unknown[]) => {
        stats.count++;
        return (stmt.raw as (...x: unknown[]) => Promise<unknown>)(...a);
      },
      all: async () => {
        stats.count++;
        const r = await stmt.all();
        stats.rows += r.results.length;
        return r;
      },
    };
    return w as unknown as Wrapped;
  };
  const proxy = {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: async (stmts: Wrapped[]) => {
      stats.count++;
      const out = await db.batch(stmts.map((s) => s[REAL]));
      for (const r of out) stats.rows += r.results?.length ?? 0;
      return out;
    },
    exec: (q: string) => {
      stats.count++;
      return db.exec(q);
    },
  };
  return {
    db: proxy as unknown as D1Database,
    stats,
    reset() {
      stats.count = 0;
      stats.rows = 0;
    },
  };
}
