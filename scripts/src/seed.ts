import { db, usersTable, productsTable, customersTable, salesTable, paymentsTable } from "@workspace/db";
import bcrypt from "bcryptjs";

async function seed() {
  console.log("Seeding database...");

  const existingOwner = await db.select().from(usersTable).limit(1);
  if (existingOwner.length > 0) {
    console.log("Already seeded. Skipping.");
    process.exit(0);
  }

  const ownerPin = await bcrypt.hash("1234", 10);
  const workerPin = await bcrypt.hash("5678", 10);
  const customerPin = await bcrypt.hash("9999", 10);

  const [owner] = await db.insert(usersTable).values({ name: "Suresh Kumar", mobile: "9876543210", pinHash: ownerPin, role: "owner" }).returning();
  const [worker] = await db.insert(usersTable).values({ name: "Ramesh", mobile: "9876543211", pinHash: workerPin, role: "worker" }).returning();
  const [customer] = await db.insert(usersTable).values({ name: "Priya Sharma", mobile: "9876543212", pinHash: customerPin, role: "customer" }).returning();
  console.log("Users seeded:", owner.name, worker.name, customer.name);

  const products = await db.insert(productsTable).values([
    { name: "Gold Chain Classic", category: "chains", weight: "10.500", purity: "22K", quantity: 5 },
    { name: "Diamond Earrings", category: "earrings", weight: "3.200", purity: "18K", quantity: 3 },
    { name: "Gold Ring Floral", category: "rings", weight: "4.800", purity: "22K", quantity: 8 },
    { name: "Temple Necklace", category: "necklaces", weight: "25.000", purity: "22K", quantity: 2 },
    { name: "Gold Bangle Set", category: "bangles", weight: "15.000", purity: "22K", quantity: 4 },
    { name: "Ganesh Pendant", category: "pendants", weight: "2.500", purity: "22K", quantity: 6 },
  ]).returning();
  console.log("Products seeded:", products.length);

  const [cust1] = await db.insert(customersTable).values([
    { name: "Anjali Reddy", mobile: "9988776655", address: "Hyderabad" },
    { name: "Meena Iyer", mobile: "8877665544", address: "Chennai" },
    { name: "Raju Patel", mobile: "7766554433", address: "Ahmedabad" },
  ]).returning();

  const today = new Date().toISOString().split("T")[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split("T")[0];
  const [cust2] = (await db.select().from(customersTable))[1] ? [(await db.select().from(customersTable))[1]] : [cust1];
  const allCustomers = await db.select().from(customersTable);

  if (allCustomers.length > 0) {
    await db.insert(salesTable).values([
      {
        customerId: allCustomers[0].id,
        productId: products[0].id,
        saleDate: yesterday,
        totalAmount: "55000",
        advancePaid: "20000",
        remainingAmount: "35000",
        status: "partial",
        notes: "Paid advance at time of purchase",
      },
      {
        customerId: allCustomers[1]?.id ?? allCustomers[0].id,
        productId: products[2].id,
        saleDate: today,
        totalAmount: "28000",
        advancePaid: "28000",
        remainingAmount: "0",
        status: "completed",
      },
    ]);
  }

  console.log("Sales seeded");
  console.log("\nLogin credentials:");
  console.log("Owner: 9876543210 / PIN: 1234");
  console.log("Worker: 9876543211 / PIN: 5678");
  console.log("Customer: 9876543212 / PIN: 9999");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
