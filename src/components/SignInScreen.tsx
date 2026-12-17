import React, { useState } from 'react';
import { ShieldCheck, Sparkles, Utensils, Wallet, Users } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export const SignInScreen: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Sign-in failed:', err);
      setError('Could not complete Google sign-in. Please allow popups and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center">
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div>
              <p className="text-sm font-semibold text-teal-700 dark:text-teal-400 tracking-tight">
                Eain Shin Ma · အိမ်ရှင်မ
              </p>
              <h1 className="mt-2 text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                Calm, connected family life for Myanmar moms.
              </h1>
              <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Organize daily chores, turn recipes into MMK grocery budgets, track your home
                business, check neighborhood road safety, and ask your bilingual AI companion anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <Utensils className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h2 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  Kitchen to MMK Loop
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Recipes push ingredients to your shopping list and auto-log market spend.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <Wallet className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h2 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  Eain Twinn Sipwayay
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Separate household budget and home-business order profits in MMK.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h2 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  Safe Map & Trip Check-In
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Share timed trips with family and view neighborhood safety alerts.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <Users className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h2 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  Private Family Invite
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Every phone connects securely via your private household invite code.
                </p>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={handleSignIn}
                disabled={loading}
                className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                {loading ? 'Signing in...' : 'Continue with Google'}
              </button>
              {error && (
                <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
              )}
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Works offline with automatic sync · Built for both desktop and phone
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[420px] rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
              <img
                src="/src/assets/images/hero_family_kitchen_1797500265225.jpg"
                alt="Myanmar family preparing fresh morning greens together in a sunlit kitchen"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex flex-col justify-end p-6 sm:p-8">
                <p className="text-xs font-medium text-amber-300">
                  Bilingual Myanmar & English · Offline-Ready PWA
                </p>
                <p className="mt-1 text-lg sm:text-xl font-semibold text-white">
                  “One calm place for chores, market budgets, safe commutes, and sisterly advice.”
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
