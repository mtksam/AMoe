import React, { useState } from 'react';
import { Check, Copy, RefreshCw, UserPlus, Users, X } from 'lucide-react';
import type { AppUser, Household, HouseholdMember } from '../types/app';

interface HouseholdModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AppUser;
  household: Household;
  members: HouseholdMember[];
  onApiCall: (url: string, init: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
}

export const HouseholdModal: React.FC<HouseholdModalProps> = ({
  isOpen,
  onClose,
  user,
  household,
  members,
  onApiCall,
  onRefresh,
}) => {
  const [homeName, setHomeName] = useState(household.name);
  const [budget, setBudget] = useState(String(household.monthlyBudgetMmk));
  const [township, setTownship] = useState(user.township);
  const [joinCode, setJoinCode] = useState('');
  const [joinRole, setJoinRole] = useState('Dad');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('Child');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(household.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback(`Invite code: ${household.inviteCode}`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await Promise.all([
        onApiCall('/api/household', {
          method: 'PATCH',
          body: JSON.stringify({
            name: homeName,
            monthlyBudgetMmk: Number(budget) || household.monthlyBudgetMmk,
          }),
        }),
        onApiCall('/api/me', {
          method: 'PATCH',
          body: JSON.stringify({ township }),
        }),
      ]);
      await onRefresh();
      setFeedback('Household settings saved.');
    } catch {
      setFeedback('Could not update settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCode = async () => {
    setBusy(true);
    try {
      await onApiCall('/api/household/regenerate-code', { method: 'POST' });
      await onRefresh();
      setFeedback('Generated a fresh invite code.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onApiCall('/api/household/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: joinCode.trim(), role: joinRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Invite code not found.');
      } else {
        await onRefresh();
        setJoinCode('');
        setFeedback(`Joined ${data.household?.name || 'household'} successfully!`);
      }
    } catch {
      setFeedback('Unable to join household.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    setBusy(true);
    try {
      await onApiCall('/api/household/members', {
        method: 'POST',
        body: JSON.stringify({ name: newMemberName.trim(), role: newMemberRole }),
      });
      setNewMemberName('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleAvailabilityChange = async (memberId: number, availability: string) => {
    await onApiCall(`/api/household/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ availability }),
    });
    await onRefresh();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Family Household & Invite Code
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scoped privately to {household.name} · Family members join from their own phones
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close household settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {feedback && (
          <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-sm text-teal-800 dark:text-teal-200">
            {feedback}
          </div>
        )}

        {/* Invite code share */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Your Household Invite Code
            </p>
            <p className="mt-1 text-2xl font-mono font-bold tracking-widest text-teal-700 dark:text-teal-400">
              {household.inviteCode}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-teal-600" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={handleRegenerateCode}
              disabled={busy}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              New Code
            </button>
          </div>
        </div>

        {/* Household Settings */}
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Home Name
            </label>
            <input
              value={homeName}
              onChange={(e) => setHomeName(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Monthly Budget (MMK)
            </label>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Township
            </label>
            <input
              value={township}
              onChange={(e) => setTownship(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
            >
              Save Home Details
            </button>
          </div>
        </form>

        {/* Family Members & Availability */}
        <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Family Members ({members.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {members.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                    style={{ backgroundColor: m.avatarColor }}
                  >
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {m.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {m.role} · {m.userId ? 'Phone Linked' : 'Managed Profile'}
                    </p>
                  </div>
                </div>
                <select
                  value={m.availability}
                  onChange={(e) => handleAvailabilityChange(m.id, e.target.value)}
                  className="min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
                >
                  <option value="Available">Available</option>
                  <option value="Working">Working</option>
                  <option value="At School">At School</option>
                  <option value="Busy">Busy</option>
                </select>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row gap-2 pt-2">
            <input
              placeholder="Add family member (e.g., May May, Pho Wa)"
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <select
              value={newMemberRole}
              onChange={(e) => setNewMemberRole(e.target.value)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-200"
            >
              <option value="Child">Child</option>
              <option value="Grandma">Grandma</option>
              <option value="Dad">Dad</option>
              <option value="Helper">Helper</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Add
            </button>
          </form>
        </div>

        {/* Join Another Household */}
        <form
          onSubmit={handleJoinHousehold}
          className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2"
        >
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Join an Existing Family Household
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter a code shared by your spouse or mom to connect this phone to their household.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              placeholder="Invite code (e.g. ESM842)"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono uppercase text-slate-900 dark:text-white"
            />
            <select
              value={joinRole}
              onChange={(e) => setJoinRole(e.target.value)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-200"
            >
              <option value="Dad">Dad / Partner</option>
              <option value="Mom">Mom</option>
              <option value="Grandma">Grandma</option>
              <option value="Child">Teen / Child</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold cursor-pointer"
            >
              Join Home
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
