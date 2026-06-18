#!/usr/bin/env node
// Stripe Subscription Migration Script
// Migrates active subscriptions from CDSystems → IOTP UK LTD
// Run in DRY_RUN=true first to verify, then set to false to execute.

const Stripe = require("stripe");

const OLD_KEY = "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";
const NEW_KEY = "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";

// ─── Set to false only after reviewing the DRY RUN output ───────────────────
const DRY_RUN = true;
// ────────────────────────────────────────────────────────────────────────────

const oldStripe = new Stripe(OLD_KEY, { apiVersion: "2024-06-20" });
const newStripe = new Stripe(NEW_KEY, { apiVersion: "2024-06-20" });

async function buildPriceMap() {
  console.log("\n🔍 Discovering price mapping between accounts...");

  // Index old prices by "ProductName:CURRENCY"
  const oldIndex = {};
  const oldProducts = await oldStripe.products.list({ active: true, limit: 20 });
  for (const prod of oldProducts.data) {
    const prices = await oldStripe.prices.list({ product: prod.id, active: true, limit: 20 });
    for (const price of prices.data) {
      const key = `${prod.name.trim()}:${price.currency.toUpperCase()}`;
      oldIndex[key] = price.id;
    }
  }

  // Match new prices by same key
  const map = {};
  const newProducts = await newStripe.products.list({ active: true, limit: 20 });
  for (const prod of newProducts.data) {
    const prices = await newStripe.prices.list({ product: prod.id, active: true, limit: 20 });
    for (const price of prices.data) {
      const key = `${prod.name.trim()}:${price.currency.toUpperCase()}`;
      if (oldIndex[key]) {
        map[oldIndex[key]] = price.id;
        console.log(`  ✅ ${key}`);
        console.log(`     OLD: ${oldIndex[key]}`);
        console.log(`     NEW: ${price.id}`);
      }
    }
  }

  const unmapped = Object.keys(oldIndex).filter((k) => !Object.values(map).length || !map[oldIndex[k]]);
  if (unmapped.length) {
    console.log("\n  ⚠️  Unmapped old prices (no active subscription expected):");
    unmapped.forEach((k) => console.log(`     ${k}: ${oldIndex[k]}`));
  }

  return map;
}

async function findNewCustomer(email) {
  const result = await newStripe.customers.list({ email, limit: 5 });
  return result.data[0] ?? null;
}

async function alreadyMigrated(customerId, newPriceId) {
  const subs = await newStripe.subscriptions.list({
    customer: customerId,
    status: "active",
    limit: 20,
  });
  return subs.data.some((s) => s.items.data.some((i) => i.price.id === newPriceId));
}

async function run() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  Stripe Migration: CDSystems → IOTP UK LTD");
  console.log(`  Mode: ${DRY_RUN ? "🧪 DRY RUN (no changes)" : "🚀 LIVE — creating subscriptions"}`);
  console.log("═══════════════════════════════════════════════════════");

  const priceMap = await buildPriceMap();

  if (!Object.keys(priceMap).length) {
    console.error("\n❌ Price map is empty — check product names match between accounts.");
    process.exit(1);
  }

  const results = { success: [], skipped: [], failed: [] };

  console.log("\n\n📋 Processing active subscriptions from old account...\n");

  const subscriptions = await oldStripe.subscriptions.list({
    status: "active",
    limit: 100,
    expand: ["data.customer"],
  });

  for (const sub of subscriptions.data) {
    const customer = sub.customer;
    const email = typeof customer === "string" ? customer : customer.email;
    const name = typeof customer === "string" ? "?" : (customer.name || "—");
    const oldPriceId = sub.items.data[0]?.price?.id;
    const newPriceId = priceMap[oldPriceId];
    const renewalTs = sub.current_period_end;
    const renewalDate = new Date(renewalTs * 1000).toLocaleDateString("pt-BR");

    console.log(`──────────────────────────────────────`);
    console.log(`👤 ${name} <${email}>`);
    console.log(`   Old customer : ${typeof customer === "string" ? customer : customer.id}`);
    console.log(`   Old sub      : ${sub.id}`);
    console.log(`   Old price    : ${oldPriceId}`);
    console.log(`   Next renewal : ${renewalDate} (unix: ${renewalTs})`);

    if (!newPriceId) {
      console.log(`   ❌ SKIP — no price mapping for ${oldPriceId}`);
      results.failed.push({ email, reason: `no price mapping for ${oldPriceId}` });
      continue;
    }

    console.log(`   New price    : ${newPriceId}`);

    const newCustomer = await findNewCustomer(email);
    if (!newCustomer) {
      console.log(`   ❌ SKIP — customer not found in new account (PAN copy missing?)`);
      results.failed.push({ email, reason: "customer not found in new account" });
      continue;
    }

    console.log(`   New customer : ${newCustomer.id}`);

    const exists = await alreadyMigrated(newCustomer.id, newPriceId);
    if (exists) {
      console.log(`   ⏭️  SKIP — active subscription already exists in new account`);
      results.skipped.push({ email });
      continue;
    }

    if (DRY_RUN) {
      console.log(`   🧪 Would create subscription:`);
      console.log(`      customer           : ${newCustomer.id}`);
      console.log(`      price              : ${newPriceId}`);
      console.log(`      billing_cycle_anchor: ${renewalTs} (${renewalDate})`);
      console.log(`      proration_behavior : none`);
      results.success.push({ email, dryRun: true, renewalDate });
    } else {
      try {
        const newSub = await newStripe.subscriptions.create({
          customer: newCustomer.id,
          items: [{ price: newPriceId }],
          billing_cycle_anchor: renewalTs,
          proration_behavior: "none",
        });
        console.log(`   ✅ Created: ${newSub.id} — first charge on ${renewalDate}`);
        results.success.push({ email, newSubId: newSub.id, renewalDate });
      } catch (err) {
        console.log(`   ❌ Error: ${err.message}`);
        results.failed.push({ email, reason: err.message });
      }
    }
  }

  console.log("\n\n═══════════════════════════════════════════════════════");
  console.log("  SUMMARY");
  console.log("═══════════════════════════════════════════════════════");
  console.log(`  ✅ Success  : ${results.success.length}`);
  console.log(`  ⏭️  Skipped  : ${results.skipped.length}`);
  console.log(`  ❌ Failed   : ${results.failed.length}`);

  if (results.failed.length) {
    console.log("\n  Failed:");
    results.failed.forEach((f) => console.log(`    - ${f.email}: ${f.reason}`));
  }

  if (DRY_RUN && results.success.length) {
    console.log("\n  ✅ DRY RUN OK — review above, then set DRY_RUN=false and run again.");
  }
}

run().catch((err) => {
  console.error("\n💥 Fatal error:", err.message);
  process.exit(1);
});
