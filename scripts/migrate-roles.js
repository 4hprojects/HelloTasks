/**
 * Role migration script — maps legacy role values to canonical names.
 *
 * Run once against your Atlas (or local) database:
 *   node scripts/migrate-roles.js
 *
 * What it does:
 *   Users:
 *     super_admin  → globalRole: 'system_admin', systemRole: 'system_admin'
 *     project_lead → globalRole: 'manager',      systemRole: 'user'
 *     developer    → globalRole: 'member',        systemRole: 'user'
 *     (quality_manager and viewer are unchanged)
 *
 *   Project members:
 *     project_lead → manager
 *     developer    → member
 *
 * Safe to run multiple times — uses $set only on matched documents.
 *
 * Only HelloTasks records are touched. The database is shared with HelloDeploy,
 * so every filter adds the same ownership markers as models/plugins/ownRecordsOnly.js
 * (users need `fullName`, projects need `createdBy`).
 *
 * Dry run (counts matches, writes nothing):
 *   node scripts/migrate-roles.js --dry-run
 */

require('dotenv').config();
const mongoose = require('mongoose');

const DRY_RUN = process.argv.includes('--dry-run');
const OWN_USER = { fullName: { $exists: true } };
const OWN_PROJECT = { createdBy: { $exists: true } };

async function apply(collection, label, filter, update, options) {
  if (DRY_RUN) {
    const count = await collection.countDocuments(filter);
    console.log(`[dry run] ${label} — filter ${JSON.stringify(filter)}: ${count} would be updated`);
    return;
  }
  const result = await collection.updateMany(filter, update, options);
  console.log(`${label} — filter ${JSON.stringify(filter)}: ${result.modifiedCount} updated`);
}

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to MongoDB.${DRY_RUN ? ' Dry run: no changes will be written.' : ''}`);

  const db = mongoose.connection.db;
  const users    = db.collection('users');
  const projects = db.collection('projects');

  // ── Users ───────────────────────────────────────────────────
  const userMigrations = [
    {
      filter: { globalRole: 'super_admin' },
      update: { $set: { globalRole: 'system_admin', systemRole: 'system_admin', defaultRole: 'viewer' } }
    },
    {
      filter: { globalRole: 'project_lead' },
      update: { $set: { globalRole: 'manager', systemRole: 'user', defaultRole: 'viewer' } }
    },
    {
      filter: { globalRole: 'developer' },
      update: { $set: { globalRole: 'member', systemRole: 'user', defaultRole: 'viewer' } }
    },
    // Ensure all remaining users get the new fields if not already set
    {
      filter: { systemRole: { $exists: false } },
      update: { $set: { systemRole: 'user', defaultRole: 'viewer' } }
    }
  ];

  for (const { filter, update } of userMigrations) {
    await apply(users, 'Users', { ...filter, ...OWN_USER }, update);
  }

  // ── Project members ──────────────────────────────────────────
  const projectMigrations = [
    {
      filter: { 'members.role': 'project_lead' },
      update: { $set: { 'members.$[el].role': 'manager' } },
      options: { arrayFilters: [{ 'el.role': 'project_lead' }] }
    },
    {
      filter: { 'members.role': 'developer' },
      update: { $set: { 'members.$[el].role': 'member' } },
      options: { arrayFilters: [{ 'el.role': 'developer' }] }
    }
  ];

  for (const { filter, update, options } of projectMigrations) {
    await apply(projects, 'Projects', { ...filter, ...OWN_PROJECT }, update, options);
  }

  console.log(DRY_RUN ? 'Dry run complete.' : 'Migration complete.');
  await mongoose.disconnect();
}

run().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
