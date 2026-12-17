import { GoogleGenAI } from '@google/genai';
import { and, asc, eq } from 'drizzle-orm';
import { Router, type Response } from 'express';
import { db } from '../db/index.ts';
import {
  aiChatMessages,
  financeEntries,
  householdMembers,
  householdTasks,
  households,
  recipes,
  type AiStructuredAction,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { resolveCallerContext } from './contextHelper.ts';

export const aiRouter = Router();

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sendSseEvent(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function extractStructuredAction(rawText: string): {
  cleanText: string;
  action: AiStructuredAction | null;
} {
  const startMarker = '<<<ACTION_JSON>>>';
  const endMarker = '<<<END_ACTION_JSON>>>';
  const startIdx = rawText.indexOf(startMarker);
  const endIdx = rawText.indexOf(endMarker);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { cleanText: rawText.trim(), action: null };
  }

  const jsonPart = rawText.slice(startIdx + startMarker.length, endIdx).trim();
  const cleanText = (
    rawText.slice(0, startIdx) + rawText.slice(endIdx + endMarker.length)
  ).trim();

  try {
    const parsed = JSON.parse(jsonPart) as AiStructuredAction;
    if (parsed && parsed.type && parsed.label && parsed.payload) {
      return { cleanText, action: parsed };
    }
  } catch (err) {
    console.warn('Could not parse AI structured action JSON:', err);
  }
  return { cleanText, action: null };
}

aiRouter.get('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCallerContext(req.user!);
    const rows = await db
      .select()
      .from(aiChatMessages)
      .where(
        and(
          eq(aiChatMessages.userId, ctx.user.id),
          eq(aiChatMessages.householdId, ctx.household.id),
        ),
      )
      .orderBy(asc(aiChatMessages.id))
      .limit(60);

    res.json({ messages: rows });
  } catch (error: unknown) {
    console.error('Failed to fetch AI chat history:', error);
    res.status(500).json({ error: 'Unable to load AI chat history.' });
  }
});

aiRouter.delete('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCallerContext(req.user!);
    await db
      .delete(aiChatMessages)
      .where(
        and(
          eq(aiChatMessages.userId, ctx.user.id),
          eq(aiChatMessages.householdId, ctx.household.id),
        ),
      );
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('Failed to clear AI chat history:', error);
    res.status(500).json({ error: 'Unable to clear AI chat history.' });
  }
});

