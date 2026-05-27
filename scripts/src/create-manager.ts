import bcrypt from "bcryptjs";
import { db, usersTable } from "@workspace/db";

async function run() {
  const hash = await bcrypt.hash("2580", 10);
  const existing = await db.select().from(usersTable);
  const found = existing.find((u) => u.mobile === "9876543213");
  if (found) {
    console.log("Manager already exists, updating PIN...");
    await db.execute(`UPDATE users SET pin_hash = '${hash}', role = 'manager', name = 'Arjun Manager' WHERE mobile = '9876543213'` as any);
    console.log("Updated: 9876543213 / PIN: 2580");
  } else {
    await db.insert(usersTable).values({ name: "Arjun Manager", mobile: "9876543213", pinHash: hash, role: "manager" as any });
    console.log("Created manager: 9876543213 / PIN: 2580");
  }
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
