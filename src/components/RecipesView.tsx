import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Plus, ShoppingCart, Sparkles, Users, Utensils } from 'lucide-react';
import type { AppView, Recipe } from '../types/app';

interface RecipesViewProps {
  onApiCall: (url: string, init?: RequestInit) => Promise<Response>;
  onNavigate: (view: AppView) => void;
  onOpenAiWithPrompt: (prompt: string) => void;
}

export const RecipesView: React.FC<RecipesViewProps> = ({
  onApiCall,
  onNavigate,
  onOpenAiWithPrompt,
}) => {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Add custom recipe modal
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [titleMm, setTitleMm] = useState('');
  const [costMmk, setCostMmk] = useState('6500');
  const [ingredientsRaw, setIngredientsRaw] = useState('');

  const loadRecipes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await onApiCall('/api/recipes');
      const data = await res.json();
      if (Array.isArray(data.recipes)) {
        setRecipes(data.recipes);
        if (!selectedRecipe && data.recipes[0]) {
          setSelectedRecipe(data.recipes[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load recipes:', err);
    } finally {
      setLoading(false);
    }
  }, [onApiCall, selectedRecipe]);

  useEffect(() => {
    loadRecipes();
  }, [loadRecipes]);

  const handleAddToShoppingList = async (recipe: Recipe) => {
    const res = await onApiCall(`/api/recipes/${recipe.id}/to-shopping`, {
      method: 'POST',
    });
    const data = await res.json();
    if (res.ok) {
      setToast(
        `Added ${data.addedCount} ingredients from "${recipe.title}" to your Shopping List.`,
      );
      setTimeout(() => setToast(null), 4000);
    }
  };

  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const ingredients = ingredientsRaw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ name: line, qty: '1 portion', estMmk: 1000 }));

    const res = await onApiCall('/api/recipes', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        titleMm: titleMm.trim() || title.trim(),
        estimatedCostMmk: Number(costMmk) || 5000,
        ingredients,
        steps: ['Prepare fresh ingredients and cook gently over medium heat.'],
      }),
    });
    if (res.ok) {
      setTitle('');
      setTitleMm('');
      setIngredientsRaw('');
      setShowCreate(false);
      await loadRecipes();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Myanmar Kitchen & Budget Recipes
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tap “Add to Shopping List” to send ingredients to your market checklist and track MMK spend.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              onOpenAiWithPrompt(
                'What nutritious Myanmar family dinner can I cook tonight with 7,000 MMK and potatoes or eggs?',
              )
            }
            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Ask AI Meal Idea
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Recipe
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-teal-700 text-white text-sm font-medium flex items-center justify-between">
          <span>{toast}</span>
          <button
            onClick={() => onNavigate('household')}
            className="underline text-xs font-semibold ml-4 cursor-pointer"
          >
            Go to Shopping List
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Recipe Cards List */}
          <div className="lg:col-span-5 space-y-3">
            {recipes.map((recipe) => {
              const isSelected = selectedRecipe?.id === recipe.id;
              return (
                <button
                  key={recipe.id}
                  onClick={() => setSelectedRecipe(recipe)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition-colors flex gap-3.5 items-center cursor-pointer ${
                    isSelected
                      ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-600 dark:border-teal-500'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    {recipe.imageUrl ? (
                      <img
                        src={recipe.imageUrl}
                        alt={recipe.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Utensils className="w-7 h-7 text-teal-700 dark:text-teal-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {recipe.tags}
                    </p>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {recipe.title}
                    </h3>
                    <p className="text-xs text-teal-700 dark:text-teal-400 truncate">
                      {recipe.titleMm}
                    </p>
                    <p className="mt-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      ~{recipe.estimatedCostMmk.toLocaleString()} MMK · {recipe.prepMinutes} mins
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Recipe Detail */}
          <div className="lg:col-span-7">
            {selectedRecipe && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                {selectedRecipe.imageUrl ? (
                  <div className="h-56 sm:h-64 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <img
                      src={selectedRecipe.imageUrl}
                      alt={selectedRecipe.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="h-36 w-full bg-gradient-to-br from-teal-700 to-emerald-900 p-6 flex items-end">
                    <Utensils className="w-10 h-10 text-white/80" />
                  </div>
                )}

                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedRecipe.tags}
                      </p>
                      <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                        {selectedRecipe.title} · {selectedRecipe.titleMm}
                      </h2>
                      <div className="mt-2 flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {selectedRecipe.prepMinutes} mins
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" /> {selectedRecipe.servings} servings
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                          Est. {selectedRecipe.estimatedCostMmk.toLocaleString()} MMK
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleAddToShoppingList(selectedRecipe)}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      Add to Shopping List
                    </button>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
                      Ingredients
                    </h3>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl px-3">
                      {selectedRecipe.ingredientsJson.map((ing, idx) => (
                        <div
                          key={idx}
                          className="py-2.5 flex items-center justify-between text-sm"
                        >
                          <span className="text-slate-800 dark:text-slate-200">
                            {ing.name}{' '}
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              ({ing.qty})
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                            ~{(ing.estMmk || 0).toLocaleString()} MMK
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
                      Cooking Steps
                    </h3>
                    <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-300 list-decimal list-inside">
                      {selectedRecipe.stepsJson.map((step, i) => (
                        <li key={i} className="leading-relaxed">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <form
            onSubmit={handleCreateRecipe}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Save Family Recipe
            </h3>
            <input
              required
              placeholder="Recipe name (English)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <input
              placeholder="Burmese title (e.g. ကြက်သားအာလူးချက်)"
              value={titleMm}
              onChange={(e) => setTitleMm(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="number"
              placeholder="Estimated cost (MMK)"
              value={costMmk}
              onChange={(e) => setCostMmk(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white"
            />
            <textarea
              rows={4}
              placeholder="Ingredients (one per line)"
              value={ingredientsRaw}
              onChange={(e) => setIngredientsRaw(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] rounded-xl bg-teal-700 text-white text-sm font-semibold cursor-pointer"
              >
                Save Recipe
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
