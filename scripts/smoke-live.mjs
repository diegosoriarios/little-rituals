#!/usr/bin/env node
// Live smoke test for Little Rituals against a hosted Supabase project.
//
// Required env (loaded from .env when present):
//   EXPO_PUBLIC_SUPABASE_URL
//   EXPO_PUBLIC_SUPABASE_ANON_KEY
//
// Optional env:
//   SUPABASE_SERVICE_ROLE_KEY  enables admin user creation, a paid-plan couple
//                              for reroll/you-pick checks, and cleanup of the
//                              test users/couples. Never expose in the app.
//   SMOKE_EMAIL_DOMAIN         defaults to "example.com"
//
// The script only talks to the public API with the anon key for all game
// actions, so it exercises RLS and RPC permissions the same way the app does.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------- env loading

function loadDotEnv(path) {
  if (!existsSync(path)) {
    return;
  }

  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith('#')) {
      continue;
    }

    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);

    if (!match) {
      continue;
    }

    const [, key, rawValue] = match;

    if (process.env[key] !== undefined) {
      continue;
    }

    let value = rawValue.trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    process.env[key] = value;
  }
}

loadDotEnv(resolve(ROOT, '.env'));

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? '';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const EMAIL_DOMAIN = process.env.SMOKE_EMAIL_DOMAIN ?? 'example.com';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY. ' +
      'Add them to .env or export them before running.',
  );
  process.exit(1);
}

if (SUPABASE_URL.includes('your-project-ref')) {
  console.error('.env still contains the example Supabase URL from .env.example.');
  process.exit(1);
}

// -------------------------------------------------------------------- helpers

const MIN_SEED = { libraryTasks: 16, actTags: 10 };
const RUN_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = `Smoke!${RUN_ID}`;
const WRONG_CODE = '00000000';
const UNDERAGE_DOB = isoDateYearsAgo(10);
const ADULT_DOB = isoDateYearsAgo(30);
const RUN_AT = new Date().toISOString();

const createdUsers = [];
const createdCouples = new Set();
let failedSteps = 0;
let passedSteps = 0;

function isoDateYearsAgo(years) {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date.toISOString().slice(0, 10);
}

function unwrap(data) {
  return Array.isArray(data) ? data[0] : data;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function assertDeepEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);

  if (a !== b) {
    throw new Error(`${label}: expected ${b}, got ${a}`);
  }
}

async function step(name, fn) {
  try {
    await fn();
    passedSteps += 1;
    console.log(`  \u2713 ${name}`);
  } catch (error) {
    failedSteps += 1;
    console.error(`  \u2717 ${name}`);
    console.error(`      ${error instanceof Error ? error.message : String(error)}`);
  }
}

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

const admin = SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

async function rpc(client, fn, args = {}) {
  const { data, error } = await client.rpc(fn, args);

  if (error) {
    throw new Error(`${fn} failed: ${error.message}`);
  }

  return unwrap(data);
}

async function expectRpcError(client, fn, args, fragment) {
  const { data, error } = await client.rpc(fn, args);

  if (!error) {
    throw new Error(
      `${fn} was expected to fail with "${fragment}" but succeeded: ${JSON.stringify(data)}`,
    );
  }

  if (fragment && !error.message.toLowerCase().includes(fragment.toLowerCase())) {
    throw new Error(
      `${fn} was expected to fail with "${fragment}", got "${error.message}"`,
    );
  }

  return error.message;
}

async function selectRows(client, table, columns, configure) {
  let query = client.from(table).select(columns);

  if (configure) {
    query = configure(query);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`select ${table} failed: ${error.message}`);
  }

  return data ?? [];
}

async function countRows(client, table) {
  const { count, error } = await client
    .from(table)
    .select('*', { count: 'exact', head: true });

  if (error) {
    throw new Error(`count ${table} failed: ${error.message}`);
  }

  return count;
}

async function createUser(label) {
  const email = `smoke-${RUN_ID}-${label}@${EMAIL_DOMAIN}`;
  const client = makeClient();

  if (admin) {
    const { error: createError } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });

    if (createError) {
      throw new Error(`createUser(${label}) failed: ${createError.message}`);
    }
  } else {
    const { data, error } = await client.auth.signUp({
      email,
      password: PASSWORD,
    });

    if (error) {
      throw new Error(`signUp(${label}) failed: ${error.message}`);
    }

    if (!data.session) {
      throw new Error(
        'Sign-up returned no session. Either disable Auth "Confirm email" for this dev ' +
          'project or provide SUPABASE_SERVICE_ROLE_KEY so users can be created pre-confirmed.',
      );
    }
  }

  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });

  if (signInError) {
    throw new Error(`signIn(${label}) failed: ${signInError.message}`);
  }

  const { data: userData, error: userError } = await client.auth.getUser();

  if (userError || !userData.user) {
    throw new Error(
      `getUser(${label}) failed: ${userError?.message ?? 'no user returned'}`,
    );
  }

  const user = {
    label,
    email,
    password: PASSWORD,
    client,
    userId: userData.user.id,
  };

  createdUsers.push(user);
  return user;
}

