# Backup, Restore and Migration Runbook

For: the person running the HelloTasks production migration (OA-003). Rehearsed on 2026-12-20 on a throwaway `mongo:7.0` Docker container. It was not run on production.

The HelloTasks database is shared with HelloDeploy. Back up the **whole database**, not only HelloTasks collections. Restore only what you need.

## 1. Before you start

- You need `mongodump` and `mongorestore` (MongoDB Database Tools) and Node 22.
- Use the production `MONGO_URI` from the HelloDeploy environment. Do not write it into a file in the repository.
- Pick a quiet time. The backfill takes seconds on a small database.

## 2. Back up

```bash
export MONGO_URI='<production connection string>'   # in your shell only
mongodump --uri="$MONGO_URI" --archive="hellotasks-$(date +%Y%m%d-%H%M).gz" --gzip
```

Check the backup is readable without restoring it:

```bash
mongorestore --archive=hellotasks-YYYYMMDD-HHMM.gz --gzip --dryRun --uri="$MONGO_URI"
```

Store the archive outside the repository, in a private location.

## 3. Migrate

Run from the repository root, on the deployed version of the code.

```bash
# Roles: this script APPLIES by default. Dry run first.
node scripts/migrate-roles.js --dry-run
node scripts/migrate-roles.js

# Ticket IDs: this script is a DRY RUN by default.
node scripts/backfill-ticket-ids.js
node scripts/backfill-ticket-ids.js --apply
node scripts/backfill-ticket-ids.js          # must now report 0 task number(s)
```

The backfill does the following:

- gives each project without a key one derived from its name (for example `HELLOT`, made unique)
- numbers tasks without a ticket number, oldest first, after the highest existing number
- moves each project counter forward

The backfill is idempotent, so running it again is safe.

## 4. Check

- Open two projects. Every task shows a `KEY-n` chip.
- Search `/tasks` for one ticket ID. It finds the task.
- Create a task. It gets the next number.

## 5. Roll back

If the migration output looks wrong:

```bash
# Restore only HelloTasks collections, replacing them with the backup copy.
mongorestore --uri="$MONGO_URI" --archive=hellotasks-YYYYMMDD-HHMM.gz --gzip --drop \
  --nsInclude='<db>.tasks' --nsInclude='<db>.projects' --nsInclude='<db>.users'
```

Replace `<db>` with the database name in the URI. `--drop` replaces those collections, so check the list twice. Do not restore HelloDeploy collections unless HelloDeploy also needs them.

Code rollback: redeploy commit `831348d`. The new fields are additive, so the old code runs on migrated data.

## Rehearsal evidence (2026-12-20)

Throwaway container `mongo:7.0` on `127.0.0.1:27099`. The container was removed afterwards.

1. Seeded test fixtures plus one legacy task without a ticket number: users 7, tasks 5, projects 2, appsettings 1.
2. `mongodump` to an archive.
3. Backfill dry run: "1 task number(s)". The database was unchanged (1 task without a number).
4. `--apply`: 0 tasks without a number afterwards.
5. Dropped the database, ran `mongorestore`: "15 document(s) restored successfully. 0 document(s) failed".
6. Counts and the full list of task indexes matched step 1. The legacy task was back to having no number. That proves the rollback returns the state from before the migration.