aiRouter.post('/mom-assistant', requireAuth, async (req: AuthRequest, res) => {
  const promptText =
    typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const mode =
    typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'general';

  if (!promptText || promptText.length > 2000) {
    res.status(400).json({ error: 'Message must be between 1 and 2000 characters.' });
    return;
  }

  let ctx;
  try {
    ctx = await resolveCallerContext(req.user!);
  } catch (err) {
    console.error('Context resolution failed:', err);
    res.status(500).json({ error: 'Unable to resolve household context.' });
    return;
  }

  // Save user message right away
  await db.insert(aiChatMessages).values({
    userId: ctx.user.id,
    householdId: ctx.household.id,
    role: 'user',
    content: promptText,
    structuredActionJson: null,
  });

  // Gather household context for grounded advice
  const [members, tasks, finances, recentHistory] = await Promise.all([
    db
      .select()
      .from(householdMembers)
      .where(eq(householdMembers.householdId, ctx.household.id)),
    db
      .select()
      .from(householdTasks)
      .where(
        and(
          eq(householdTasks.householdId, ctx.household.id),
          eq(householdTasks.isCompleted, false),
        ),
      )
      .limit(20),
    db
      .select()
      .from(financeEntries)
      .where(eq(financeEntries.householdId, ctx.household.id))
      .limit(30),
    db
      .select()
      .from(aiChatMessages)
      .where(
        and(
          eq(aiChatMessages.userId, ctx.user.id),
          eq(aiChatMessages.householdId, ctx.household.id),
        ),
      )
      .orderBy(asc(aiChatMessages.id))
      .limit(12),
  ]);

  const spentThisMonth = finances
    .filter((f) => f.ledgerType === 'household' && f.entryType === 'expense')
    .reduce((acc, item) => acc + item.amountMmk, 0);

  const systemInstruction = `You are "အိမ်ရှင်မ AI" (Eain Shin Ma AI), a warm, empathetic, non-judgmental bilingual (Myanmar Unicode + English) companion for Myanmar moms and housewives.
Respond naturally in the language the user uses (or warm mixed Myanmar + English when helpful, keeping Burmese clear and respectful like a supportive sister).

HOUSEHOLD CONTEXT:
- Home: ${ctx.household.name} (Budget: ${ctx.household.monthlyBudgetMmk.toLocaleString()} MMK/month, Household spent logged: ${spentThisMonth.toLocaleString()} MMK)
- Members & Availability: ${members.map((m) => `${m.name} (${m.role}, ${m.availability})`).join('; ')}
- Open Tasks (${tasks.length}): ${tasks.map((t) => `[#${t.id} ${t.category}] ${t.title} -> ${t.assigneeName}`).join('; ') || 'None'}
- Selected Mode Hint: ${mode}

CAPABILITIES & SAFETY GUARDRAILS:
1. Meal & Budget Planner: Suggest practical Myanmar home recipes tailored to MMK budgets and available ingredients.
2. Fair Chore & Mental-Load Coach: Look at the open tasks and family availability above. Suggest realistic, gentle chore swaps and provide kind, non-confrontational Burmese/English scripts moms can use with partners or relatives.
3. Parenting & Health Guardrail (STRICT): For pregnancy, infant fever, child illness, or medical questions, NEVER diagnose or prescribe medication/dosages. Always give calm general supportive care (hydration, rest, monitoring), clearly highlight RED-FLAG warning signs requiring urgent clinic/hospital care, and advise consulting a qualified doctor, pediatrician, or midwife.

STRUCTURED APP ACTIONS:
Whenever your reply proposes (A) a concrete recipe with MMK ingredients, (B) a shopping ingredient list, OR (C) a specific chore reassignment from the open tasks above, append ONE compact JSON block at the very end wrapped strictly in:
<<<ACTION_JSON>>>
{"type":"save_recipe","label":"Save Recipe & Add to Shopping","payload":{"title":"...","titleMm":"...","prepMinutes":25,"servings":4,"estimatedCostMmk":6500,"ingredients":[{"name":"...","qty":"...","estMmk":1500}],"steps":["..."]}}
<<<END_ACTION_JSON>>>
OR for shopping only:
<<<ACTION_JSON>>>
{"type":"add_shopping","label":"Add Ingredients to Shopping List","payload":{"recipeSource":"...","items":[{"title":"...","estimatedMmk":1500}]}}
<<<END_ACTION_JSON>>>
OR for chore swap (only use real task IDs from Open Tasks above!):
<<<ACTION_JSON>>>
{"type":"chore_swap","label":"Apply Fair Chore Swap","payload":{"taskId":123,"newAssigneeName":"Ko Ko (Partner)"}}
<<<END_ACTION_JSON>>>
Only emit <<<ACTION_JSON>>> when a concrete in-app action makes sense; otherwise omit it.`;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    const ai = getGeminiClient();
    const conversationText = recentHistory
      .slice(-8)
      .map((m) => `${m.role === 'user' ? 'Mom' : 'Eain Shin Ma AI'}: ${m.content}`)
      .join('\n\n');

    const fullPrompt = conversationText
      ? `Recent conversation:\n${conversationText}\n\nLatest message from Mom: ${promptText}`
      : promptText;

    const stream = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: fullPrompt,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    });

    let accumulated = '';
    let sentLength = 0;

    for await (const event of stream) {
      if (
        event.event_type === 'step.delta' &&
        event.delta.type === 'text' &&
        event.delta.text
      ) {
        accumulated += event.delta.text;
        // Stream text safely before any <<<ACTION_JSON>>> marker appears
        const markerPos = accumulated.indexOf('<<<ACTION_JSON>>>');
        const safeEnd =
          markerPos !== -1
            ? markerPos
            : Math.max(sentLength, accumulated.length - 20);
        if (safeEnd > sentLength) {
          const chunk = accumulated.slice(sentLength, safeEnd);
          sentLength = safeEnd;
          sendSseEvent(res, 'delta', { text: chunk });
        }
      }
    }

    const { cleanText, action } = extractStructuredAction(accumulated);
    if (cleanText.length > sentLength && !accumulated.includes('<<<ACTION_JSON>>>')) {
      sendSseEvent(res, 'delta', { text: cleanText.slice(sentLength) });
    } else if (accumulated.includes('<<<ACTION_JSON>>>')) {
      const markerPos = accumulated.indexOf('<<<ACTION_JSON>>>');
      const preMarker = accumulated.slice(0, markerPos).trimEnd();
      if (preMarker.length > sentLength) {
        sendSseEvent(res, 'delta', { text: preMarker.slice(sentLength) });
      }
    }

    const [savedMsg] = await db
      .insert(aiChatMessages)
      .values({
        userId: ctx.user.id,
        householdId: ctx.household.id,
        role: 'assistant',
        content: cleanText,
        structuredActionJson: action,
      })
      .returning();

    sendSseEvent(res, 'done', {
      message: savedMsg,
      action,
    });
    res.end();
  } catch (error: unknown) {
    console.error('Gemini AI Mom Assistant error:', error);
    const errMsg =
      error instanceof Error
        ? error.message
        : 'AI assistant encountered an error. Please try again.';
    sendSseEvent(res, 'error', { error: errMsg });
    res.end();
  }
});

// Execute a structured action button from an AI response inside the caller's household
aiRouter.post('/apply-action', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCallerContext(req.user!);
    const action = req.body?.action as AiStructuredAction | undefined;
    if (!action || !action.type || !action.payload) {
      res.status(400).json({ error: 'Invalid structured action payload.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);

    if (action.type === 'save_recipe') {
      const payload = action.payload as {
        title?: string;
        titleMm?: string;
        prepMinutes?: number;
        servings?: number;
        estimatedCostMmk?: number;
        ingredients?: Array<{ name: string; qty: string; estMmk: number }>;
        steps?: string[];
      };

      const ingredients = Array.isArray(payload.ingredients)
        ? payload.ingredients.slice(0, 20)
        : [];
      const steps = Array.isArray(payload.steps)
        ? payload.steps.slice(0, 12)
        : [];

      const [savedRecipe] = await db
        .insert(recipes)
        .values({
          householdId: ctx.household.id,
          title: String(payload.title || 'AI Family Recipe').slice(0, 120),
          titleMm: String(payload.titleMm || payload.title || 'AI ဟင်းချက်နည်း').slice(0, 120),
          prepMinutes: Number(payload.prepMinutes) || 25,
          servings: Number(payload.servings) || 4,
          estimatedCostMmk: Number(payload.estimatedCostMmk) || 7000,
          imageUrl: null,
          ingredientsJson: ingredients,
          stepsJson: steps,
          tags: 'AI Suggested · Budget Meal',
        })
        .returning();

      if (ingredients.length > 0) {
        await db.insert(householdTasks).values(
          ingredients.map((ing) => ({
            householdId: ctx.household.id,
            createdByUserId: ctx.user.id,
            title: `${ing.name} (${ing.qty})`.slice(0, 140),
            category: 'shopping',
            assigneeName: ctx.user.displayName,
            recurrence: 'once',
            estimatedMmk: Number(ing.estMmk) || 0,
            actualMmk: 0,
            recipeSource: savedRecipe.title,
            isCompleted: false,
            dueDate: today,
          })),
        );
      }

      res.json({
        ok: true,
        summary: `Saved "${savedRecipe.title}" and added ${ingredients.length} ingredients to Shopping List.`,
      });
      return;
    }

    if (action.type === 'add_shopping') {
      const payload = action.payload as {
        recipeSource?: string;
        items?: Array<{ title: string; estimatedMmk?: number }>;
      };
      const items = Array.isArray(payload.items) ? payload.items.slice(0, 20) : [];
      if (items.length === 0) {
        res.status(400).json({ error: 'No shopping items provided.' });
        return;
      }

      await db.insert(householdTasks).values(
        items.map((item) => ({
          householdId: ctx.household.id,
          createdByUserId: ctx.user.id,
          title: String(item.title || 'Grocery item').slice(0, 140),
          category: 'shopping',
          assigneeName: ctx.user.displayName,
          recurrence: 'once',
          estimatedMmk: Number(item.estimatedMmk) || 0,
          actualMmk: 0,
          recipeSource: payload.recipeSource || 'AI Mom Assistant',
          isCompleted: false,
          dueDate: today,
        })),
      );

      res.json({
        ok: true,
        summary: `Added ${items.length} items to your Shopping List.`,
      });
      return;
    }

    if (action.type === 'chore_swap') {
      const payload = action.payload as {
        taskId?: number;
        newAssigneeName?: string;
      };
      const taskId = Number(payload.taskId);
      const newAssignee = String(payload.newAssigneeName || '').trim().slice(0, 80);
      if (!taskId || !newAssignee) {
        res.status(400).json({ error: 'Valid taskId and newAssigneeName required.' });
        return;
      }

      const updated = await db
        .update(householdTasks)
        .set({ assigneeName: newAssignee })
        .where(
          and(
            eq(householdTasks.id, taskId),
            eq(householdTasks.householdId, ctx.household.id),
          ),
        )
        .returning();

      if (!updated[0]) {
        res.status(404).json({ error: 'Task not found in your household.' });
        return;
      }

      res.json({
        ok: true,
        summary: `Reassigned "${updated[0].title}" to ${newAssignee}.`,
      });
      return;
    }

    res.status(400).json({ error: 'Unsupported action type.' });
  } catch (error: unknown) {
    console.error('Failed to apply AI action:', error);
    res.status(500).json({ error: 'Failed to apply AI suggestion.' });
  }
});
