import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Send,
  ShoppingBasket,
  Trash2,
} from 'lucide-react';
import { useVoiceInput } from '../hooks/useVoiceInput';
import type {
  AppView,
  FamilyEvent,
  Household,
  HouseholdMember,
  HouseholdMessage,
  HouseholdTask,
} from '../types/app';

interface HouseholdViewProps {
  household: Household;
  members: HouseholdMember[];
  onApiCall: (url: string, init?: RequestInit) => Promise<Response>;
  onNavigate: (view: AppView) => void;
  onOpenAiWithPrompt: (prompt: string) => void;
}

export const HouseholdView: React.FC<HouseholdViewProps> = ({
  household,
  members,
  onApiCall,
  onNavigate,
  onOpenAiWithPrompt,
}) => {
  const [tasks, setTasks] = useState<HouseholdTask[]>([]);
  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [messages, setMessages] = useState<HouseholdMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const [taskTab, setTaskTab] = useState<'all' | 'chore' | 'shopping'>('all');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<'chore' | 'shopping'>('chore');
  const [newAssignee, setNewAssignee] = useState(members[0]?.name || 'Mom');
  const [newRecurrence, setNewRecurrence] = useState<'once' | 'daily' | 'weekly' | 'school_days'>('once');
  const [newEstMmk, setNewEstMmk] = useState('');

  // Shopping -> Finance Auto-Log Modal state
  const [shoppingPromptTask, setShoppingPromptTask] = useState<HouseholdTask | null>(null);
  const [actualMmkInput, setActualMmkInput] = useState('');

  // New calendar reminder
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventType, setEventType] = useState<'vaccination' | 'school_fee' | 'utility_bill' | 'birthday' | 'family'>('utility_bill');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [eventAmount, setEventAmount] = useState('');

  // Family chat input
  const [chatText, setChatText] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const voice = useVoiceInput((transcript) => {
    setNewTitle((prev) => (prev ? `${prev} ${transcript}` : transcript));
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tasksRes, eventsRes, msgRes] = await Promise.all([
        onApiCall('/api/tasks?limit=50'),
        onApiCall('/api/events'),
        onApiCall('/api/household/messages'),
      ]);
      const [tData, eData, mData] = await Promise.all([
        tasksRes.json(),
        eventsRes.json(),
        msgRes.json(),
      ]);
      if (Array.isArray(tData.tasks)) setTasks(tData.tasks);
      if (Array.isArray(eData.events)) setEvents(eData.events);
      if (Array.isArray(mData.messages)) setMessages(mData.messages);
    } catch (err) {
      console.error('Failed to load household data:', err);
    } finally {
      setLoading(false);
    }
  }, [onApiCall]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const optimistic: HouseholdTask = {
      id: Date.now(),
      householdId: household.id,
      title: newTitle.trim(),
      category: newCategory,
      assigneeName: newAssignee,
      recurrence: newRecurrence,
      estimatedMmk: Number(newEstMmk) || 0,
      actualMmk: 0,
      recipeSource: null,
      isCompleted: false,
      dueDate: new Date().toISOString().slice(0, 10),
    };
    setTasks((prev) => [optimistic, ...prev]);
    setNewTitle('');
    setNewEstMmk('');

    await onApiCall('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: optimistic.title,
        category: optimistic.category,
        assigneeName: optimistic.assigneeName,
        recurrence: optimistic.recurrence,
        estimatedMmk: optimistic.estimatedMmk,
      }),
    });
    await loadData();
  };

  const handleToggleTask = async (task: HouseholdTask) => {
    if (!task.isCompleted && task.category === 'shopping') {
      setShoppingPromptTask(task);
      setActualMmkInput(task.estimatedMmk ? String(task.estimatedMmk) : '');
      return;
    }
    const nextDone = !task.isCompleted;
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, isCompleted: nextDone } : t)),
    );
    await onApiCall(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted: nextDone }),
    });
  };

  const handleConfirmShoppingSpend = async (logExpense: boolean) => {
    if (!shoppingPromptTask) return;
    const spent = logExpense ? Math.max(0, Number(actualMmkInput) || 0) : 0;
    const targetId = shoppingPromptTask.id;
    setShoppingPromptTask(null);

    setTasks((prev) =>
      prev.map((t) =>
        t.id === targetId ? { ...t, isCompleted: true, actualMmk: spent } : t,
      ),
    );
    await onApiCall(`/api/tasks/${targetId}/complete-shopping`, {
      method: 'POST',
      body: JSON.stringify({ actualMmk: spent }),
    });
    if (spent > 0) {
      showNotice(`Logged ${spent.toLocaleString()} MMK to Food & Market budget.`);
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    await onApiCall(`/api/tasks/${taskId}`, { method: 'DELETE' });
  };

  const handleRefreshRecurring = async () => {
    const res = await onApiCall('/api/tasks/generate-recurring', { method: 'POST' });
    const data = await res.json();
    await loadData();
    showNotice(
      data.createdCount > 0
        ? `Refreshed ${data.createdCount} recurring chores for today.`
        : 'All recurring daily chores are already active.',
    );
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    await onApiCall('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        title: eventTitle.trim(),
        eventType,
        eventDate,
        amountMmk: Number(eventAmount) || 0,
      }),
    });
    setEventTitle('');
    setEventAmount('');
    setShowEventForm(false);
    await loadData();
  };

  const handleToggleEvent = async (ev: FamilyEvent) => {
    setEvents((prev) =>
      prev.map((item) => (item.id === ev.id ? { ...item, isDone: !ev.isDone } : item)),
    );
    await onApiCall(`/api/events/${ev.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isDone: !ev.isDone }),
    });
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const text = chatText.trim();
    setChatText('');
    await onApiCall('/api/household/messages', {
      method: 'POST',
      body: JSON.stringify({ body: text }),
    });
    await loadData();
  };

  const filteredTasks = tasks.filter((t) =>
    taskTab === 'all' ? true : t.category === taskTab,
  );
  const openShoppingCount = tasks.filter(
    (t) => t.category === 'shopping' && !t.isCompleted,
  ).length;
  const openChoreCount = tasks.filter(
    (t) => t.category === 'chore' && !t.isCompleted,
  ).length;

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-3 rounded-xl bg-teal-700 text-white text-sm font-medium flex items-center justify-between">
          <span>{toast}</span>
          <button
            onClick={() => onNavigate('finance')}
            className="underline text-xs font-semibold ml-3 cursor-pointer"
          >
            View Budget
          </button>
        </div>
      )}

      {/* Hero Overview Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 relative min-h-[210px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
          <img
            src="/src/assets/images/hero_family_kitchen_1797500265225.jpg"
            alt="Myanmar family kitchen"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5 sm:p-6 flex flex-col justify-end">
            <p className="text-xs font-medium text-amber-300">
              {household.name} · Invite Code {household.inviteCode}
            </p>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold text-white [text-wrap:balance]">
              Today&apos;s Chores, Market List & Family Calendar
            </h1>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => onNavigate('recipes')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/95 text-slate-900 text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
              >
                Browse Recipes
              </button>
              <button
                onClick={() =>
                  onOpenAiWithPrompt(
                    'Look at our open household tasks and family availability, and suggest a gentle, fair chore swap for today.',
                  )
                }
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-teal-600/95 text-white text-xs font-semibold hover:bg-teal-600 transition-colors cursor-pointer"
              >
                Ask AI for Fair Chore Plan
              </button>
            </div>
          </div>
        </div>

        {/* Summary KPI Panel */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <p className="text-xs text-slate-500 dark:text-slate-400">Open Chores</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {openChoreCount}
            </p>
            <button
              onClick={handleRefreshRecurring}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh daily chores
            </button>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <p className="text-xs text-slate-500 dark:text-slate-400">Market Items</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {openShoppingCount}
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Checking off logs MMK spend
            </p>
          </div>
          <div className="col-span-2 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Monthly Household Budget</p>
              <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {household.monthlyBudgetMmk.toLocaleString()} MMK
              </p>
            </div>
            <button
              onClick={() => onNavigate('finance')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Open Ledger
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Chores + Shopping List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Tasks & Market Checklist
              </h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(['all', 'chore', 'shopping'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setTaskTab(tab)}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      taskTab === tab
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab === 'all' ? 'All' : tab === 'chore' ? 'Chores' : 'Shopping'}
                  </button>
                ))}
              </div>
            </div>

            {/* Voice-enabled Quick Entry */}
            <form onSubmit={handleCreateTask} className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Add chore or grocery item (e.g. ကြက်သွန်နီ ၅၀ ကျပ်သား)"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
                {voice.isSupported && (
                  <button
                    type="button"
                    onClick={voice.toggleListening}
                    title={`Voice entry (${voice.lang === 'my-MM' ? 'Burmese' : 'English'})`}
                    className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border flex items-center justify-center gap-1 text-xs font-medium cursor-pointer ${
                      voice.isListening
                        ? 'bg-red-600 border-red-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span className="hidden sm:inline">
                      {voice.lang === 'my-MM' ? 'မြန်မာ' : 'EN'}
                    </span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as 'chore' | 'shopping')}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="chore">Chore</option>
                  <option value="shopping">Shopping</option>
                </select>
                <select
                  value={newAssignee}
                  onChange={(e) => setNewAssignee(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newRecurrence}
                  onChange={(e) =>
                    setNewRecurrence(
                      e.target.value as 'once' | 'daily' | 'weekly' | 'school_days',
                    )
                  }
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="once">One-time</option>
                  <option value="daily">Daily template</option>
                  <option value="school_days">School days</option>
                  <option value="weekly">Weekly</option>
                </select>
                {newCategory === 'shopping' && (
                  <input
                    type="number"
                    placeholder="Est. MMK"
                    value={newEstMmk}
                    onChange={(e) => setNewEstMmk(e.target.value)}
                    className="w-28 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-200"
                  />
                )}
                {voice.isSupported && (
                  <button
                    type="button"
                    onClick={() =>
                      voice.setLang(voice.lang === 'my-MM' ? 'en-US' : 'my-MM')
                    }
                    className="min-h-[40px] px-2.5 rounded-xl text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Mic: {voice.lang === 'my-MM' ? 'Burmese' : 'English'}
                  </button>
                )}
                <button
                  type="submit"
                  className="ml-auto min-h-[40px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </div>
            </form>

            {/* Task List */}
            {loading ? (
              <div className="space-y-2 py-4">
                <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No items here yet. Add a task above or push ingredients from Recipes.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTasks.map((task) => (
                  <div
                    key={task.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <button
                      onClick={() => handleToggleTask(task)}
                      className="flex items-start gap-3 text-left min-w-0 flex-1 min-h-[44px] py-1 cursor-pointer"
                    >
                      {task.isCompleted ? (
                        <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium ${
                            task.isCompleted
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {task.category === 'shopping' ? 'Shopping' : 'Chore'} · {task.assigneeName}
                          {task.recurrence !== 'once' ? ` · ${task.recurrence.replace('_', ' ')}` : ''}
                          {task.recipeSource ? ` · From ${task.recipeSource}` : ''}
                          {task.actualMmk > 0
                            ? ` · Spent ${task.actualMmk.toLocaleString()} MMK`
                            : task.estimatedMmk > 0
                              ? ` · Est ${task.estimatedMmk.toLocaleString()} MMK`
                              : ''}
                        </p>
                      </div>
                    </button>
                    <button
                      onClick={() => handleDeleteTask(task.id)}
                      aria-label="Delete task"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Family Calendar + Family Messages */}
        <div className="lg:col-span-5 space-y-6">
          {/* Family Calendar & Reminders */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Family Calendar & Bills
                </h2>
              </div>
              <button
                onClick={() => setShowEventForm((v) => !v)}
                className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {showEventForm ? 'Close' : '+ Reminder'}
              </button>
            </div>

            {showEventForm && (
              <form onSubmit={handleAddEvent} className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <input
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Title (e.g. School fee, EPC bill, Measles shot)"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={eventType}
                    onChange={(e) =>
                      setEventType(
                        e.target.value as
                          | 'vaccination'
                          | 'school_fee'
                          | 'utility_bill'
                          | 'birthday'
                          | 'family',
                      )
                    }
                    className="min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <option value="utility_bill">Utility Bill</option>
                    <option value="school_fee">School Fee</option>
                    <option value="vaccination">Vaccination</option>
                    <option value="birthday">Birthday</option>
                    <option value="family">Family</option>
                  </select>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                  />
                  <input
                    type="number"
                    placeholder="MMK"
                    value={eventAmount}
                    onChange={(e) => setEventAmount(e.target.value)}
                    className="min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-200"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[40px] rounded-xl bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Save Reminder
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {events.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
                  <button
                    onClick={() => handleToggleEvent(ev)}
                    className="flex items-start gap-2.5 text-left min-h-[40px] cursor-pointer"
                  >
                    {ev.isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-teal-600 mt-0.5 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                    )}
                    <div>
                      <p
                        className={`text-sm font-medium ${
                          ev.isDone
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {ev.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ev.eventDate} · {ev.eventType.replace('_', ' ')}
                        {ev.amountMmk > 0 ? ` · ${ev.amountMmk.toLocaleString()} MMK` : ''}
                      </p>
                    </div>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Scoped Family Chat & Trip Alerts */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Home Updates & Trip Alerts
              </h2>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-2.5 pr-1">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-xl text-xs ${
                    m.messageType === 'sos'
                      ? 'bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                      : m.messageType === 'trip_alert'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <p className="font-semibold">{m.senderName}</p>
                  <p className="mt-0.5 leading-relaxed">{m.body}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Message your family..."
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                aria-label="Send family message"
                className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Shopping -> Finance Auto-Log Modal */}
      {shoppingPromptTask && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
              <ShoppingBasket className="w-5 h-5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Mark Purchased & Log Spend
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              How much MMK did you spend on{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {shoppingPromptTask.title}
              </span>
              ? We&apos;ll automatically log it to your Food & Market budget.
            </p>
            <input
              type="number"
              value={actualMmkInput}
              onChange={(e) => setActualMmkInput(e.target.value)}
              placeholder="Actual MMK spent (e.g. 4500)"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white"
            />
            <div className="flex gap-2">
              <button
                onClick={() => handleConfirmShoppingSpend(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Skip Expense
              </button>
              <button
                onClick={() => handleConfirmShoppingSpend(true)}
                className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Save & Log MMK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