async function activeCoupleId(client, userId) {
  const rows = await selectRows(
    client,
    'couple_members',
    'couple_id, is_active',
    (query) => query.eq('user_id', userId).eq('is_active', true),
  );

  return rows[0]?.couple_id ?? null;
}

async function fetchTasks(client, coupleId, periodKey) {
  return selectRows(
    client,
    'tasks',
    'id, couple_id, period_key, assignee_id, text, intensity, primary_act_tag, act_tags, status, invalidation_reason, confirmed_by, resolved_by',
    (query) => query.eq('couple_id', coupleId).eq('period_key', periodKey),
  );
}

async function getTask(client, taskId) {
  const rows = await selectRows(
    client,
    'tasks',
    'id, status, invalidation_reason, assignee_id, primary_act_tag, intensity, text',
    (query) => query.eq('id', taskId),
  );

  return rows[0] ?? null;
}

async function pairCouple(inviter, joiner) {
  const invite = await rpc(inviter.client, 'create_pairing_invite');
  assert(
    typeof invite?.code === 'string' && /^[0-9A-F]{8}$/.test(invite.code),
    `invite code has unexpected shape: ${JSON.stringify(invite)}`,
  );

  await rpc(joiner.client, 'join_couple', { p_code: invite.code });

  const inviterCouple = await activeCoupleId(inviter.client, inviter.userId);
  const joinerCouple = await activeCoupleId(joiner.client, joiner.userId);

  assert(inviterCouple && inviterCouple === joinerCouple, 'couple ids do not match after join');

  createdCouples.add(inviterCouple);
  return { coupleId: inviterCouple, code: invite.code };
}

// ----------------------------------------------------------------------- main

