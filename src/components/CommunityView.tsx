import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  EyeOff,
  Flag,
  HeartHandshake,
  ImagePlus,
  Lightbulb,
  MessageCircle,
  Mic,
  MicOff,
  Search,
  Send,
  ShieldAlert,
  ThumbsUp,
  UserX,
} from 'lucide-react';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { compressImageToWebP } from '../lib/imageCompress';
import type { CommunityGroup, CommunityPost, PostComment } from '../types/app';

interface CommunityViewProps {
  onApiCall: (url: string, init?: RequestInit) => Promise<Response>;
}

export const CommunityView: React.FC<CommunityViewProps> = ({ onApiCall }) => {
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [activeGroup, setActiveGroup] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Composer state
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [postGroup, setPostGroup] = useState('yangon-moms');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);

  // Comments & 2-level nested replies
  const [expandedPostId, setExpandedPostId] = useState<number | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<number, PostComment[]>>({});
  const [replyText, setReplyText] = useState('');
  const [replyParentId, setReplyParentId] = useState<number | null>(null);
  const [openModMenuPostId, setOpenModMenuPostId] = useState<number | null>(null);

  const voice = useVoiceInput((text) => {
    setBody((prev) => (prev ? `${prev} ${text}` : text));
  });

  useEffect(() => {
    onApiCall('/api/community/groups')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.groups)) setGroups(d.groups);
      })
      .catch(console.error);
  }, [onApiCall]);

  const fetchPosts = useCallback(
    async (cursor?: number | null, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          group: activeGroup,
          limit: '10',
        });
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (cursor) params.set('cursor', String(cursor));

        const res = await onApiCall(`/api/community/posts?${params.toString()}`);
        const data = await res.json();
        if (Array.isArray(data.posts)) {
          setPosts((prev) => (append ? [...prev, ...data.posts] : data.posts));
          setNextCursor(data.nextCursor ?? null);
        }
      } catch (err) {
        console.error('Failed to fetch posts:', err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [activeGroup, searchQuery, onApiCall],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPosts(null, false);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchPosts]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setComposerNotice(null);
    try {
      const compressed = await compressImageToWebP(file);
      setImageDataUrl(compressed);
      const approxKb = Math.round((compressed.length * 0.75) / 1024);
      setComposerNotice(`Image compressed to ${approxKb} KB WebP for fast upload.`);
    } catch {
      setComposerNotice('Could not process image. Please try another photo.');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setPosting(true);
    setComposerNotice(null);
    try {
      const res = await onApiCall('/api/community/posts', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          groupSlug: postGroup,
          isAnonymous,
          imageDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setComposerNotice(data.error || 'Unable to publish right now.');
      } else {
        setTitle('');
        setBody('');
        setImageDataUrl(null);
        setPosts((prev) => [data.post, ...prev]);
      }
    } finally {
      setPosting(false);
    }
  };

  const handleReact = async (postId: number, reactionType: 'like' | 'hug' | 'helpful') => {
    const res = await onApiCall(`/api/community/posts/${postId}/react`, {
      method: 'POST',
      body: JSON.stringify({ reactionType }),
    });
    const data = await res.json();
    if (res.ok && data.post) {
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...data.post } : p)));
    }
  };

  const toggleComments = async (postId: number) => {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      return;
    }
    setExpandedPostId(postId);
    setReplyParentId(null);
    const res = await onApiCall(`/api/community/posts/${postId}/comments`);
    const data = await res.json();
    if (Array.isArray(data.comments)) {
      setCommentsByPost((prev) => ({ ...prev, [postId]: data.comments }));
    }
  };

  const handleSendComment = async (postId: number) => {
    if (!replyText.trim()) return;
    const res = await onApiCall(`/api/community/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({
        body: replyText.trim(),
        parentCommentId: replyParentId,
      }),
    });
    const data = await res.json();
    if (res.ok && data.comment) {
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] ?? []), data.comment],
      }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, commentCount: p.commentCount + 1 } : p,
        ),
      );
      setReplyText('');
      setReplyParentId(null);
    }
  };

  const handleHidePost = async (postId: number) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setOpenModMenuPostId(null);
    await onApiCall(`/api/community/posts/${postId}/hide`, { method: 'POST' });
  };

  const handleReportPost = async (postId: number) => {
    setOpenModMenuPostId(null);
    await onApiCall(`/api/community/posts/${postId}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Flagged by community member' }),
    });
    setComposerNotice('Report submitted to community moderators.');
  };

  const handleBlockAuthor = async (authorUserId: number) => {
    setOpenModMenuPostId(null);
    setPosts((prev) => prev.filter((p) => p.authorUserId !== authorUserId));
    await onApiCall(`/api/community/users/${authorUserId}/block`, { method: 'POST' });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar on Desktop: Groups + Search */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="h-32 overflow-hidden relative">
              <img
                src="/src/assets/images/community_yangon_market_1797500265297.jpg"
                alt="Yangon neighborhood market"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-4 flex flex-col justify-end">
                <h1 className="text-lg font-bold text-white">Myanmar Moms Community</h1>
                <p className="text-xs text-slate-200">
                  Verified doctors, midwives & supportive neighbors
                </p>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search (Unicode or Zawgyi supported)..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
                <button
                  onClick={() => setActiveGroup('all')}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-left text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    activeGroup === 'all'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  All Groups
                </button>
                {groups.map((g) => (
                  <button
                    key={g.slug}
                    onClick={() => setActiveGroup(g.slug)}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-left transition-colors whitespace-nowrap lg:whitespace-normal cursor-pointer ${
                      activeGroup === g.slug
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <p className="text-xs font-semibold">{g.name}</p>
                    <p
                      className={`text-[11px] hidden lg:block ${
                        activeGroup === g.slug ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {g.nameMm} · {g.memberCount.toLocaleString()} members
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Feed */}
        <div className="lg:col-span-8 space-y-5">
          {/* Post Composer */}
          <form
            onSubmit={handlePublish}
            className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Share a tip, market update, or ask moms
              </h2>
              <select
                value={postGroup}
                onChange={(e) => setPostGroup(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
              >
                {groups.map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Headline (e.g. Best pediatric clinic in Yankin?)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <textarea
              required
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your message in Burmese or English..."
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />

            {imageDataUrl && (
              <div className="relative rounded-xl overflow-hidden max-h-52 border border-slate-200 dark:border-slate-700">
                <img src={imageDataUrl} alt="Upload preview" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImageDataUrl(null)}
                  className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-black/70 text-white text-xs cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            {composerNotice && (
              <p className="text-xs text-teal-700 dark:text-teal-400">{composerNotice}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <label className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <ImagePlus className="w-4 h-4" />
                  Photo (WebP)
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImagePick}
                    className="hidden"
                  />
                </label>
                {voice.isSupported && (
                  <button
                    type="button"
                    onClick={voice.toggleListening}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                      voice.isListening
                        ? 'bg-red-600 border-red-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    Voice
                  </button>
                )}
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer ml-1">
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Post anonymously
                </label>
              </div>
              <button
                type="submit"
                disabled={posting}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {posting ? 'Posting...' : 'Publish'}
              </button>
            </div>
          </form>

          {/* Posts Feed */}
          {loading ? (
            <div className="space-y-4">
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : posts.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
              No community posts match this filter yet.
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => {
                const postCommentsList = commentsByPost[post.id] ?? [];
                const topLevelComments = postCommentsList.filter((c) => !c.parentCommentId);
                const repliesByParent = new Map<number, PostComment[]>();
                for (const c of postCommentsList) {
                  if (c.parentCommentId) {
                    const list = repliesByParent.get(c.parentCommentId) ?? [];
                    list.push(c);
                    repliesByParent.set(c.parentCommentId, list);
                  }
                }

                return (
                  <article
                    key={post.id}
                    className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {post.authorName}
                          </span>
                          {post.authorVerifiedRole && (
                            <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium">
                              <BadgeCheck className="w-3.5 h-3.5" />
                              {post.authorVerifiedRole}
                            </span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{post.groupSlug}</span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                          {post.title}
                        </h3>
                      </div>

                      <div className="relative">
                        <button
                          onClick={() =>
                            setOpenModMenuPostId(
                              openModMenuPostId === post.id ? null : post.id,
                            )
                          }
                          aria-label="Safety and moderation actions"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ShieldAlert className="w-4 h-4" />
                        </button>
                        {openModMenuPostId === post.id && (
                          <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1 z-20 text-xs">
                            <button
                              onClick={() => handleHidePost(post.id)}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <EyeOff className="w-3.5 h-3.5" /> Hide post
                            </button>
                            <button
                              onClick={() => handleReportPost(post.id)}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-700 dark:text-amber-400 cursor-pointer"
                            >
                              <Flag className="w-3.5 h-3.5" /> Report post
                            </button>
                            {!post.isAnonymous && (
                              <button
                                onClick={() => handleBlockAuthor(post.authorUserId)}
                                className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-red-600 dark:text-red-400 cursor-pointer"
                              >
                                <UserX className="w-3.5 h-3.5" /> Block author
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {post.body}
                    </p>

                    {post.imageDataUrl && (
                      <div className="rounded-xl overflow-hidden max-h-80 bg-slate-100 dark:bg-slate-800">
                        <img
                          src={post.imageDataUrl}
                          alt={post.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    {/* Supportive Reaction Bar */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => handleReact(post.id, 'like')}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                          post.userReaction === 'like'
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        Like <span className="font-mono tabular-nums">{post.likeCount}</span>
                      </button>
                      <button
                        onClick={() => handleReact(post.id, 'hug')}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                          post.userReaction === 'hug'
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <HeartHandshake className="w-3.5 h-3.5" />
                        Hug <span className="font-mono tabular-nums">{post.hugCount}</span>
                      </button>
                      <button
                        onClick={() => handleReact(post.id, 'helpful')}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                          post.userReaction === 'helpful'
                            ? 'bg-amber-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        Helpful <span className="font-mono tabular-nums">{post.helpfulCount}</span>
                      </button>
                      <button
                        onClick={() => toggleComments(post.id)}
                        className="ml-auto min-h-[38px] px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Replies <span className="font-mono tabular-nums">{post.commentCount}</span>
                      </button>
                    </div>

                    {/* 2-Level Nested Replies */}
                    {expandedPostId === post.id && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                        {topLevelComments.map((c) => {
                          const children = repliesByParent.get(c.id) ?? [];
                          return (
                            <div key={c.id} className="space-y-2">
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1">
                                    {c.authorName}
                                    {c.authorVerifiedRole && (
                                      <BadgeCheck className="w-3.5 h-3.5 text-teal-600" />
                                    )}
                                  </span>
                                  <button
                                    onClick={() => setReplyParentId(c.id)}
                                    className="text-teal-700 dark:text-teal-400 font-medium cursor-pointer"
                                  >
                                    Reply
                                  </button>
                                </div>
                                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                                  {c.body}
                                </p>
                              </div>

                              {children.map((child) => (
                                <div
                                  key={child.id}
                                  className="ml-6 p-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/90"
                                >
                                  <p className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1">
                                    {child.authorName}
                                    {child.authorVerifiedRole && (
                                      <BadgeCheck className="w-3.5 h-3.5 text-teal-600" />
                                    )}
                                  </p>
                                  <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">
                                    {child.body}
                                  </p>
                                </div>
                              ))}
                            </div>
                          );
                        })}

                        <div className="flex gap-2">
                          <input
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder={
                              replyParentId
                                ? 'Write a nested reply...'
                                : 'Write a supportive reply...'
                            }
                            className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                          />
                          {replyParentId && (
                            <button
                              type="button"
                              onClick={() => setReplyParentId(null)}
                              className="px-2 text-xs text-slate-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleSendComment(post.id)}
                            className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-teal-700 text-white flex items-center justify-center cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}

              {nextCursor && (
                <button
                  onClick={() => fetchPosts(nextCursor, true)}
                  disabled={loadingMore}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {loadingMore ? 'Loading more...' : 'Load Older Posts'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
