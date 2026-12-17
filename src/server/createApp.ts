import express, { type Express } from 'express';
import { and, desc, eq, gt, inArray, lt, notInArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  communityGroups,
  communityPosts,
  familyEvents,
  financeEntries,
  householdMembers,
  householdMessages,
  householdTasks,
  households,
  notifications,
  postComments,
  postHides,
  postReactions,
  postReports,
  recipes,
  safetyPins,
  tripShares,
  userBlocks,
  users,
} from '../db/schema.ts';
import { normalizeMyanmarSearch } from '../lib/myanmarText.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { aiRouter } from './aiRouter.ts';
import { resolveCallerContext } from './contextHelper.ts';
import { ensureGlobalSeedData } from './seedData.ts';

// Simple per-user sliding-window rate limiter for community posts & safety pins
const rateLimitMap = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateLimitMap.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    rateLimitMap.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitMap.set(key, timestamps);
  return true;
}

function fuzzCoordinate(lat: number, lng: number): { lat: number; lng: number } {
  // ~70m random offset so exact home address is never leaked on public Safe Map
  const offsetLat = (Math.random() - 0.5) * 0.0012;
  const offsetLng = (Math.random() - 0.5) * 0.0012;
  return {
    lat: Number((lat + offsetLat).toFixed(5)),
    lng: Number((lng + offsetLng).toFixed(5)),
  };
}