async function main() {
  console.log(`Little Rituals live smoke test — run ${RUN_ID}`);
  console.log(`Project: ${SUPABASE_URL}`);
  console.log(
    `Mode: ${admin ? 'anon + service role (admin setup/cleanup, paid couple)' : 'anon only (no cleanup, free couple only)'}\n`,
  );

  const users = {};
  const state = {};

  try {
    console.log('Schema and seed data');
    await step('create test users (A, B, C, D)', async () => {
      users.A = await createUser('a');
      users.B = await createUser('b');
      users.C = await createUser('c');
      users.D = await createUser('d');
    });

    await step(`seed: library_tasks >= ${MIN_SEED.libraryTasks}`, async () => {
      const count = await countRows(users.A.client, 'library_tasks');
      assert(
        count >= MIN_SEED.libraryTasks,
        `library_tasks count: expected >= ${MIN_SEED.libraryTasks}, got ${count}`,
      );
    });

    await step(`seed: act_tags >= ${MIN_SEED.actTags}`, async () => {
      const count = await countRows(users.A.client, 'act_tags');
      assert(
        count >= MIN_SEED.actTags,
        `act_tags count: expected >= ${MIN_SEED.actTags}, got ${count}`,
      );
    });

    console.log('\nProfiles and adult gate');
    await step('underage profile is rejected (C)', async () => {
      await expectRpcError(
        users.C.client,
        'complete_profile',
        { p_display_name: 'Too Young', p_birth_date: UNDERAGE_DOB, p_intensity_max: 'funny' },
        'adult_required',
      );
    });

    await step('complete profiles with intensity ceilings', async () => {
      await rpc(users.A.client, 'complete_profile', {
        p_display_name: 'Smoke A',
        p_birth_date: ADULT_DOB,
        p_intensity_max: 'verySexy',
      });
      await rpc(users.B.client, 'complete_profile', {
        p_display_name: 'Smoke B',
        p_birth_date: ADULT_DOB,
        p_intensity_max: 'sexy',
      });
      await rpc(users.C.client, 'complete_profile', {
        p_display_name: 'Smoke C',
        p_birth_date: ADULT_DOB,
        p_intensity_max: 'verySexy',
      });
      await rpc(users.D.client, 'complete_profile', {
        p_display_name: 'Smoke D',
        p_birth_date: ADULT_DOB,
        p_intensity_max: 'sexy',
      });

      const profiles = await selectRows(
        users.A.client,
        'profiles',
        'id, display_name, is_adult, intensity_max',
        (query) => query.eq('id', users.A.userId),
      );

      assertEqual(profiles.length, 1, 'A profile rows');
      assertEqual(profiles[0].is_adult, true, 'A is_adult');
      assertEqual(profiles[0].intensity_max, 'verySexy', 'A intensity_max');
    });

    console.log('\nPairing');
    await step('invalid invite code is rejected', async () => {
      await expectRpcError(users.B.client, 'join_couple', { p_code: WRONG_CODE }, 'invalid_invite');
    });

    await step('A invites, B joins', async () => {
      const first = await rpc(users.A.client, 'create_pairing_invite');
      const badCode = first.code === WRONG_CODE ? '00000001' : WRONG_CODE;
      await expectRpcError(users.B.client, 'join_couple', { p_code: badCode }, 'invalid_invite');
      await rpc(users.B.client, 'join_couple', { p_code: first.code });

      const coupleA = await activeCoupleId(users.A.client, users.A.userId);
      const coupleB = await activeCoupleId(users.B.client, users.B.userId);

      assert(coupleA && coupleA === coupleB, 'couple ids differ after join');
      state.couple1 = coupleA;
      createdCouples.add(coupleA);
    });

    await step('paired user cannot create another invite or join again', async () => {
      await expectRpcError(users.A.client, 'create_pairing_invite', {}, 'already_paired');
      await expectRpcError(users.B.client, 'join_couple', { p_code: WRONG_CODE }, 'already_paired');
    });

    await step('C invites, D joins', async () => {
      const { coupleId } = await pairCouple(users.C, users.D);
      state.couple2 = coupleId;
    });

    console.log('\nTask generation (couple 1, free / weekly)');
    await step('ensure_current_period is idempotent and generates one task per partner', async () => {
      const period = await rpc(users.A.client, 'ensure_current_period', {
        p_couple_id: state.couple1,
      });

      assert(typeof period.periodKey === 'string' && period.periodKey.length > 0, 'periodKey missing');
      assertEqual(period.outcome, null, 'current period outcome');

      const again = await rpc(users.B.client, 'ensure_current_period', {
        p_couple_id: state.couple1,
      });
      assertEqual(again.periodKey, period.periodKey, 'periodKey on repeat call');

      state.periodKey = period.periodKey;

      const tasks = await fetchTasks(users.A.client, state.couple1, period.periodKey);
      assertEqual(tasks.length, 2, 'generated task count');
      assertEqual(
        tasks.filter((task) => task.status === 'pending').length,
        2,
        'pending generated task count',
      );

      const assignees = tasks.map((task) => task.assignee_id).sort();
      assertDeepEqual(
        assignees,
        [users.A.userId, users.B.userId].sort(),
        'task assignees',
      );

      // Free plan cap is "cute" (level 2), regardless of member ceilings.
      for (const task of tasks) {
        assert(
          task.intensity === 'funny' || task.intensity === 'cute',
          `free-plan task exceeded cap: ${task.intensity}`,
        );
      }

      state.taskA = tasks.find((task) => task.assignee_id === users.A.userId);
      state.taskB = tasks.find((task) => task.assignee_id === users.B.userId);
    });

    console.log('\nPaid-only gating (free couple, pending tasks)');
    await step('free plan rejects reroll and you-pick', async () => {
      await expectRpcError(
        users.B.client,
        'reroll_task',
        { p_task_id: state.taskB.id },
        'paid_required',
      );
      await expectRpcError(
        users.A.client,
        'you_pick_task',
        { p_task_id: state.taskB.id, p_intensity: 'cute' },
        'paid_required',
      );
    });

    console.log('\nConfirmation, streak, points, ratings (couple 1)');
    await step('assignee cannot confirm their own task', async () => {
      await expectRpcError(users.A.client, 'confirm_task', { p_task_id: state.taskA.id }, 'self_confirm');
    });

    await step('partner confirms first task: +10 points, streak increments', async () => {
      const result = await rpc(users.B.client, 'confirm_task', { p_task_id: state.taskA.id });

      assertEqual(result.ok, true, 'confirm ok');
      assertEqual(result.status, 'confirmed', 'confirm status');
      assertEqual(result.pointsAwarded, 10, 'pointsAwarded');
      assertEqual(result.streakIncremented, true, 'streakIncremented');
      assertEqual(result.streak, 1, 'streak');
      assertEqual(result.pointsBalance, 10, 'pointsBalance');
    });

    await step('confirming an already confirmed task is idempotent', async () => {
      const result = await rpc(users.B.client, 'confirm_task', { p_task_id: state.taskA.id });
      assertEqual(result.ok, false, 'second confirm ok');
      assertEqual(result.reason, 'alreadyConfirmed', 'second confirm reason');
    });

    await step('partner confirms second task: +10 points, streak stays 1', async () => {
      const result = await rpc(users.A.client, 'confirm_task', { p_task_id: state.taskB.id });

      assertEqual(result.ok, true, 'confirm ok');
      assertEqual(result.pointsAwarded, 10, 'pointsAwarded');
      assertEqual(result.streakIncremented, false, 'streakIncremented');
      assertEqual(result.streak, 1, 'streak');
      assertEqual(result.pointsBalance, 20, 'pointsBalance');
    });

    await step('assignee rates own confirmed task; non-assignee cannot', async () => {
      const rated = await rpc(users.A.client, 'rate_task', {
        p_task_id: state.taskA.id,
        p_value: 'loved',
      });
      assertEqual(rated.ok, true, 'rate ok');
      assertEqual(rated.value, 'loved', 'rate value');

      await expectRpcError(
        users.A.client,
        'rate_task',
        { p_task_id: state.taskB.id, p_value: 'ok' },
        'not_task_assignee',
      );

      await expectRpcError(
        users.A.client,
        'rate_task',
        { p_task_id: state.taskA.id, p_value: 'amazing' },
        'invalid_rating',
      );
    });

    await step('ratings are private to the rating member (RLS)', async () => {
      const own = await selectRows(
        users.A.client,
        'ratings',
        'id, task_id, member_id, value',
        (query) => query.eq('task_id', state.taskA.id),
      );
      const partner = await selectRows(
        users.B.client,
        'ratings',
        'id, task_id, member_id, value',
        (query) => query.eq('task_id', state.taskA.id),
      );

      assertEqual(own.length, 1, 'A sees own rating');
      assertEqual(partner.length, 0, 'B sees partner rating');
    });

    console.log('\nRewards (couple 1)');
    await step('reward validation', async () => {
      await expectRpcError(
        users.A.client,
        'create_reward',
        { p_label: 'Bad cost', p_cost: 0 },
        'invalid_reward_cost',
      );
      await expectRpcError(
        users.A.client,
        'create_reward',
        { p_label: '   ', p_cost: 10 },
        'invalid_reward_label',
      );
    });

    await step('create, update, redeem, and archive rewards', async () => {
      const reward = await rpc(users.A.client, 'create_reward', {
        p_label: 'Smoke treat',
        p_cost: 10,
      });
      assertEqual(reward.cost, 10, 'created cost');
      state.rewardId = reward.id;

      const updated = await rpc(users.A.client, 'update_reward', {
        p_reward_id: reward.id,
        p_label: 'Smoke treat (edited)',
        p_cost: 10,
      });
      assertEqual(updated.label, 'Smoke treat (edited)', 'updated label');

      const first = await rpc(users.B.client, 'redeem_reward', { p_reward_id: reward.id });
      assertEqual(first.ok, true, 'redeem ok');
      assertEqual(first.pointsBalance, 10, 'balance after first redemption');
      assertEqual(first.redemption.reward_label, 'Smoke treat (edited)', 'snapshot label');

      const second = await rpc(users.A.client, 'redeem_reward', { p_reward_id: reward.id });
      assertEqual(second.pointsBalance, 0, 'balance after second redemption');

      await expectRpcError(
        users.A.client,
        'redeem_reward',
        { p_reward_id: reward.id },
        'insufficient_points',
      );

      const pricey = await rpc(users.A.client, 'create_reward', {
        p_label: 'Too pricey',
        p_cost: 999,
      });
      await expectRpcError(
        users.A.client,
        'redeem_reward',
        { p_reward_id: pricey.id },
        'insufficient_points',
      );

      const archived = await rpc(users.A.client, 'archive_reward', { p_reward_id: pricey.id });
      assertEqual(archived.archived, true, 'archived flag');
      await expectRpcError(
        users.A.client,
        'redeem_reward',
        { p_reward_id: pricey.id },
        'reward_archived',
      );

      const archivedMain = await rpc(users.A.client, 'archive_reward', { p_reward_id: reward.id });
      assertEqual(archivedMain.archived, true, 'main reward archived');
    });

    console.log('\nVeto, cooldown, no-list, pause (couple 2)');
    await step('ensure period and generate tasks for couple 2', async () => {
      const period = await rpc(users.C.client, 'ensure_current_period', {
        p_couple_id: state.couple2,
      });
      state.periodKey2 = period.periodKey;

      const tasks = await fetchTasks(users.C.client, state.couple2, period.periodKey);
      assertEqual(tasks.length, 2, 'couple 2 task count');

      state.taskC = tasks.find((task) => task.assignee_id === users.C.userId);
      state.taskD = tasks.find((task) => task.assignee_id === users.D.userId);
      assert(state.taskC && state.taskD, 'couple 2 tasks missing an assignee');
    });

    await step('partner vetoes task and creates a cooldown row', async () => {
      const result = await rpc(users.C.client, 'veto_task', { p_task_id: state.taskD.id });
      assertEqual(result.ok, true, 'veto ok');
      assertEqual(result.status, 'vetoed', 'veto status');

      const after = await getTask(users.C.client, state.taskD.id);
      assertEqual(after.status, 'vetoed', 'task status after veto');

      const cooldowns = await selectRows(
        users.C.client,
        'veto_cooldowns',
        'couple_id, tag, veto_count, remaining_generations',
        (query) => query.eq('couple_id', state.couple2).eq('tag', state.taskD.primary_act_tag),
      );

      assertEqual(cooldowns.length, 1, 'cooldown row count');
      assertEqual(cooldowns[0].veto_count, 1, 'veto_count');
      assertEqual(cooldowns[0].remaining_generations, 0, 'remaining_generations');
    });

    await step('vetoing an already resolved task returns alreadyResolved', async () => {
      const result = await rpc(users.C.client, 'veto_task', { p_task_id: state.taskD.id });
      assertEqual(result.ok, false, 'second veto ok');
      assertEqual(result.reason, 'alreadyResolved', 'second veto reason');
    });

    await step('assignee can rate a vetoed task; partner cannot see it', async () => {
      const rated = await rpc(users.D.client, 'rate_task', {
        p_task_id: state.taskD.id,
        p_value: 'notForMe',
      });
      assertEqual(rated.ok, true, 'rate vetoed task ok');

      const own = await selectRows(
        users.D.client,
        'ratings',
        'id',
        (query) => query.eq('task_id', state.taskD.id),
      );
      const partner = await selectRows(
        users.C.client,
        'ratings',
        'id',
        (query) => query.eq('task_id', state.taskD.id),
      );

      assertEqual(own.length, 1, 'D sees own rating');
      assertEqual(partner.length, 0, 'C sees partner rating');
    });

    await step('no-list validation and pending-task invalidation', async () => {
      await expectRpcError(
        users.C.client,
        'add_no_list_entry',
        { p_mode: 'never', p_tag: 'not_a_real_tag', p_note: null },
        'invalid_tag',
      );
      await expectRpcError(
        users.C.client,
        'add_no_list_entry',
        { p_mode: 'never', p_tag: null, p_note: null },
        'no_list_entry_required',
      );

      const entry = await rpc(users.C.client, 'add_no_list_entry', {
        p_mode: 'never',
        p_tag: state.taskC.primary_act_tag,
        p_note: null,
      });
      assert(typeof entry.id === 'string', 'no-list entry id missing');

      const after = await getTask(users.C.client, state.taskC.id);
      assertEqual(after.status, 'invalidated', 'task status after no-list entry');
      assertEqual(after.invalidation_reason, 'consent', 'invalidation reason');

      const rows = await selectRows(
        users.D.client,
        'no_list_entries',
        'id, user_id, tag',
        (query) => query.eq('id', entry.id),
      );
      assertEqual(rows.length, 1, 'partner can see shared no-list entry');

      await rpc(users.C.client, 'remove_no_list_entry', { p_entry_id: entry.id });
      await expectRpcError(
        users.C.client,
        'remove_no_list_entry',
        { p_entry_id: entry.id },
        'no_list_entry_not_found',
      );
    });

    await step('pause invalidates pending tasks, marks period skipped, only initiator resumes', async () => {
      const paused = await rpc(users.C.client, 'pause_couple', { p_couple_id: state.couple2 });
      assertEqual(paused.status, 'paused', 'pause status');
      assertEqual(paused.pausedBy, users.C.userId, 'pausedBy');

      const couple = await selectRows(
        users.C.client,
        'couples',
        'id, status, paused_by, paused_at',
        (query) => query.eq('id', state.couple2),
      );
      assertEqual(couple[0].status, 'paused', 'couple status');

      const tasks = await fetchTasks(users.D.client, state.couple2, state.periodKey2);
      assertEqual(
        tasks.filter((task) => task.status === 'pending').length,
        0,
        'pending tasks after pause',
      );

      const periods = await selectRows(
        users.C.client,
        'streak_periods',
        'period_key, outcome',
        (query) => query.eq('couple_id', state.couple2).eq('period_key', state.periodKey2),
      );
      assertEqual(periods[0]?.outcome, 'skipped', 'paused period outcome');

      await expectRpcError(
        users.D.client,
        'resume_couple',
        { p_couple_id: state.couple2 },
        'not_pause_initiator',
      );

      const resumed = await rpc(users.C.client, 'resume_couple', { p_couple_id: state.couple2 });
      assertEqual(resumed.status, 'active', 'resume status');
    });

    console.log('\nRLS isolation between couples');
    await step('couple 1 cannot read couple 2 data', async () => {
      const tasks = await selectRows(users.A.client, 'tasks', 'id', (query) =>
        query.eq('couple_id', state.couple2),
      );
      const rewards = await selectRows(users.A.client, 'rewards', 'id', (query) =>
        query.eq('couple_id', state.couple2),
      );
      const ledger = await selectRows(users.A.client, 'points_ledger', 'id', (query) =>
        query.eq('couple_id', state.couple2),
      );
      const couples = await selectRows(users.A.client, 'couples', 'id', (query) =>
        query.eq('id', state.couple2),
      );

      assertEqual(tasks.length, 0, 'leaked tasks');
      assertEqual(rewards.length, 0, 'leaked rewards');
      assertEqual(ledger.length, 0, 'leaked ledger');
      assertEqual(couples.length, 0, 'leaked couple');
    });

    await step('outsider RPC calls are rejected', async () => {
      await expectRpcError(
        users.D.client,
        'ensure_current_period',
        { p_couple_id: state.couple1 },
        'not_couple_member',
      );
      await expectRpcError(
        users.D.client,
        'pause_couple',
        { p_couple_id: state.couple1 },
        'not_couple_member',
      );
      await expectRpcError(
        users.D.client,
        'redeem_reward',
        { p_reward_id: state.rewardId },
        'reward_not_found',
      );
    });

    if (admin) {
      console.log('\nPaid plan (reroll / you-pick) with admin setup');
      const E = await createUser('e');
      const F = await createUser('f');
      users.E = E;
      users.F = F;

      await step('set up a paid couple at cap "cute"', async () => {
        await rpc(E.client, 'complete_profile', {
          p_display_name: 'Smoke E',
          p_birth_date: ADULT_DOB,
          p_intensity_max: 'cute',
        });
        await rpc(F.client, 'complete_profile', {
          p_display_name: 'Smoke F',
          p_birth_date: ADULT_DOB,
          p_intensity_max: 'sexy',
        });

        const { coupleId } = await pairCouple(E, F);
        state.couple3 = coupleId;

        const { error } = await admin
          .from('couples')
          .update({ plan: 'paid', points_balance: 100 })
          .eq('id', coupleId);
        assert(!error, `admin couple update failed: ${error?.message}`);

        const period = await rpc(E.client, 'ensure_current_period', { p_couple_id: coupleId });
        state.periodKey3 = period.periodKey;

        const tasks = await fetchTasks(E.client, coupleId, period.periodKey);
        assertEqual(tasks.length, 2, 'couple 3 task count');
        assert(
          tasks.every((task) => task.intensity === 'funny' || task.intensity === 'cute'),
          'effective cap (cute) not enforced for paid couple',
        );

        state.taskE = tasks.find((task) => task.assignee_id === E.userId);
        state.taskF = tasks.find((task) => task.assignee_id === F.userId);
        assert(state.taskE && state.taskF, 'couple 3 tasks missing an assignee');
      });

      await step('assignee rerolls their task once for 30 points', async () => {
        const result = await rpc(F.client, 'reroll_task', { p_task_id: state.taskF.id });

        assertEqual(result.ok, true, 'reroll ok');
        assert(result.task.id !== state.taskF.id, 'reroll did not create a new task');
        assertEqual(result.replacedTaskId, state.taskF.id, 'replacedTaskId');
        assertEqual(result.pointsBalance, 70, 'balance after reroll');

        const old = await getTask(F.client, state.taskF.id);
        assertEqual(old.status, 'rerolled', 'old task status');

        state.taskF = result.task;
      });

      await step('second reroll in the same slot is rejected', async () => {
        await expectRpcError(
          F.client,
          'reroll_task',
          { p_task_id: state.taskF.id },
          'reroll_already_used',
        );
      });

      await step('partner you-pick enforces cap, charges 40 points, and is partner-only', async () => {
        await expectRpcError(
          E.client,
          'you_pick_task',
          { p_task_id: state.taskF.id, p_intensity: 'sexy' },
          'intensity_not_allowed',
        );
        await expectRpcError(
          F.client,
          'you_pick_task',
          { p_task_id: state.taskF.id, p_intensity: 'cute' },
          'you_pick_partner_only',
        );

        const picked = await rpc(E.client, 'you_pick_task', {
          p_task_id: state.taskF.id,
          p_intensity: 'cute',
        });

        assertEqual(picked.ok, true, 'you-pick ok');
        assert(picked.task.id !== state.taskF.id, 'you-pick did not create a new task');
        assertEqual(picked.task.intensity, 'cute', 'you-pick intensity');
        assertEqual(picked.pointsBalance, 30, 'balance after you-pick');

        state.taskF = picked.task;
      });

      await step('replacement task can be confirmed and rated', async () => {
        const confirmed = await rpc(E.client, 'confirm_task', { p_task_id: state.taskF.id });
        assertEqual(confirmed.ok, true, 'confirm replacement ok');
        assertEqual(confirmed.pointsBalance, 40, 'balance after confirming replacement');

        const rated = await rpc(F.client, 'rate_task', {
          p_task_id: state.taskF.id,
          p_value: 'ok',
        });
        assertEqual(rated.ok, true, 'rate replacement ok');
      });
    } else {
      console.log(
        '\nSkipping paid reroll/you-pick checks (set SUPABASE_SERVICE_ROLE_KEY to enable).',
      );
    }

    if (admin) {
      console.log('\nAdmin RPCs, overrides, and error logging');
      const logMessage = `Smoke test error ${RUN_ID}`;

      await step('bootstrap A as admin; am_i_admin is true only for A', async () => {
        const { error: adminInsertError } = await admin
          .from('admin_users')
          .upsert({ user_id: users.A.userId });

        assert(!adminInsertError, `admin bootstrap failed: ${adminInsertError?.message}`);

        const flagA = await rpc(users.A.client, 'am_i_admin');
        const flagB = await rpc(users.B.client, 'am_i_admin');

        assertEqual(flagA, true, 'A am_i_admin');
        assertEqual(flagB, false, 'B am_i_admin');
      });

      await step('non-admin is rejected from admin RPCs', async () => {
        await expectRpcError(users.B.client, 'admin_list_couples', {}, 'forbidden');
        await expectRpcError(
          users.B.client,
          'admin_adjust_points',
          { p_couple_id: state.couple1, p_delta: 999, p_note: 'nope' },
          'forbidden',
        );
        await expectRpcError(users.B.client, 'admin_list_errors', {}, 'forbidden');
      });

      await step('admin lists couples and reads couple detail', async () => {
        const list = await rpc(users.A.client, 'admin_list_couples');
        assert(Array.isArray(list), 'admin_list_couples did not return an array');
        assert(
          list.some((couple) => couple.id === state.couple1),
          'couple 1 missing from admin_list_couples',
        );

        const detail = await rpc(users.A.client, 'admin_get_couple', {
          p_couple_id: state.couple1,
        });

        assertEqual(detail.id, state.couple1, 'detail id');
        assertEqual(detail.members.length, 2, 'detail members');
        assert(Array.isArray(detail.tasks), 'detail tasks missing');
      });

      await step('admin assigns a verySexy idea, overriding the free-plan / consent cap', async () => {
        const tasks = await selectRows(users.A.client, 'library_tasks', 'id, intensity', (query) =>
          query.eq('intensity', 'verySexy').limit(2),
        );
        assertEqual(tasks.length, 2, 'verySexy library samples');

        const first = await rpc(users.A.client, 'admin_assign_task', {
          p_couple_id: state.couple1,
          p_assignee_id: users.B.userId,
          p_library_task_id: tasks[0].id,
        });
        assertEqual(first.ok, true, 'assign ok');
        assertEqual(first.task.intensity, 'verySexy', 'override intensity');

        const second = await rpc(users.A.client, 'admin_assign_task', {
          p_couple_id: state.couple1,
          p_assignee_id: users.B.userId,
          p_library_task_id: tasks[1].id,
        });
        assertEqual(second.ok, true, 'second assign ok');
        assert(
          second.replacedTaskIds.includes(first.task.id),
          'second assign did not replace the first pending task',
        );

        const replaced = await getTask(users.A.client, first.task.id);
        assertEqual(replaced.status, 'rerolled', 'replaced task status');

        const confirmed = await rpc(users.A.client, 'confirm_task', {
          p_task_id: second.task.id,
        });
        assertEqual(confirmed.ok, true, 'confirm admin override task ok');
        assertEqual(confirmed.status, 'confirmed', 'admin override task confirms');
      });

      await step('admin adjusts points through the ledger and sets streak', async () => {
        const adjusted = await rpc(users.A.client, 'admin_adjust_points', {
          p_couple_id: state.couple1,
          p_delta: 25,
          p_note: 'Smoke bonus',
        });
        assertEqual(adjusted.ok, true, 'adjust ok');
        // Couple 1 had 0 after rewards, then +10 for confirming the admin overridden task.
        assertEqual(adjusted.pointsBalance, 35, 'balance after admin adjustment');

        await expectRpcError(
          users.A.client,
          'admin_adjust_points',
          { p_couple_id: state.couple1, p_delta: -999, p_note: null },
          'insufficient_points',
        );

        const ledger = await selectRows(users.A.client, 'points_ledger', 'delta, reason', (query) =>
          query
            .eq('couple_id', state.couple1)
            .eq('reason', 'adminAdjustment'),
        );
        assertEqual(ledger.length, 1, 'adminAdjustment ledger rows');
        assertEqual(ledger[0].delta, 25, 'adminAdjustment delta');

        const streak = await rpc(users.A.client, 'admin_set_streak', {
          p_couple_id: state.couple1,
          p_streak: 7,
          p_note: 'Smoke streak',
        });
        assertEqual(streak.streakCount, 7, 'streak after admin set');

        const detail = await rpc(users.A.client, 'admin_get_couple', {
          p_couple_id: state.couple1,
        });
        assertEqual(detail.streakCount, 7, 'detail streak');
        assert(
          detail.auditLog.some((entry) => entry.action === 'assign_task') &&
            detail.auditLog.some((entry) => entry.action === 'adjust_points') &&
            detail.auditLog.some((entry) => entry.action === 'set_streak'),
          'admin audit log missing actions',
        );
      });

      await step('feature flags gate explicit categories and default off', async () => {
        const flags = await rpc(users.A.client, 'admin_list_feature_flags');
        assert(Array.isArray(flags) && flags.length >= 4, 'feature flags list missing');

        const explicitFlags = flags.filter((flag) => flag.key.startsWith('content_'));
        assert(
          explicitFlags.every((flag) => flag.enabled === false),
          'expected feature flags to default off on a fresh project',
        );

        await expectRpcError(
          users.B.client,
          'admin_set_feature_flag',
          { p_key: 'content_explicit', p_enabled: true },
          'forbidden',
        );

        const nudityTasks = await selectRows(
          users.A.client,
          'library_tasks',
          'id, explicit, flags, setting, intensity',
          (query) =>
            query
              .eq('active', true)
              .eq('explicit', true)
              .contains('flags', ['nudity'])
              .limit(2),
        );
        assertEqual(nudityTasks.length, 2, 'explicit nudity library samples');

        // Master off: explicit prompt cannot be assigned even by admin.
        await expectRpcError(
          users.A.client,
          'admin_assign_task',
          {
            p_couple_id: state.couple1,
            p_assignee_id: users.A.userId,
            p_library_task_id: nudityTasks[0].id,
          },
          'feature_flag_disabled',
        );

        // Master on but category off: still blocked.
        await rpc(users.A.client, 'admin_set_feature_flag', {
          p_key: 'content_explicit',
          p_enabled: true,
        });
        await expectRpcError(
          users.A.client,
          'admin_assign_task',
          {
            p_couple_id: state.couple1,
            p_assignee_id: users.A.userId,
            p_library_task_id: nudityTasks[0].id,
          },
          'feature_flag_disabled',
        );

        // Enable category: assignable and flagged on the task.
        await rpc(users.A.client, 'admin_set_feature_flag', {
          p_key: 'content_nudity',
          p_enabled: true,
        });

        const assigned = await rpc(users.A.client, 'admin_assign_task', {
          p_couple_id: state.couple1,
          p_assignee_id: users.A.userId,
          p_library_task_id: nudityTasks[0].id,
        });
        assertEqual(assigned.ok, true, 'assign explicit task ok');
        assertEqual(assigned.task.explicit, true, 'assigned task explicit flag');
        assertEqual(assigned.task.setting, 'private', 'assigned task setting');
        assert(
          Array.isArray(assigned.task.flags) && assigned.task.flags.includes('nudity'),
          'assigned task flags missing nudity',
        );

        const detail = await rpc(users.A.client, 'admin_get_couple', {
          p_couple_id: state.couple1,
        });
        const pending = detail.tasks.find((task) => task.id === assigned.task.id);
        assert(pending?.explicit === true, 'detail task explicit flag missing');

        // Disabling the flag invalidates the pending task.
        const disabled = await rpc(users.A.client, 'admin_set_feature_flag', {
          p_key: 'content_nudity',
          p_enabled: false,
        });
        assert(disabled.invalidated >= 1, 'disabling flag did not invalidate pending task');

        const invalidated = await getTask(users.A.client, assigned.task.id);
        assertEqual(invalidated.status, 'invalidated', 'flagged task status after disable');
        assertEqual(
          invalidated.invalidation_reason,
          'featureFlag',
          'flagged task invalidation reason',
        );
      });

      await step('admin can assign a public-safe prompt (non-explicit)', async () => {
        const publicSafe = await selectRows(
          users.A.client,
          'library_tasks',
          'id, setting, explicit, intensity',
          (query) =>
            query
              .eq('active', true)
              .eq('setting', 'public-safe')
              .eq('explicit', false)
              .limit(1),
        );
        assertEqual(publicSafe.length, 1, 'public-safe library sample');

        const assigned = await rpc(users.A.client, 'admin_assign_task', {
          p_couple_id: state.couple1,
          p_assignee_id: users.B.userId,
          p_library_task_id: publicSafe[0].id,
        });
        assertEqual(assigned.ok, true, 'assign public-safe task ok');
        assertEqual(assigned.task.setting, 'public-safe', 'public-safe task setting');
        assertEqual(assigned.task.explicit, false, 'public-safe task not explicit');
      });

      await step('client errors are logged and readable only by admin', async () => {
        const loggedId = await rpc(users.B.client, 'log_client_error', {
          p_message: logMessage,
          p_stack: null,
          p_context: { source: 'smoke' },
          p_route: '/smoke',
          p_platform: 'test',
          p_app_version: '0.0.0',
        });
        assert(typeof loggedId === 'string', 'log_client_error did not return an id');

        const logs = await rpc(users.A.client, 'admin_list_errors', { p_limit: 50 });
        assert(
          logs.some((entry) => entry.message === logMessage),
          'logged error missing from admin_list_errors',
        );

        await expectRpcError(
          users.B.client,
          'admin_clear_errors',
          { p_before: null },
          'forbidden',
        );

        const clearedNone = await rpc(users.A.client, 'admin_clear_errors', {
          p_before: '2000-01-01T00:00:00Z',
        });
        assertEqual(clearedNone, 0, 'clear errors before ancient date');
      });
    } else {
      console.log(
        '\nSkipping admin checks (set SUPABASE_SERVICE_ROLE_KEY to bootstrap admin_users).',
      );
    }
  } finally {
    console.log('\nSummary');
    console.log(`  passed: ${passedSteps}`);
    console.log(`  failed: ${failedSteps}`);

    if (admin) {
      console.log('  cleanup: deleting test couples and users');
      const coupleIds = [...createdCouples];

      if (coupleIds.length > 0) {
        const { error } = await admin.from('couples').delete().in('id', coupleIds);
        if (error) {
          console.error(`  cleanup warning: couple delete failed: ${error.message}`);
        }
      }

      if (users.A) {
        await admin.from('admin_audit_log').delete().eq('admin_id', users.A.userId);
      }

      await admin.from('feature_flags').update({ enabled: false }).in('key', [
        'content_explicit',
        'content_nudity',
        'content_flashing',
        'content_recording_photos',
      ]);

      await admin.from('client_error_logs').delete().ilike('message', `%${RUN_ID}%`);

      for (const user of createdUsers) {
        const { error } = await admin.auth.admin.deleteUser(user.userId);
        if (error) {
          console.error(`  cleanup warning: deleteUser(${user.email}) failed: ${error.message}`);
        }
      }
    } else if (createdUsers.length > 0 || createdCouples.size > 0) {
      console.log('  cleanup: no SUPABASE_SERVICE_ROLE_KEY set; delete these manually:');
      console.log(`    couples: ${[...createdCouples].join(', ') || '(none)'}`);

      for (const user of createdUsers) {
        console.log(`    user: ${user.email}`);
      }
    }
  }

  if (failedSteps > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
