# Marketing attribution v2 — preview release gate

Candidate branch: fix/marketing-attribution-v2 (base: stillness-membership).
Do not merge, apply the production migration, or promote a deployment until the complete gate passes.

## Isolate before testing
- Use the existing Codex checkout on Travishome, or another authorized development environment. Fetch the branch and review against the exact current production source.
- Use local Supabase with disposable data/mail capture or a dedicated approved preview database, not the only existing production Stillness database. Do not provision paid infrastructure without approval.
- Configure preview-only Supabase/Auth, APP_ORIGIN, callback allowlists, preview reporting keys and Stripe test credentials. Verify email and Google OAuth callbacks actually return to the preview origin. Disable production owner alerts and outbound customer emails; route test verification mail to a controlled test inbox. Do not use real payment methods or consume live customer entitlements.
- Run the project test suite and database security/advisor checks. Apply db/marketing-attribution-v2.sql to the isolated database and confirm RPC execution is restricted to service_role; anon/authenticated roles must not read the private tables or execute the capture/summary RPC directly.
- Review the public landing endpoint for input bounds, abuse/rate-limiting needs, and deduplication. A landing is one deduplicated browser campaign touch, not a verified human pageview.

## End-to-end test matrix (not yet executed)
Use a fresh isolated browser profile and disposable test email for each row.
| Source | Campaign | Content | Entry |
|---|---|---|---|
| tiktok | sunday_scary | tt_demo_01 | /welcome |
| reddit | maker_feedback | rd_test_01 | /meditations/after-work-reset |
| pinterest | workday | pin_test_01 | /meditations/sleep-racing-mind |
| youtube | non_bedtime | yt_test_01 | /welcome |

For each, use utm_medium=organic and the specified source/campaign/content. Verify a landing row, click through to signup, verify all four tags survive navigation, complete real preview email confirmation in the same browser, start the no-card trial, and complete one test meditation. Query the authorized aggregate endpoint: each tuple must show one landing, one attributed member, one trial_start and one first_meditation. Refresh/retry and ensure no duplicate counts. Verify 15 narrated minutes, 10 days, no card, and existing eligibility/anti-abuse rules remain unchanged. The network trial limit may prevent four trials on one network; use isolated test fixtures or reset disposable test data between cases, never alter production safeguards. Check untagged direct and sample fallbacks and a second external touch before signup; first real source should win. Test Google OAuth as well as email confirmation. Test recovery and existing user login for regressions.

Test valid signed Stripe billing event handling with isolated fixtures/mocks: an applied live-qualified paid subscription invoice creates one paid_conversion, retries do not double count, unpaid/sandbox/top-up events do not masquerade as live conversions. No real charges.

Check authenticated report read keys independently, invalid/missing key 401, only aggregate fields returned, no-store headers, and legacy client compatibility. Report authorization is retained. Keep actual tokens outside git, URLs and chat.

## Reporting
After the migration and deployment are validated, provision separate high-entropy secrets in the secure Vercel environment for MARKETING_REPORT_LEMON_KEY and MARKETING_REPORT_DUM_KEY. Existing MARKETING_REPORT_KEY remains valid. Give each assistant only its own read key via an authorized credential store/environment, not chat. Rotate/revoke independently. Use GET /api/marketing-summary with Authorization: Bearer <read key>. JSON contains periodDays, legacy channels and events (source, medium, campaign, content, event, event_count). The event window is seven days, not a lifetime cohort. Use campaign labels, never personal details in UTMs.

## Release
Only after passing the full isolated preview gate: capture preview deployment ID, timestamps, test outcomes and authorized aggregate evidence (no secrets/user identifiers). Verify existing production branch has not moved, review migration and grants, apply the additive production migration, release only the tested source using the existing deployment workflow, verify basic live routes without creating test customers, and record new production deployment ID/time. If a gate fails, stop without production changes and report the exact blocker. No social publishing in this engineering task.
