import { db } from "@workspace/db";

async function run() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS attendance (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      worker_name TEXT NOT NULL,
      date DATE NOT NULL,
      clock_in TIME,
      clock_out TIME,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id, date)
    )
  ` as any);
  console.log("attendance table ready");
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