export function createApp(): Express {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 1. Authenticated Session & Household Scoping
  // ---------------------------------------------------------------------------
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const [members, unreadRows, activeTrips] = await Promise.all([
        db
          .select()
          .from(householdMembers)
          .where(eq(householdMembers.householdId, ctx.household.id)),
        db
          .select()
          .from(notifications)
          .where(
            and(
              eq(notifications.userId, ctx.user.id),
              eq(notifications.householdId, ctx.household.id),
              eq(notifications.isRead, false),
            ),
          ),
        db
          .select()
          .from(tripShares)
          .where(
            and(
              eq(tripShares.householdId, ctx.household.id),
              eq(tripShares.status, 'active'),
            ),
          )
          .orderBy(desc(tripShares.id))
          .limit(5),
      ]);

      res.json({
        user: ctx.user,
        household: ctx.household,
        currentMember: ctx.member,
        members,
        unreadNotificationsCount: unreadRows.length,
        activeTrips,
      });
    } catch (error) {
      console.error('GET /api/me failed:', error);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const displayName =
        typeof req.body?.displayName === 'string' && req.body.displayName.trim()
          ? req.body.displayName.trim().slice(0, 60)
          : ctx.user.displayName;
      const township =
        typeof req.body?.township === 'string' && req.body.township.trim()
          ? req.body.township.trim().slice(0, 60)
          : ctx.user.township;

      const [updated] = await db
        .update(users)
        .set({ displayName, township })
        .where(eq(users.id, ctx.user.id))
        .returning();

      await db
        .update(householdMembers)
        .set({ name: displayName })
        .where(
          and(
            eq(householdMembers.householdId, ctx.household.id),
            eq(householdMembers.userId, ctx.user.id),
          ),
        );

      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /api/me failed:', error);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  app.patch('/api/household', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const name =
        typeof req.body?.name === 'string' && req.body.name.trim()
          ? req.body.name.trim().slice(0, 80)
          : ctx.household.name;
      const monthlyBudgetMmk =
        typeof req.body?.monthlyBudgetMmk === 'number' && req.body.monthlyBudgetMmk > 0
          ? Math.round(req.body.monthlyBudgetMmk)
          : ctx.household.monthlyBudgetMmk;

      const [updated] = await db
        .update(households)
        .set({ name, monthlyBudgetMmk })
        .where(eq(households.id, ctx.household.id))
        .returning();

      res.json({ household: updated });
    } catch (error) {
      console.error('PATCH /api/household failed:', error);
      res.status(500).json({ error: 'Failed to update household settings.' });
    }
  });

  app.post('/api/household/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const inviteCode = String(req.body?.inviteCode || '')
        .trim()
        .toUpperCase();
      const role = String(req.body?.role || 'Dad').trim().slice(0, 30);

      if (!inviteCode || inviteCode.length < 4) {
        res.status(400).json({ error: 'Please enter a valid household invite code.' });
        return;
      }

      const targetRows = await db
        .select()
        .from(households)
        .where(eq(households.inviteCode, inviteCode))
        .limit(1);

      const targetHousehold = targetRows[0];
      if (!targetHousehold) {
        res.status(404).json({ error: 'No household found with that invite code.' });
        return;
      }

      if (targetHousehold.id === ctx.household.id) {
        res.json({ household: targetHousehold, alreadyMember: true });
        return;
      }

      // Move or link user membership to the target household
      await db
        .delete(householdMembers)
        .where(
          and(
            eq(householdMembers.householdId, ctx.household.id),
            eq(householdMembers.userId, ctx.user.id),
          ),
        );

      const [newMember] = await db
        .insert(householdMembers)
        .values({
          householdId: targetHousehold.id,
          userId: ctx.user.id,
          name: ctx.user.displayName,
          role,
          availability: 'Available',
          avatarColor: '#0284C7',
        })
        .returning();

      await db.insert(householdMessages).values({
        householdId: targetHousehold.id,
        senderUserId: ctx.user.id,
        senderName: ctx.user.displayName,
        body: `${ctx.user.displayName} joined this household as ${role}.`,
        messageType: 'chat',
      });

      res.json({ household: targetHousehold, member: newMember });
    } catch (error) {
      console.error('POST /api/household/join failed:', error);
      res.status(500).json({ error: 'Failed to join household.' });
    }
  });

  app.post('/api/household/regenerate-code', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const newCode = `ESM${Math.floor(100 + Math.random() * 900)}`;
      const [updated] = await db
        .update(households)
        .set({ inviteCode: newCode })
        .where(eq(households.id, ctx.household.id))
        .returning();

      res.json({ household: updated });
    } catch (error) {
      console.error('POST /api/household/regenerate-code failed:', error);
      res.status(500).json({ error: 'Failed to regenerate invite code.' });
    }
  });

  app.post('/api/household/members', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const name = String(req.body?.name || '').trim().slice(0, 60);
      const role = String(req.body?.role || 'Child').trim().slice(0, 30);
      const availability = String(req.body?.availability || 'Available').trim().slice(0, 30);
      if (!name) {
        res.status(400).json({ error: 'Member name is required.' });
        return;
      }

      const colors = ['#0F766E', '#B45309', '#7C3AED', '#0369A1', '#BE123C'];
      const avatarColor = colors[Math.floor(Math.random() * colors.length)];

      const [member] = await db
        .insert(householdMembers)
        .values({
          householdId: ctx.household.id,
          userId: null,
          name,
          role,
          availability,
          avatarColor,
        })
        .returning();

      res.status(201).json({ member });
    } catch (error) {
      console.error('POST /api/household/members failed:', error);
      res.status(500).json({ error: 'Failed to add family member.' });
    }
  });

  app.patch('/api/household/members/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const memberId = Number(req.params.id);
      const availability = String(req.body?.availability || 'Available').trim().slice(0, 30);
      const [updated] = await db
        .update(householdMembers)
        .set({ availability })
        .where(
          and(
            eq(householdMembers.id, memberId),
            eq(householdMembers.householdId, ctx.household.id),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Member not found.' });
        return;
      }
      res.json({ member: updated });
    } catch (error) {
      console.error('PATCH /api/household/members/:id failed:', error);
      res.status(500).json({ error: 'Failed to update member availability.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 2. Household Tasks, Recurring Chores & Shopping -> Finance Loop
  // ---------------------------------------------------------------------------
  app.get('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const category = typeof req.query.category === 'string' ? req.query.category : 'all';
      const limit = Math.min(Number(req.query.limit) || 40, 100);
      const cursor = Number(req.query.cursor) || 0;

      const conditions = [eq(householdTasks.householdId, ctx.household.id)];
      if (category !== 'all') {
        conditions.push(eq(householdTasks.category, category));
      }
      if (cursor > 0) {
        conditions.push(lt(householdTasks.id, cursor));
      }

      const items = await db
        .select()
        .from(householdTasks)
        .where(and(...conditions))
        .orderBy(desc(householdTasks.id))
        .limit(limit);

      const nextCursor = items.length === limit ? items[items.length - 1]?.id ?? null : null;
      res.json({ tasks: items, nextCursor });
    } catch (error) {
      console.error('GET /api/tasks failed:', error);
      res.status(500).json({ error: 'Failed to load tasks.' });
    }
  });

  app.post('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const title = String(req.body?.title || '').trim().slice(0, 180);
      if (!title) {
        res.status(400).json({ error: 'Task title is required.' });
        return;
      }

      const category = ['chore', 'shopping', 'errand'].includes(req.body?.category)
        ? req.body.category
        : 'chore';
      const recurrence = ['once', 'daily', 'weekly', 'school_days'].includes(
        req.body?.recurrence,
      )
        ? req.body.recurrence
        : 'once';
      const assigneeName = String(req.body?.assigneeName || ctx.user.displayName)
        .trim()
        .slice(0, 60);
      const estimatedMmk = Math.max(0, Math.round(Number(req.body?.estimatedMmk) || 0));
      const dueDate =
        typeof req.body?.dueDate === 'string' && req.body.dueDate
          ? req.body.dueDate.slice(0, 10)
          : new Date().toISOString().slice(0, 10);

      const [task] = await db
        .insert(householdTasks)
        .values({
          householdId: ctx.household.id,
          createdByUserId: ctx.user.id,
          title,
          category,
          assigneeName,
          recurrence,
          estimatedMmk,
          actualMmk: 0,
          recipeSource: req.body?.recipeSource ? String(req.body.recipeSource).slice(0, 100) : null,
          isCompleted: false,
          dueDate,
        })
        .returning();

      res.status(201).json({ task });
    } catch (error) {
      console.error('POST /api/tasks failed:', error);
      res.status(500).json({ error: 'Failed to create task.' });
    }
  });

  app.patch('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const taskId = Number(req.params.id);

      const updates: Partial<typeof householdTasks.$inferInsert> = {};
      if (typeof req.body?.isCompleted === 'boolean') updates.isCompleted = req.body.isCompleted;
      if (typeof req.body?.assigneeName === 'string') {
        updates.assigneeName = req.body.assigneeName.trim().slice(0, 60);
      }
      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        updates.title = req.body.title.trim().slice(0, 180);
      }
      if (typeof req.body?.actualMmk === 'number') {
        updates.actualMmk = Math.max(0, Math.round(req.body.actualMmk));
      }

      const [updated] = await db
        .update(householdTasks)
        .set(updates)
        .where(
          and(
            eq(householdTasks.id, taskId),
            eq(householdTasks.householdId, ctx.household.id),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }
      res.json({ task: updated });
    } catch (error) {
      console.error('PATCH /api/tasks/:id failed:', error);
      res.status(500).json({ error: 'Failed to update task.' });
    }
  });

  // Recipes -> Household Shopping -> FinanceView MMK Auto-Log Loop
  app.post('/api/tasks/:id/complete-shopping', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const taskId = Number(req.params.id);
      const actualMmk = Math.max(0, Math.round(Number(req.body?.actualMmk) || 0));

      const [task] = await db
        .update(householdTasks)
        .set({ isCompleted: true, actualMmk })
        .where(
          and(
            eq(householdTasks.id, taskId),
            eq(householdTasks.householdId, ctx.household.id),
          ),
        )
        .returning();

      if (!task) {
        res.status(404).json({ error: 'Shopping item not found.' });
        return;
      }

      let financeEntry = null;
      if (actualMmk > 0) {
        const [entry] = await db
          .insert(financeEntries)
          .values({
            householdId: ctx.household.id,
            createdByUserId: ctx.user.id,
            ledgerType: 'household',
            entryType: 'expense',
            category: 'Food & Market',
            title: task.recipeSource ? `${task.title} (${task.recipeSource})` : task.title,
            amountMmk: actualMmk,
            entryDate: new Date().toISOString().slice(0, 10),
          })
          .returning();
        financeEntry = entry;
      }

      res.json({ task, financeEntry });
    } catch (error) {
      console.error('POST /api/tasks/:id/complete-shopping failed:', error);
      res.status(500).json({ error: 'Failed to complete shopping item.' });
    }
  });

  app.post('/api/tasks/generate-recurring', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const today = new Date().toISOString().slice(0, 10);
      const existing = await db
        .select()
        .from(householdTasks)
        .where(
          and(
            eq(householdTasks.householdId, ctx.household.id),
            notInArray(householdTasks.recurrence, ['once']),
          ),
        );

      const created: Array<typeof householdTasks.$inferSelect> = [];
      const seenTitles = new Set(
        existing.filter((t) => t.dueDate === today && !t.isCompleted).map((t) => t.title),
      );

      for (const tpl of existing) {
        if (tpl.isCompleted && !seenTitles.has(tpl.title)) {
          const [row] = await db
            .insert(householdTasks)
            .values({
              householdId: ctx.household.id,
              createdByUserId: ctx.user.id,
              title: tpl.title,
              category: tpl.category,
              assigneeName: tpl.assigneeName,
              recurrence: tpl.recurrence,
              estimatedMmk: tpl.estimatedMmk,
              actualMmk: 0,
              isCompleted: false,
              dueDate: today,
            })
            .returning();
          created.push(row);
          seenTitles.add(tpl.title);
        }
      }

      res.json({ createdCount: created.length, created });
    } catch (error) {
      console.error('POST /api/tasks/generate-recurring failed:', error);
      res.status(500).json({ error: 'Failed to refresh recurring chores.' });
    }
  });

  app.delete('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const taskId = Number(req.params.id);
      await db
        .delete(householdTasks)
        .where(
          and(
            eq(householdTasks.id, taskId),
            eq(householdTasks.householdId, ctx.household.id),
          ),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/tasks/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete task.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. Family Calendar & Reminders
  // ---------------------------------------------------------------------------
  app.get('/api/events', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const events = await db
        .select()
        .from(familyEvents)
        .where(eq(familyEvents.householdId, ctx.household.id))
        .orderBy(desc(familyEvents.id))
        .limit(50);
      res.json({ events });
    } catch (error) {
      console.error('GET /api/events failed:', error);
      res.status(500).json({ error: 'Failed to load family calendar.' });
    }
  });

  app.post('/api/events', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const title = String(req.body?.title || '').trim().slice(0, 140);
      if (!title) {
        res.status(400).json({ error: 'Event title is required.' });
        return;
      }
      const eventType = ['vaccination', 'school_fee', 'utility_bill', 'birthday', 'family'].includes(
        req.body?.eventType,
      )
        ? req.body.eventType
        : 'family';
      const eventDate = String(req.body?.eventDate || new Date().toISOString().slice(0, 10)).slice(
        0,
        10,
      );
      const eventTime = String(req.body?.eventTime || '09:00').slice(0, 10);
      const amountMmk = Math.max(0, Math.round(Number(req.body?.amountMmk) || 0));
      const reminderNote = String(req.body?.reminderNote || '').trim().slice(0, 200);

      const [event] = await db
        .insert(familyEvents)
        .values({
          householdId: ctx.household.id,
          title,
          eventType,
          eventDate,
          eventTime,
          amountMmk,
          reminderNote,
          isDone: false,
        })
        .returning();

      res.status(201).json({ event });
    } catch (error) {
      console.error('POST /api/events failed:', error);
      res.status(500).json({ error: 'Failed to create calendar reminder.' });
    }
  });

  app.patch('/api/events/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const eventId = Number(req.params.id);
      const isDone = Boolean(req.body?.isDone);
      const [updated] = await db
        .update(familyEvents)
        .set({ isDone })
        .where(
          and(eq(familyEvents.id, eventId), eq(familyEvents.householdId, ctx.household.id)),
        )
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }
      res.json({ event: updated });
    } catch (error) {
      console.error('PATCH /api/events/:id failed:', error);
      res.status(500).json({ error: 'Failed to update event.' });
    }
  });

  app.delete('/api/events/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const eventId = Number(req.params.id);
      await db
        .delete(familyEvents)
        .where(
          and(eq(familyEvents.id, eventId), eq(familyEvents.householdId, ctx.household.id)),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/events/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete event.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Household Budget & Home Business ('Eain Twinn Sipwayay') Mini-Ledger
  // ---------------------------------------------------------------------------
  app.get('/api/finance', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const ledgerType =
        req.query.ledgerType === 'business'
          ? 'business'
          : req.query.ledgerType === 'household'
            ? 'household'
            : 'all';
      const limit = Math.min(Number(req.query.limit) || 40, 100);
      const cursor = Number(req.query.cursor) || 0;

      const conditions = [eq(financeEntries.householdId, ctx.household.id)];
      if (ledgerType !== 'all') {
        conditions.push(eq(financeEntries.ledgerType, ledgerType));
      }
      if (cursor > 0) {
        conditions.push(lt(financeEntries.id, cursor));
      }

      const [entries, allForSummary] = await Promise.all([
        db
          .select()
          .from(financeEntries)
          .where(and(...conditions))
          .orderBy(desc(financeEntries.id))
          .limit(limit),
        db
          .select()
          .from(financeEntries)
          .where(eq(financeEntries.householdId, ctx.household.id)),
      ]);

      let householdIncome = 0;
      let householdExpense = 0;
      let businessRevenue = 0;
      let businessCost = 0;

      for (const item of allForSummary) {
        if (item.ledgerType === 'household') {
          if (item.entryType === 'income') householdIncome += item.amountMmk;
          else householdExpense += item.amountMmk;
        } else {
          if (item.entryType === 'income') businessRevenue += item.amountMmk;
          else businessCost += item.amountMmk;
        }
      }

      const nextCursor =
        entries.length === limit ? entries[entries.length - 1]?.id ?? null : null;

      res.json({
        entries,
        nextCursor,
        summary: {
          monthlyBudgetMmk: ctx.household.monthlyBudgetMmk,
          householdIncome,
          householdExpense,
          householdRemaining: ctx.household.monthlyBudgetMmk - householdExpense,
          businessRevenue,
          businessCost,
          businessProfit: businessRevenue - businessCost,
        },
      });
    } catch (error) {
      console.error('GET /api/finance failed:', error);
      res.status(500).json({ error: 'Failed to load finance ledger.' });
    }
  });

  app.post('/api/finance', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const title = String(req.body?.title || '').trim().slice(0, 140);
      const amountMmk = Math.round(Number(req.body?.amountMmk) || 0);
      if (!title || amountMmk <= 0) {
        res.status(400).json({ error: 'Title and positive MMK amount are required.' });
        return;
      }

      const ledgerType = req.body?.ledgerType === 'business' ? 'business' : 'household';
      const entryType = req.body?.entryType === 'income' ? 'income' : 'expense';
      const category = String(req.body?.category || 'General').trim().slice(0, 60);
      const customerName = req.body?.customerName
        ? String(req.body.customerName).trim().slice(0, 80)
        : null;
      const orderStatus = req.body?.orderStatus
        ? String(req.body.orderStatus).trim().slice(0, 30)
        : null;
      const entryDate = String(req.body?.entryDate || new Date().toISOString().slice(0, 10)).slice(
        0,
        10,
      );

      const [entry] = await db
        .insert(financeEntries)
        .values({
          householdId: ctx.household.id,
          createdByUserId: ctx.user.id,
          ledgerType,
          entryType,
          category,
          title,
          customerName,
          orderStatus,
          amountMmk,
          entryDate,
        })
        .returning();

      res.status(201).json({ entry });
    } catch (error) {
      console.error('POST /api/finance failed:', error);
      res.status(500).json({ error: 'Failed to log finance entry.' });
    }
  });

  app.patch('/api/finance/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const entryId = Number(req.params.id);
      const orderStatus = String(req.body?.orderStatus || 'paid').trim().slice(0, 30);
      const [updated] = await db
        .update(financeEntries)
        .set({ orderStatus })
        .where(
          and(eq(financeEntries.id, entryId), eq(financeEntries.householdId, ctx.household.id)),
        )
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Finance entry not found.' });
        return;
      }
      res.json({ entry: updated });
    } catch (error) {
      console.error('PATCH /api/finance/:id failed:', error);
      res.status(500).json({ error: 'Failed to update entry.' });
    }
  });

  app.delete('/api/finance/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const entryId = Number(req.params.id);
      await db
        .delete(financeEntries)
        .where(
          and(eq(financeEntries.id, entryId), eq(financeEntries.householdId, ctx.household.id)),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/finance/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete entry.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Recipes & One-Tap Shopping List Integration
  // ---------------------------------------------------------------------------
  app.get('/api/recipes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const list = await db
        .select()
        .from(recipes)
        .where(or(sql`${recipes.householdId} IS NULL`, eq(recipes.householdId, ctx.household.id)))
        .orderBy(desc(recipes.id))
        .limit(40);
      res.json({ recipes: list });
    } catch (error) {
      console.error('GET /api/recipes failed:', error);
      res.status(500).json({ error: 'Failed to load recipes.' });
    }
  });

  app.post('/api/recipes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const title = String(req.body?.title || '').trim().slice(0, 120);
      if (!title) {
        res.status(400).json({ error: 'Recipe title is required.' });
        return;
      }
      const [created] = await db
        .insert(recipes)
        .values({
          householdId: ctx.household.id,
          title,
          titleMm: String(req.body?.titleMm || title).trim().slice(0, 120),
          prepMinutes: Math.max(5, Number(req.body?.prepMinutes) || 30),
          servings: Math.max(1, Number(req.body?.servings) || 4),
          estimatedCostMmk: Math.max(500, Number(req.body?.estimatedCostMmk) || 5000),
          imageUrl: null,
          ingredientsJson: Array.isArray(req.body?.ingredients) ? req.body.ingredients : [],
          stepsJson: Array.isArray(req.body?.steps) ? req.body.steps : [],
          tags: String(req.body?.tags || 'Family Recipe').slice(0, 60),
        })
        .returning();
      res.status(201).json({ recipe: created });
    } catch (error) {
      console.error('POST /api/recipes failed:', error);
      res.status(500).json({ error: 'Failed to save recipe.' });
    }
  });

  app.post('/api/recipes/:id/to-shopping', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const recipeId = Number(req.params.id);
      const found = await db.select().from(recipes).where(eq(recipes.id, recipeId)).limit(1);
      const recipe = found[0];
      if (!recipe) {
        res.status(404).json({ error: 'Recipe not found.' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const inserted = await db
        .insert(householdTasks)
        .values(
          recipe.ingredientsJson.map((ing) => ({
            householdId: ctx.household.id,
            createdByUserId: ctx.user.id,
            title: `${ing.name} — ${ing.qty}`,
            category: 'shopping',
            assigneeName: ctx.user.displayName,
            recurrence: 'once',
            estimatedMmk: ing.estMmk || 0,
            actualMmk: 0,
            recipeSource: recipe.title,
            isCompleted: false,
            dueDate: today,
          })),
        )
        .returning();

      res.status(201).json({ addedCount: inserted.length, tasks: inserted });
    } catch (error) {
      console.error('POST /api/recipes/:id/to-shopping failed:', error);
      res.status(500).json({ error: 'Failed to push recipe ingredients to shopping list.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 6. Community Feed (Cursor Pagination, Zawgyi+Unicode Search, Reactions, 2-level Replies, Moderation)
  // ---------------------------------------------------------------------------
  app.get('/api/community/groups', async (_req, res) => {
    try {
      await ensureGlobalSeedData();
      const groups = await db.select().from(communityGroups);
      res.json({ groups });
    } catch (error) {
      console.error('GET /api/community/groups failed:', error);
      res.status(500).json({ error: 'Failed to load groups.' });
    }
  });

  app.get('/api/community/posts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const groupSlug = typeof req.query.group === 'string' ? req.query.group : 'all';
      const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
      const normalizedQuery = normalizeMyanmarSearch(rawQuery);
      const cursor = Number(req.query.cursor) || 0;
      const limit = Math.min(Number(req.query.limit) || 12, 30);

      // Fetch user blocks & hides so blocked/hidden content stays filtered out
      const [blocks, hides] = await Promise.all([
        db.select().from(userBlocks).where(eq(userBlocks.blockerUserId, ctx.user.id)),
        db.select().from(postHides).where(eq(postHides.userId, ctx.user.id)),
      ]);
      const blockedIds = blocks.map((b) => b.blockedUserId);
      const hiddenPostIds = hides.map((h) => h.postId);

      const conditions = [];
      if (groupSlug && groupSlug !== 'all') {
        conditions.push(eq(communityPosts.groupSlug, groupSlug));
      }
      if (cursor > 0) {
        conditions.push(lt(communityPosts.id, cursor));
      }
      if (blockedIds.length > 0) {
        conditions.push(notInArray(communityPosts.authorUserId, blockedIds));
      }
      if (hiddenPostIds.length > 0) {
        conditions.push(notInArray(communityPosts.id, hiddenPostIds));
      }

      const rawRows = await db
        .select()
        .from(communityPosts)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(communityPosts.id))
        .limit(normalizedQuery ? 80 : limit);

      const filtered = normalizedQuery
        ? rawRows
            .filter((p) => {
              const hay = normalizeMyanmarSearch(`${p.title} ${p.body} ${p.authorName}`);
              return hay.includes(normalizedQuery);
            })
            .slice(0, limit)
        : rawRows;

      const postIds = filtered.map((p) => p.id);
      const reactions =
        postIds.length > 0
          ? await db
              .select()
              .from(postReactions)
              .where(
                and(
                  eq(postReactions.userId, ctx.user.id),
                  inArray(postReactions.postId, postIds),
                ),
              )
          : [];

      const reactionMap = new Map<number, string>();
      for (const r of reactions) {
        reactionMap.set(r.postId, r.reactionType);
      }

      const posts = filtered.map((p) => ({
        ...p,
        authorName: p.isAnonymous ? 'Anonymous Mom' : p.authorName,
        authorVerifiedRole: p.isAnonymous ? null : p.authorVerifiedRole,
        userReaction: reactionMap.get(p.id) ?? null,
      }));

      const nextCursor =
        !normalizedQuery && rawRows.length === limit
          ? rawRows[rawRows.length - 1]?.id ?? null
          : null;

      res.json({ posts, nextCursor });
    } catch (error) {
      console.error('GET /api/community/posts failed:', error);
      res.status(500).json({ error: 'Failed to load community feed.' });
    }
  });

  app.post('/api/community/posts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      if (!checkRateLimit(`post:${ctx.user.id}`, 6, 120_000)) {
        res.status(429).json({ error: 'Please wait a moment before posting again.' });
        return;
      }

      const title = String(req.body?.title || '').trim().slice(0, 160);
      const body = String(req.body?.body || '').trim().slice(0, 2500);
      const groupSlug = String(req.body?.groupSlug || 'yangon-moms').trim().slice(0, 50);
      const isAnonymous = Boolean(req.body?.isAnonymous);
      const imageDataUrl =
        typeof req.body?.imageDataUrl === 'string' &&
        req.body.imageDataUrl.startsWith('data:image/') &&
        req.body.imageDataUrl.length <= 240_000
          ? req.body.imageDataUrl
          : null;

      if (!title || !body) {
        res.status(400).json({ error: 'Title and message are required.' });
        return;
      }

      const [post] = await db
        .insert(communityPosts)
        .values({
          authorUserId: ctx.user.id,
          authorName: ctx.user.displayName,
          authorVerifiedRole: ctx.user.verifiedRole,
          groupSlug,
          title,
          body,
          imageDataUrl,
          isAnonymous,
        })
        .returning();

      res.status(201).json({
        post: {
          ...post,
          authorName: post.isAnonymous ? 'Anonymous Mom' : post.authorName,
          authorVerifiedRole: post.isAnonymous ? null : post.authorVerifiedRole,
          userReaction: null,
        },
      });
    } catch (error) {
      console.error('POST /api/community/posts failed:', error);
      res.status(500).json({ error: 'Failed to create post.' });
    }
  });

  app.post('/api/community/posts/:id/react', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const postId = Number(req.params.id);
      const reactionType = ['like', 'hug', 'helpful'].includes(req.body?.reactionType)
        ? (req.body.reactionType as 'like' | 'hug' | 'helpful')
        : 'like';

      const existing = await db
        .select()
        .from(postReactions)
        .where(
          and(eq(postReactions.postId, postId), eq(postReactions.userId, ctx.user.id)),
        )
        .limit(1);

      const postRows = await db
        .select()
        .from(communityPosts)
        .where(eq(communityPosts.id, postId))
        .limit(1);
      const post = postRows[0];
      if (!post) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }

      let likeCount = post.likeCount;
      let hugCount = post.hugCount;
      let helpfulCount = post.helpfulCount;
      let nextReaction: string | null = reactionType;

      const prev = existing[0];
      if (prev) {
        if (prev.reactionType === 'like') likeCount = Math.max(0, likeCount - 1);
        if (prev.reactionType === 'hug') hugCount = Math.max(0, hugCount - 1);
        if (prev.reactionType === 'helpful') helpfulCount = Math.max(0, helpfulCount - 1);

        if (prev.reactionType === reactionType) {
          await db.delete(postReactions).where(eq(postReactions.id, prev.id));
          nextReaction = null;
        } else {
          await db
            .update(postReactions)
            .set({ reactionType })
            .where(eq(postReactions.id, prev.id));
          if (reactionType === 'like') likeCount += 1;
          if (reactionType === 'hug') hugCount += 1;
          if (reactionType === 'helpful') helpfulCount += 1;
        }
      } else {
        await db.insert(postReactions).values({
          postId,
          userId: ctx.user.id,
          reactionType,
        });
        if (reactionType === 'like') likeCount += 1;
        if (reactionType === 'hug') hugCount += 1;
        if (reactionType === 'helpful') helpfulCount += 1;
      }

      const [updated] = await db
        .update(communityPosts)
        .set({ likeCount, hugCount, helpfulCount })
        .where(eq(communityPosts.id, postId))
        .returning();

      res.json({ post: { ...updated, userReaction: nextReaction } });
    } catch (error) {
      console.error('POST /api/community/posts/:id/react failed:', error);
      res.status(500).json({ error: 'Failed to react to post.' });
    }
  });

  app.get('/api/community/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveCallerContext(req.user!);
      const postId = Number(req.params.id);
      const rows = await db
        .select()
        .from(postComments)
        .where(eq(postComments.postId, postId))
        .orderBy(postComments.id);

      const comments = rows.map((c) => ({
        ...c,
        authorName: c.isAnonymous ? 'Anonymous Mom' : c.authorName,
        authorVerifiedRole: c.isAnonymous ? null : c.authorVerifiedRole,
      }));
      res.json({ comments });
    } catch (error) {
      console.error('GET /api/community/posts/:id/comments failed:', error);
      res.status(500).json({ error: 'Failed to load comments.' });
    }
  });

  app.post('/api/community/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const postId = Number(req.params.id);
      const body = String(req.body?.body || '').trim().slice(0, 1200);
      const parentCommentId = req.body?.parentCommentId ? Number(req.body.parentCommentId) : null;
      const isAnonymous = Boolean(req.body?.isAnonymous);
      if (!body) {
        res.status(400).json({ error: 'Comment text is required.' });
        return;
      }

      // Enforce max 2-level nesting
      let resolvedParentId = parentCommentId;
      if (parentCommentId) {
        const parentRows = await db
          .select()
          .from(postComments)
          .where(eq(postComments.id, parentCommentId))
          .limit(1);
        if (parentRows[0]?.parentCommentId) {
          resolvedParentId = parentRows[0].parentCommentId;
        }
      }

      const [comment] = await db
        .insert(postComments)
        .values({
          postId,
          parentCommentId: resolvedParentId,
          authorUserId: ctx.user.id,
          authorName: ctx.user.displayName,
          authorVerifiedRole: ctx.user.verifiedRole,
          isAnonymous,
          body,
        })
        .returning();

      await db
        .update(communityPosts)
        .set({ commentCount: sql`${communityPosts.commentCount} + 1` })
        .where(eq(communityPosts.id, postId));

      res.status(201).json({
        comment: {
          ...comment,
          authorName: comment.isAnonymous ? 'Anonymous Mom' : comment.authorName,
          authorVerifiedRole: comment.isAnonymous ? null : comment.authorVerifiedRole,
        },
      });
    } catch (error) {
      console.error('POST /api/community/posts/:id/comments failed:', error);
      res.status(500).json({ error: 'Failed to post reply.' });
    }
  });

  app.post('/api/community/posts/:id/report', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const postId = Number(req.params.id);
      const reason = String(req.body?.reason || 'Inappropriate content').slice(0, 200);
      await db.insert(postReports).values({
        postId,
        reporterUserId: ctx.user.id,
        reason,
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/community/posts/:id/report failed:', error);
      res.status(500).json({ error: 'Failed to submit report.' });
    }
  });

  app.post('/api/community/posts/:id/hide', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const postId = Number(req.params.id);
      await db.insert(postHides).values({ userId: ctx.user.id, postId });
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/community/posts/:id/hide failed:', error);
      res.status(500).json({ error: 'Failed to hide post.' });
    }
  });

  app.post('/api/community/users/:id/block', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const blockedUserId = Number(req.params.id);
      if (blockedUserId === ctx.user.id) {
        res.status(400).json({ error: 'Cannot block yourself.' });
        return;
      }
      await db.insert(userBlocks).values({
        blockerUserId: ctx.user.id,
        blockedUserId,
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/community/users/:id/block failed:', error);
      res.status(500).json({ error: 'Failed to block user.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 7. Real-Time Safe Map & Family 'Share My Trip' Check-In
  // ---------------------------------------------------------------------------
  app.get('/api/safemap/pins', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveCallerContext(req.user!);
      const now = new Date();
      const rows = await db
        .select()
        .from(safetyPins)
        .where(
          or(
            gt(safetyPins.expiresAt, now),
            eq(safetyPins.category, 'safe_haven'),
            gt(safetyPins.confirmCount, 2),
          ),
        )
        .orderBy(desc(safetyPins.id))
        .limit(100);

      res.json({ pins: rows });
    } catch (error) {
      console.error('GET /api/safemap/pins failed:', error);
      res.status(500).json({ error: 'Failed to load Safe Map pins.' });
    }
  });

  app.post('/api/safemap/pins', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      if (!checkRateLimit(`pin:${ctx.user.id}`, 6, 120_000)) {
        res.status(429).json({ error: 'Please wait a moment before dropping another pin.' });
        return;
      }

      const category = [
        'snatching_risk',
        'poor_lighting',
        'road_hazard',
        'checkpoint_delay',
        'safe_haven',
      ].includes(req.body?.category)
        ? req.body.category
        : 'road_hazard';
      const title = String(req.body?.title || '').trim().slice(0, 120);
      const description = String(req.body?.description || '').trim().slice(0, 500);
      const township = String(req.body?.township || 'Yangon').trim().slice(0, 60);
      let lat = Number(req.body?.lat);
      let lng = Number(req.body?.lng);
      const isAnonymous = Boolean(req.body?.isAnonymous);
      const fuzzHomeZone = req.body?.fuzzHomeZone !== false;

      if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        res.status(400).json({ error: 'Pin title and valid coordinates are required.' });
        return;
      }

      if (fuzzHomeZone && category !== 'safe_haven') {
        const fuzzed = fuzzCoordinate(lat, lng);
        lat = fuzzed.lat;
        lng = fuzzed.lng;
      }

      const ttlHours =
        category === 'safe_haven'
          ? 24 * 365
          : category === 'snatching_risk' || category === 'checkpoint_delay'
            ? 24
            : 72;

      const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);

      const [pin] = await db
        .insert(safetyPins)
        .values({
          reporterUserId: ctx.user.id,
          category,
          title,
          description,
          township,
          lat,
          lng,
          isAnonymous,
          confirmCount: 1,
          expiresAt,
        })
        .returning();

      res.status(201).json({ pin });
    } catch (error) {
      console.error('POST /api/safemap/pins failed:', error);
      res.status(500).json({ error: 'Failed to create safety pin.' });
    }
  });

  app.post('/api/safemap/pins/:id/confirm', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveCallerContext(req.user!);
      const pinId = Number(req.params.id);
      const extendedExpiry = new Date(Date.now() + 48 * 3600 * 1000);
      const [updated] = await db
        .update(safetyPins)
        .set({
          confirmCount: sql`${safetyPins.confirmCount} + 1`,
          expiresAt: extendedExpiry,
        })
        .where(eq(safetyPins.id, pinId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Safety pin not found.' });
        return;
      }
      res.json({ pin: updated });
    } catch (error) {
      console.error('POST /api/safemap/pins/:id/confirm failed:', error);
      res.status(500).json({ error: 'Failed to confirm pin.' });
    }
  });

  app.get('/api/safemap/trips', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const trips = await db
        .select()
        .from(tripShares)
        .where(eq(tripShares.householdId, ctx.household.id))
        .orderBy(desc(tripShares.id))
        .limit(10);
      res.json({ trips });
    } catch (error) {
      console.error('GET /api/safemap/trips failed:', error);
      res.status(500).json({ error: 'Failed to load family trips.' });
    }
  });

  app.post('/api/safemap/trips', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const destination = String(req.body?.destination || '').trim().slice(0, 120);
      const expectedMinutes = Math.min(240, Math.max(5, Number(req.body?.expectedMinutes) || 25));
      const startLat = Number(req.body?.startLat) || 16.824;
      const startLng = Number(req.body?.startLng) || 96.162;
      const endLat = Number(req.body?.endLat) || 16.805;
      const endLng = Number(req.body?.endLng) || 96.149;

      if (!destination) {
        res.status(400).json({ error: 'Destination name is required.' });
        return;
      }

      const expiresAt = new Date(Date.now() + expectedMinutes * 60_000);

      const [trip] = await db
        .insert(tripShares)
        .values({
          householdId: ctx.household.id,
          userId: ctx.user.id,
          travelerName: ctx.user.displayName,
          destination,
          startLat,
          startLng,
          endLat,
          endLng,
          expectedMinutes,
          expiresAt,
          status: 'active',
        })
        .returning();

      await db.insert(householdMessages).values({
        householdId: ctx.household.id,
        senderUserId: ctx.user.id,
        senderName: ctx.user.displayName,
        body: `Started Share My Trip to ${destination} (ETA ${expectedMinutes} mins).`,
        messageType: 'trip_alert',
      });

      res.status(201).json({ trip });
    } catch (error) {
      console.error('POST /api/safemap/trips failed:', error);
      res.status(500).json({ error: 'Failed to start Share My Trip.' });
    }
  });

  app.post('/api/safemap/trips/:id/arrive', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const tripId = Number(req.params.id);
      const [updated] = await db
        .update(tripShares)
        .set({ status: 'arrived' })
        .where(and(eq(tripShares.id, tripId), eq(tripShares.householdId, ctx.household.id)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Trip not found.' });
        return;
      }

      await db.insert(householdMessages).values({
        householdId: ctx.household.id,
        senderUserId: ctx.user.id,
        senderName: ctx.user.displayName,
        body: `I Arrived Safely at ${updated.destination}.`,
        messageType: 'trip_alert',
      });

      res.json({ trip: updated });
    } catch (error) {
      console.error('POST /api/safemap/trips/:id/arrive failed:', error);
      res.status(500).json({ error: 'Failed to confirm safe arrival.' });
    }
  });

  app.post('/api/safemap/trips/:id/sos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const tripId = Number(req.params.id);
      const [updated] = await db
        .update(tripShares)
        .set({ status: 'sos' })
        .where(and(eq(tripShares.id, tripId), eq(tripShares.householdId, ctx.household.id)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Trip not found.' });
        return;
      }

      await db.insert(householdMessages).values({
        householdId: ctx.household.id,
        senderUserId: ctx.user.id,
        senderName: ctx.user.displayName,
        body: `URGENT CHECK-IN ALERT: ${updated.travelerName}'s trip to ${updated.destination} requires immediate family check-in!`,
        messageType: 'sos',
      });

      await db.insert(notifications).values({
        userId: ctx.user.id,
        householdId: ctx.household.id,
        title: `Trip Check-In Alert: ${updated.destination}`,
        body: `Timer expired or SOS triggered for ${updated.travelerName}. Check family messages immediately.`,
        isRead: false,
      });

      res.json({ trip: updated });
    } catch (error) {
      console.error('POST /api/safemap/trips/:id/sos failed:', error);
      res.status(500).json({ error: 'Failed to escalate SOS alert.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 8. Scoped Household Messages & Notifications
  // ---------------------------------------------------------------------------
  app.get('/api/household/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const messages = await db
        .select()
        .from(householdMessages)
        .where(eq(householdMessages.householdId, ctx.household.id))
        .orderBy(desc(householdMessages.id))
        .limit(40);
      res.json({ messages });
    } catch (error) {
      console.error('GET /api/household/messages failed:', error);
      res.status(500).json({ error: 'Failed to load family messages.' });
    }
  });

  app.post('/api/household/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const body = String(req.body?.body || '').trim().slice(0, 600);
      if (!body) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      const [message] = await db
        .insert(householdMessages)
        .values({
          householdId: ctx.household.id,
          senderUserId: ctx.user.id,
          senderName: ctx.user.displayName,
          body,
          messageType: 'chat',
        })
        .returning();
      res.status(201).json({ message });
    } catch (error) {
      console.error('POST /api/household/messages failed:', error);
      res.status(500).json({ error: 'Failed to send message.' });
    }
  });

  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      const rows = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, ctx.user.id),
            eq(notifications.householdId, ctx.household.id),
          ),
        )
        .orderBy(desc(notifications.id))
        .limit(20);
      res.json({ notifications: rows });
    } catch (error) {
      console.error('GET /api/notifications failed:', error);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.patch('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveCallerContext(req.user!);
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(
            eq(notifications.userId, ctx.user.id),
            eq(notifications.householdId, ctx.household.id),
          ),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH /api/notifications/read-all failed:', error);
      res.status(500).json({ error: 'Failed to mark notifications read.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 9. Gemini AI Mom Assistant Routes
  // ---------------------------------------------------------------------------
  app.use('/api/ai', aiRouter);

  return app;
}
