# Phase 0 release evidence

Do not run the migration until a read-only inventory confirms the linked project, migration history, target relations, and a reachable owner account bound to the correct Auth UUID. Bootstrap a missing owner explicitly from the SQL administration console by inserting the verified UUID into `public.admin_users`; do not use a public endpoint. Keep existing migration files unchanged.

- `202612130005_phase0_safety.sql`: strict database membership and no browser DELETE/TRUNCATE for commercial/history tables. This conservatively includes unreferenced products and customers until guarded archive/delete commands exist. Test as a real signed-in admin in staging; a denied non-admin test alone does not validate this change.
- Five Edge entry points remove empty membership bypasses: manual store order, WhatsApp API, reward expiry notifications, customer marketing and store returns. Deploy all five; verify valid admin, non-admin, anonymous, invalid session, empty membership and lookup failure. Do not remove the live owner for testing.
- Order, payment, customer, product and expense screens no longer offer these direct deletes. Use existing cancellation and unavailability controls. Verify that a zero package redemption restores the available amount while preserving the row; the legacy correction is still not a transactional command.
- Existing checkout compensation runs under the service role. Browser grant revocation is not a blanket prohibition on server-side deletes. Verify compensation and RPCs on staging without using production customer data.
- Print cleanup logs a timestamped summary even when it finds no work, and returns HTTP 500 for partial failure. Check the existing `cleanup-art-moment-print-files` job by name in `cron.job`, without displaying its command (contains credentials). Match recent `cron.job_run_details` runs against Edge logs and HTTP results; successful scheduling is not successful execution. Use the logged due-draft count and failure details; checked file rows and successfully processed file rows are separate. Verify an overdue-file count separately by joining eligible drafts with `print_draft_files`. Alert on non-2xx, no successful run in 26 hours, or persistent backlog. Do not recreate a healthy job.
- Product SEO release: run `$env:REQUIRE_PRODUCT_SEO='1'` before `npm run build`, then `npm run check:product-detail`. The build needs public catalog access and both Vite Supabase values. Offline builds warn and skip product snapshots; they are not evidence of a full SEO release.
- Finance: [canonical definitions and sample reconciliations](FINANCIAL_DEFINITIONS.md).

Deploy to staging first; run `scripts/check-phase0-delete-privileges.sql` and test deletes there in rollback-only transactions with synthetic fixtures. Deploy and observe the matching Edge versions before marking production complete. If cutover causes a regression, use a reviewed forward fix to restore a specific safe operation, not permissive admin fallback or broad delete grants.

## Production evidence and blockers

### Production follow-up

- The owner Auth UUID was explicitly enrolled and the owner confirmed a fresh admin sign-in before migration. The dry run listed only `202612130005`; that migration was applied successfully.
- Production catalog verification after migration: no unexpected DELETE or TRUNCATE grants across the 14 protected relations and two browser roles. This verifies grants, not end-to-end deletion or action authorization.
- Deployed `print-file-cleanup` with its dedicated header secret, provisioned matching Vault values, and activated `cleanup-art-moment-print-files` at `30 1 * * *`. The schedule resolves the secret from Vault at runtime; it does not embed its value in the cron command.
- First immediate invocation used the same database HTTP request as the schedule. It returned HTTP 200: 8 drafts and 74 file rows checked and processed, no failed drafts, 0 file rows overdue afterward. A deletion log entry corroborated the run. The first autonomous daily tick has not been observed.
- Full Phase 0 closure is still distinct from the migration and cleanup milestone. No production deploy of the five remaining Edge authorization edits or frontend edits was performed in this rollout; full staging runtime gates remain pending.

### Pre-rollout snapshot

- Read-only migration history: `202612130005` is the sole local pending version. This does not prove schema parity.
- Read-only database check: zero admin entries, zero bound Auth users, both scheduler extensions present, no matching scheduled job, no dispatch or deletion log, and 74 due file rows. Failed deletion count and last successful Edge cleanup are unverified.
- Bind the verified owner's Auth UUID explicitly before any enforcement. Confirm owner sign-in separately. Do not apply the migration against an empty allowlist.
- Use the existing `schedule_print_file_cleanup()` installer after deploying the cleanup function and provisioning its matching environment/Vault secrets. Verify gateway configuration matches the job request. Confirm retention eligibility for the existing backlog before activating the job, then collect the first successful Edge summary and resulting backlog. Do not print the cron command or secrets.
- Local build passed without product SEO snapshots (catalog fetch failed); mixed 26/26, tracking 28/28, A5 7/7. Phase 0 source checks 7/7; runtime authorization and database deletion checks pending. Finance samples are synthetic.
