#!/usr/bin/env node
// Copies all objects from old R2 bucket to new R2 bucket
// Run: node copy-r2.js

const { S3Client, ListObjectsV2Command, GetObjectCommand, PutObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");

// ── Old bucket (source) ───────────────────────────────────────────────────────
const OLD = {
  accountId: "bd8fd6334c62280cf218c1018c5a5ab0",
  bucket: "managereafc",
  accessKeyId: "3e5beea14bddc347ee226603f9aa1ae3",
  secretAccessKey: "96c5fb3ad6078ed66e5ed216ea27e41b83b4f09f0cd0ed4cf196d86b689ace77",
};

// ── New bucket (destination) ──────────────────────────────────────────────────
const NEW = {
  accountId: "bd8fd6334c62280cf218c1018c5a5ab0",
  bucket: "eafc-manager",
  accessKeyId: "bfd1752ef0b3b30add0f11ceb0b08028",
  secretAccessKey: "10fd12e258c00acbfd9b667c4d79693657557daf21d2f03b407df87fc40ca5e8",
};

// ─── Set to false only after reviewing DRY RUN output ────────────────────────
const DRY_RUN = true;
// ─────────────────────────────────────────────────────────────────────────────

const oldClient = new S3Client({
  region: "auto",
  endpoint: `https://${OLD.accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: OLD.accessKeyId, secretAccessKey: OLD.secretAccessKey },
});

const newClient = new S3Client({
  region: "auto",
  endpoint: `https://${NEW.accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: NEW.accessKeyId, secretAccessKey: NEW.secretAccessKey },
});

async function listAllObjects(client, bucket) {
  const objects = [];
  let continuationToken;
  do {
    const res = await client.send(new ListObjectsV2Command({
      Bucket: bucket,
      ContinuationToken: continuationToken,
    }));
    if (res.Contents) objects.push(...res.Contents);
    continuationToken = res.NextContinuationToken;
  } while (continuationToken);
  return objects;
}

async function existsInNew(key) {
  try {
    await newClient.send(new HeadObjectCommand({ Bucket: NEW.bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function run() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  R2 Migration: managereafc → eafc-manager");
  console.log(`  Mode: ${DRY_RUN ? "🧪 DRY RUN (no changes)" : "🚀 LIVE — copying objects"}`);
  console.log("═══════════════════════════════════════════════════════\n");

  console.log("📋 Listing objects in old bucket...");
  const oldObjects = await listAllObjects(oldClient, OLD.bucket);
  console.log(`   Found ${oldObjects.length} objects (${formatBytes(oldObjects.reduce((s, o) => s + (o.Size || 0), 0))})\n`);

  console.log("📋 Listing objects in new bucket...");
  const newObjects = await listAllObjects(newClient, NEW.bucket);
  console.log(`   Found ${newObjects.length} objects already in new bucket\n`);

  const newKeys = new Set(newObjects.map(o => o.Key));
  const toCopy = oldObjects.filter(o => !newKeys.has(o.Key));
  const alreadyExists = oldObjects.filter(o => newKeys.has(o.Key));

  console.log(`📊 Status:`);
  console.log(`   ✅ Already in new bucket : ${alreadyExists.length}`);
  console.log(`   📦 Need to copy          : ${toCopy.length}\n`);

  if (toCopy.length === 0) {
    console.log("✅ Nothing to copy — buckets are in sync!");
    return;
  }

  if (DRY_RUN) {
    console.log("🧪 Objects that would be copied:");
    toCopy.forEach(o => console.log(`   ${o.Key} (${formatBytes(o.Size || 0)})`));
    console.log(`\n✅ DRY RUN OK — set DRY_RUN=false and run again to copy.`);
    return;
  }

  console.log(`🚀 Copying ${toCopy.length} objects...\n`);
  const results = { success: 0, failed: [] };

  for (const obj of toCopy) {
    try {
      // Download from old bucket
      const getRes = await oldClient.send(new GetObjectCommand({ Bucket: OLD.bucket, Key: obj.Key }));
      const chunks = [];
      for await (const chunk of getRes.Body) chunks.push(chunk);
      const body = Buffer.concat(chunks);

      // Upload to new bucket
      await newClient.send(new PutObjectCommand({
        Bucket: NEW.bucket,
        Key: obj.Key,
        Body: body,
        ContentType: getRes.ContentType,
      }));

      console.log(`   ✅ ${obj.Key} (${formatBytes(obj.Size || 0)})`);
      results.success++;
    } catch (err) {
      console.log(`   ❌ ${obj.Key}: ${err.message}`);
      results.failed.push({ key: obj.Key, error: err.message });
    }
  }

  console.log("\n\n═══════════════════════════════════════════════════════");
  console.log("  SUMMARY");
  console.log("═══════════════════════════════════════════════════════");
  console.log(`  ✅ Copied  : ${results.success}`);
  console.log(`  ❌ Failed  : ${results.failed.length}`);

  if (results.failed.length) {
    console.log("\n  Failed:");
    results.failed.forEach(f => console.log(`    - ${f.key}: ${f.error}`));
  }
}

run().catch(err => {
  console.error("\n💥 Fatal error:", err.message);
  process.exit(1);
});
