export type AppView = 'household' | 'recipes' | 'finance' | 'community' | 'safemap';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  township: string;
  verifiedRole: string | null;
  isVerified: boolean;
}

export interface Household {
  id: number;
  name: string;
  inviteCode: string;
  ownerUserId: number;
  monthlyBudgetMmk: number;
  homeLat: number | null;
  homeLng: number | null;
}

export interface HouseholdMember {
  id: number;
  householdId: number;
  userId: number | null;
  name: string;
  role: string;
  availability: string;
  avatarColor: string;
}

export interface HouseholdTask {
  id: number;
  householdId: number;
  title: string;
  category: 'chore' | 'shopping' | 'errand';
  assigneeName: string;
  recurrence: 'once' | 'daily' | 'weekly' | 'school_days';
  estimatedMmk: number;
  actualMmk: number;
  recipeSource: string | null;
  isCompleted: boolean;
  dueDate: string;
}

export interface FamilyEvent {
  id: number;
  householdId: number;
  title: string;
  eventType: 'vaccination' | 'school_fee' | 'utility_bill' | 'birthday' | 'family';
  eventDate: string;
  eventTime: string;
  amountMmk: number;
  reminderNote: string;
  isDone: boolean;
}

export interface FinanceEntry {
  id: number;
  householdId: number;
  ledgerType: 'household' | 'business';
  entryType: 'expense' | 'income';
  category: string;
  title: string;
  customerName: string | null;
  orderStatus: string | null;
  amountMmk: number;
  entryDate: string;
}

export interface FinanceSummary {
  monthlyBudgetMmk: number;
  householdIncome: number;
  householdExpense: number;
  householdRemaining: number;
  businessRevenue: number;
  businessCost: number;
  businessProfit: number;
}

export interface RecipeIngredient {
  name: string;
  qty: string;
  estMmk: number;
}

export interface Recipe {
  id: number;
  householdId: number | null;
  title: string;
  titleMm: string;
  prepMinutes: number;
  servings: number;
  estimatedCostMmk: number;
  imageUrl: string | null;
  ingredientsJson: RecipeIngredient[];
  stepsJson: string[];
  tags: string;
}

export interface CommunityGroup {
  id: number;
  slug: string;
  name: string;
  nameMm: string;
  description: string;
  groupType: string;
  memberCount: number;
}

export interface CommunityPost {
  id: number;
  authorUserId: number;
  authorName: string;
  authorVerifiedRole: string | null;
  groupSlug: string;
  title: string;
  body: string;
  imageDataUrl: string | null;
  isAnonymous: boolean;
  likeCount: number;
  hugCount: number;
  helpfulCount: number;
  commentCount: number;
  createdAt: string;
  userReaction: 'like' | 'hug' | 'helpful' | null;
}

export interface PostComment {
  id: number;
  postId: number;
  parentCommentId: number | null;
  authorUserId: number;
  authorName: string;
  authorVerifiedRole: string | null;
  isAnonymous: boolean;
  body: string;
  createdAt: string;
}

export type SafetyPinCategory =
  | 'snatching_risk'
  | 'poor_lighting'
  | 'road_hazard'
  | 'checkpoint_delay'
  | 'safe_haven';

export interface SafetyPin {
  id: number;
  category: SafetyPinCategory;
  title: string;
  description: string;
  township: string;
  lat: number;
  lng: number;
  isAnonymous: boolean;
  confirmCount: number;
  expiresAt: string;
  createdAt: string;
}

export interface TripShare {
  id: number;
  householdId: number;
  travelerName: string;
  destination: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  expectedMinutes: number;
  expiresAt: string;
  status: 'active' | 'arrived' | 'sos';
  createdAt: string;
}

export interface HouseholdMessage {
  id: number;
  senderName: string;
  body: string;
  messageType: 'chat' | 'trip_alert' | 'sos';
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface AiStructuredAction {
  type: 'save_recipe' | 'add_shopping' | 'chore_swap';
  label: string;
  payload: Record<string, unknown>;
}

export interface AiChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  structuredActionJson: AiStructuredAction | null;
  createdAt: string;
}
