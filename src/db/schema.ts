import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  township: text('township').notNull().default('Yankin'),
  verifiedRole: text('verified_role'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const households = pgTable('households', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  inviteCode: text('invite_code').notNull().unique(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id)
    .notNull(),
  monthlyBudgetMmk: integer('monthly_budget_mmk').notNull().default(850000),
  homeLat: doublePrecision('home_lat'),
  homeLng: doublePrecision('home_lng'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const householdMembers = pgTable('household_members', {
  id: serial('id').primaryKey(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  userId: integer('user_id').references(() => users.id),
  name: text('name').notNull(),
  role: text('role').notNull().default('Mom'),
  availability: text('availability').notNull().default('Available'),
  avatarColor: text('avatar_color').notNull().default('#0F766E'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const householdTasks = pgTable('household_tasks', {
  id: serial('id').primaryKey(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  createdByUserId: integer('created_by_user_id')
    .references(() => users.id)
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull().default('chore'), // 'chore' | 'shopping' | 'errand'
  assigneeMemberId: integer('assignee_member_id').references(() => householdMembers.id),
  assigneeName: text('assignee_name').notNull().default('Mom'),
  recurrence: text('recurrence').notNull().default('once'), // 'once' | 'daily' | 'weekly' | 'school_days'
  estimatedMmk: integer('estimated_mmk').notNull().default(0),
  actualMmk: integer('actual_mmk').notNull().default(0),
  recipeSource: text('recipe_source'),
  isCompleted: boolean('is_completed').notNull().default(false),
  dueDate: text('due_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const familyEvents = pgTable('family_events', {
  id: serial('id').primaryKey(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  title: text('title').notNull(),
  eventType: text('event_type').notNull().default('family'), // 'vaccination' | 'school_fee' | 'utility_bill' | 'birthday' | 'family'
  eventDate: text('event_date').notNull(),
  eventTime: text('event_time').notNull().default('09:00'),
  amountMmk: integer('amount_mmk').notNull().default(0),
  reminderNote: text('reminder_note').notNull().default(''),
  isDone: boolean('is_done').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financeEntries = pgTable('finance_entries', {
  id: serial('id').primaryKey(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  createdByUserId: integer('created_by_user_id')
    .references(() => users.id)
    .notNull(),
  ledgerType: text('ledger_type').notNull().default('household'), // 'household' | 'business'
  entryType: text('entry_type').notNull().default('expense'), // 'expense' | 'income'
  category: text('category').notNull(),
  title: text('title').notNull(),
  customerName: text('customer_name'),
  orderStatus: text('order_status'), // 'pending' | 'delivered' | 'paid'
  amountMmk: integer('amount_mmk').notNull(),
  entryDate: text('entry_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export interface RecipeIngredient {
  name: string;
  qty: string;
  estMmk: number;
}

export const recipes = pgTable('recipes', {
  id: serial('id').primaryKey(),
  householdId: integer('household_id').references(() => households.id),
  title: text('title').notNull(),
  titleMm: text('title_mm').notNull(),
  prepMinutes: integer('prep_minutes').notNull().default(30),
  servings: integer('servings').notNull().default(4),
  estimatedCostMmk: integer('estimated_cost_mmk').notNull(),
  imageUrl: text('image_url'),
  ingredientsJson: jsonb('ingredients_json').$type<RecipeIngredient[]>().notNull(),
  stepsJson: jsonb('steps_json').$type<string[]>().notNull(),
  tags: text('tags').notNull().default('Family Meal'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const communityGroups = pgTable('community_groups', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nameMm: text('name_mm').notNull(),
  description: text('description').notNull(),
  groupType: text('group_type').notNull().default('topic'), // 'township' | 'topic'
  memberCount: integer('member_count').notNull().default(120),
});

export const communityPosts = pgTable('community_posts', {
  id: serial('id').primaryKey(),
  authorUserId: integer('author_user_id')
    .references(() => users.id)
    .notNull(),
  authorName: text('author_name').notNull(),
  authorVerifiedRole: text('author_verified_role'),
  groupSlug: text('group_slug').notNull().default('yangon-moms'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  imageDataUrl: text('image_data_url'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  likeCount: integer('like_count').notNull().default(0),
  hugCount: integer('hug_count').notNull().default(0),
  helpfulCount: integer('helpful_count').notNull().default(0),
  commentCount: integer('comment_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const postReactions = pgTable('post_reactions', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => communityPosts.id)
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  reactionType: text('reaction_type').notNull(), // 'like' | 'hug' | 'helpful'
});

export const postComments = pgTable('post_comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => communityPosts.id)
    .notNull(),
  parentCommentId: integer('parent_comment_id'),
  authorUserId: integer('author_user_id')
    .references(() => users.id)
    .notNull(),
  authorName: text('author_name').notNull(),
  authorVerifiedRole: text('author_verified_role'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const postReports = pgTable('post_reports', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => communityPosts.id)
    .notNull(),
  reporterUserId: integer('reporter_user_id')
    .references(() => users.id)
    .notNull(),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userBlocks = pgTable('user_blocks', {
  id: serial('id').primaryKey(),
  blockerUserId: integer('blocker_user_id')
    .references(() => users.id)
    .notNull(),
  blockedUserId: integer('blocked_user_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const postHides = pgTable('post_hides', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  postId: integer('post_id')
    .references(() => communityPosts.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const safetyPins = pgTable('safety_pins', {
  id: serial('id').primaryKey(),
  reporterUserId: integer('reporter_user_id')
    .references(() => users.id)
    .notNull(),
  category: text('category').notNull(), // 'snatching_risk' | 'poor_lighting' | 'road_hazard' | 'checkpoint_delay' | 'safe_haven'
  title: text('title').notNull(),
  description: text('description').notNull(),
  township: text('township').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  confirmCount: integer('confirm_count').notNull().default(1),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tripShares = pgTable('trip_shares', {
  id: serial('id').primaryKey(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  travelerName: text('traveler_name').notNull(),
  destination: text('destination').notNull(),
  startLat: doublePrecision('start_lat').notNull(),
  startLng: doublePrecision('start_lng').notNull(),
  endLat: doublePrecision('end_lat').notNull(),
  endLng: doublePrecision('end_lng').notNull(),
  expectedMinutes: integer('expected_minutes').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'arrived' | 'sos'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const householdMessages = pgTable('household_messages', {
  id: serial('id').primaryKey(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  senderUserId: integer('sender_user_id')
    .references(() => users.id)
    .notNull(),
  senderName: text('sender_name').notNull(),
  body: text('body').notNull(),
  messageType: text('message_type').notNull().default('chat'), // 'chat' | 'trip_alert' | 'sos'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export interface AiStructuredAction {
  type: 'save_recipe' | 'add_shopping' | 'chore_swap';
  label: string;
  payload: Record<string, unknown>;
}

export const aiChatMessages = pgTable('ai_chat_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  householdId: integer('household_id')
    .references(() => households.id)
    .notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  structuredActionJson: jsonb('structured_action_json').$type<AiStructuredAction | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
