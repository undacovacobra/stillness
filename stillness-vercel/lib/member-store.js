import { createHash } from 'node:crypto';

async function membershipRpc(name, input) {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const secret = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !secret) throw new Error('Membership storage is unavailable.');

  const headers = { apikey: secret, 'Content-Type': 'application/json' };
  // Supabase's opaque secret keys are accepted in the gateway header only.
  if (!secret.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + secret;

  try {
    const endpoint = new URL('/rest/v1/rpc/' + name, url);
    const result = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) throw new Error();
    return await result.json();
  } catch {
    throw new Error('Membership storage is unavailable.');
  }
}

export function getMember(userId, verifiedEmail = null) {
  return membershipRpc('stillness_get_member', { p_user_id: userId, p_email: verifiedEmail });
}

export function startFreeTrial(userId, { deviceHash, networkHash }) {
  return membershipRpc('stillness_start_free_trial', {
    p_user_id: userId,
    p_device_hash: deviceHash,
    p_network_hash: networkHash,
  });
}

export function recordMarketingMilestone(userId, stage, source = null) {
  return membershipRpc('stillness_marketing_touch', { p_user_id: userId, p_stage: stage, p_source: source });
}

export function readMarketingSummary() {
  return membershipRpc('stillness_marketing_summary', {});
}

export function recordMarketingCapture(userId, touch) {
  return membershipRpc('stillness_marketing_capture_v2', {
    p_user_id: userId, p_visit_id: touch.id, p_source: touch.source,
    p_medium: touch.medium, p_campaign: touch.campaign, p_content: touch.content
  });
}

export function readMarketingEvents() {
  return membershipRpc('stillness_marketing_summary_v2', {});
}

export function saveProfile(userId, { name, goal }) {
  return membershipRpc('stillness_save_profile', { p_user_id: userId, p_name: name, p_goal: goal });
}

export function setEmailPreference(userId, enabled) {
  return membershipRpc('stillness_set_email_preference', { p_user_id: userId, p_enabled: enabled });
}

export function claimTrialEmail({ userId, kinds, recipients, mode }) {
  return membershipRpc('stillness_claim_trial_email', {
    p_user_id: userId, p_kinds: kinds, p_recipients: recipients, p_mode: mode,
  });
}

export function finishTrialEmail({ userId, kind, attempts, outcome }) {
  return membershipRpc('stillness_finish_trial_email', {
    p_user_id: userId, p_kind: kind, p_attempts: attempts, p_outcome: outcome,
  });
}

export function listMembers({ limit = 100, offset = 0, search = '' } = {}) {
  return membershipRpc('stillness_admin_members', { p_limit: limit, p_offset: offset, p_search: search });
}

export function getAdminEmail() {
  return membershipRpc('stillness_admin_email', {});
}

export function listAdminActivity(beforeId) {
  return membershipRpc('stillness_list_admin_activity', { p_before_id: beforeId });
}

export function queueOwnerAlert({ id, kind, details = {} }) {
  return membershipRpc('stillness_queue_owner_alert', { p_id: id, p_kind: kind, p_details: details });
}

export function claimOwnerAlert(id) {
  return membershipRpc('stillness_claim_owner_alert', { p_id: id });
}

export function finishOwnerAlert({ id, attempts, outcome }) {
  return membershipRpc('stillness_finish_owner_alert', { p_id: id, p_attempts: attempts, p_outcome: outcome });
}

export function ownerCreditStatus() {
  return membershipRpc('stillness_owner_credit_status', {});
}

export function saveCreditBalance(cents) {
  return membershipRpc('stillness_save_credit_balance', { p_cents: cents });
}

export function saveEmailTemplate(ownerId, { kind, subject = null, body = null }) {
  return membershipRpc('stillness_save_email_template', { p_owner: ownerId, p_kind: kind, p_subject: subject, p_body: body });
}

export function setStripeCustomer(userId, stripeCustomerId) {
  return membershipRpc('stillness_set_stripe_customer', { p_user_id: userId, p_customer_id: stripeCustomerId });
}

export function findMemberByCustomer(stripeCustomerId) {
  return membershipRpc('stillness_find_member_by_customer', { p_customer_id: stripeCustomerId });
}

export function claimTrialCard(userId, customerId, setupId, cardFingerprint) {
  const cardHash = typeof cardFingerprint === 'string' && cardFingerprint
    ? createHash('sha256').update(cardFingerprint).digest('hex')
    : null;
  return membershipRpc('stillness_claim_trial_card', {
    p_user_id: userId,
    p_customer_id: customerId,
    p_setup_id: setupId,
    p_card_hash: cardHash,
  });
}

export function applyBillingEvent({
  eventId,
  eventCreated = 0,
  userId,
  customerId,
  subscriptionId = null,
  status = null,
  periodEndsAt = null,
  periodStartsAt = null,
  entitlement,
  trialClaimId = null,
  topupPurchaseId = null,
  cancelAtPeriodEnd = null,
}) {
  return membershipRpc('stillness_apply_billing_event', {
    p_event_id: eventId,
    p_event_created: eventCreated,
    p_user_id: userId,
    p_customer_id: customerId,
    p_subscription_id: subscriptionId,
    p_status: status,
    p_period_ends_at: periodEndsAt,
    p_period_starts_at: periodStartsAt,
    p_entitlement: entitlement,
    p_trial_claim_id: trialClaimId,
    p_topup_purchase_id: topupPurchaseId,
    p_cancel_at_period_end: cancelAtPeriodEnd,
  });
}

export function reserveUsage(userId, requestId, { seconds = 0, kind = 'voice' } = {}) {
  return membershipRpc('stillness_reserve_usage', {
    p_user_id: userId,
    p_request_id: requestId,
    p_seconds: seconds,
    p_kind: kind === 'tts' ? 'voice' : kind,
  });
}

export function settleUsage(userId, requestId, usedSeconds) {
  return membershipRpc('stillness_settle_usage', {
    p_user_id: userId,
    p_request_id: requestId,
    p_used_seconds: usedSeconds,
  });
}
