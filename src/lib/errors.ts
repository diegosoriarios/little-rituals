const knownMessages: Record<string, string> = {
  not_authenticated: 'Please sign in again.',
  adult_required: 'You must be 18 or older to use Little Rituals.',
  invalid_display_name: 'Enter a display name.',
  invalid_invite: 'That code is invalid, expired, or already used.',
  already_paired: 'You are already paired.',
  cannot_join_own_invite: 'Use a code from your partner.',
  invite_rate_limited: 'Too many codes generated. Try again in a little while.',
  invalid_intensity: 'Choose an intensity ceiling.',
  profile_not_found: 'Finish setting up your profile first.',
  invalid_mode: 'Choose whether this is never or not lately.',
  invalid_tag: 'Choose a valid no-list tag.',
  invalid_note: 'Keep a no-list note to 80 characters or fewer.',
  no_list_entry_required: 'Choose a tag or enter a note.',
  no_list_entry_not_found: 'That no-list entry could not be found.',
  no_list_limit: 'You can keep up to 5 no-list entries. Remove one to add another.',
  not_couple_member: 'You are not part of this couple anymore.',
  couple_not_active: 'This couple space is not active right now.',
  couple_not_found: 'This couple space could not be found.',
  couple_not_paused: 'This couple space is not paused.',
  not_pause_initiator: 'Only the partner who paused can resume.',
  task_not_found: 'That task could not be found.',
  task_not_pending: 'That task has already been resolved.',
  task_not_resolved: 'You can rate this once it has been resolved.',
  not_task_assignee: 'You can only rate tasks assigned to you.',
  invalid_rating: 'Choose Loved, OK, or Not for me.',
  invalid_reward_label: 'Enter a reward label of 120 characters or fewer.',
  invalid_reward_cost: 'Enter a whole-number point cost above 0.',
  reward_not_found: 'That reward could not be found.',
  reward_archived: 'That reward has been archived.',
  insufficient_points: 'Not enough points for that yet.',
  paid_required: 'This is available on the paid plan.',
  reroll_not_assignee: 'You can only reroll a task assigned to you.',
  reroll_already_used: 'You already rerolled this task slot this period.',
  you_pick_partner_only: 'You can only you-pick a task assigned to your partner.',
  intensity_not_allowed: 'Choose an intensity within your shared consent limits.',
  self_confirm: 'Your partner confirms the task assigned to you.',
  period_closed: 'This period has already closed.',
  no_library_tasks: 'No eligible tasks are available right now.',
  invalid_response: 'Something went wrong. Please try again.',
  'Invalid login credentials': 'Email or password is incorrect.',
  'User already registered': 'An account with this email already exists.',
  'Email not confirmed': 'Confirm your email before signing in.',
  'Password should be at least': 'Use a password with at least 8 characters.',
  'Unable to validate email address': 'Enter a valid email address.',
  'Failed to fetch': 'Could not reach the server. Check your connection and try again.',
  forbidden: 'This area is only available to the app admin.',
  library_task_not_found: 'That library idea could not be found.',
  invalid_delta: 'Enter a non-zero whole number for the points change.',
  invalid_streak: 'Enter a streak between 0 and 100000.',
  error_log_rate_limited: 'Too many errors were reported just now.',
  feature_flag_disabled: 'That content category is turned off in feature flags.',
  feature_flag_not_found: 'That feature flag does not exist.',
  invalid_flag_value: 'Choose whether the feature flag is on or off.',
};

import { logClientError } from './error-logging';

export function errorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && 'message' in error
          ? String(error.message)
          : '';

  for (const [needle, message] of Object.entries(knownMessages)) {
    if (raw.includes(needle)) {
      return message;
    }
  }

  return raw || 'Something went wrong. Please try again.';
}

// Converts an error to a user-facing message and reports it to the admin error
// log. Use in catch blocks instead of calling errorMessage directly.
export function reportError(error: unknown): string {
  logClientError(error);
  return errorMessage(error);
}
