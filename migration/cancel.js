#!/usr/bin/env node
// Cancels all active subscriptions in the OLD account (cancel_at_period_end=true)
// Subscribers keep access until their current period ends — no refunds needed.

const Stripe = require("stripe");

const OLD_KEY = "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";

// ─── Set to false only after reviewing the DRY RUN output ───────────────────
const DRY_RUN = true;
// ────────────────────────────────────────────────────────────────────────────

const oldStripe = new Stripe(OLD_KEY, { apiVersion: "2024-06-20" });

async function run() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  Cancel old subscriptions (CDSystems)");
  console.log(`  Mode: ${DRY_RUN ? "🧪 DRY RUN (no changes)" : "🚀 LIVE — cancelling subscriptions"}`);
  console.log("═══════════════════════════════════════════════════════\n");

  const subscriptions = await oldStripe.subscriptions.list({
    status: "active",
    limit: 100,
    expand: ["data.customer"],
  });

  console.log(`Found ${subscriptions.data.length} active subscriptions\n`);

  const results = { success: [], failed: [] };

  for (const sub of subscriptions.data) {
    const customer = sub.customer;
    const email = typeof customer === "string" ? customer : customer.email;
    const name = typeof customer === "string" ? "?" : (customer.name || "—");
    const endDate = new Date(sub.current_period_end * 1000).toLocaleDateString("pt-BR");

    console.log(`──────────────────────────────────────`);
    console.log(`👤 ${name} <${email}>`);
    console.log(`   Sub     : ${sub.id}`);
    console.log(`   Ends on : ${endDate}`);

    if (DRY_RUN) {
      console.log(`   🧪 Would cancel at period end (${endDate})`);
      results.success.push({ email, subId: sub.id });
    } else {
      try {
        await oldStripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
        console.log(`   ✅ Scheduled to cancel on ${endDate}`);
        results.success.push({ email, subId: sub.id });
      } catch (err) {
        console.log(`   ❌ Error: ${err.message}`);
        results.failed.push({ email, subId: sub.id, reason: err.message });
      }
    }
  }

  console.log("\n\n═══════════════════════════════════════════════════════");
  console.log("  SUMMARY");
  console.log("═══════════════════════════════════════════════════════");
  console.log(`  ✅ Success : ${results.success.length}`);
  console.log(`  ❌ Failed  : ${results.failed.length}`);

  if (results.failed.length) {
    console.log("\n  Failed:");
    results.failed.forEach((f) => console.log(`    - ${f.email} (${f.subId}): ${f.reason}`));
  }

  if (DRY_RUN && results.success.length) {
    console.log("\n  ✅ DRY RUN OK — set DRY_RUN=false and run again to cancel.");
  }
}

run().catch((err) => {
  console.error("\n💥 Fatal error:", err.message);
  process.exit(1);
});
