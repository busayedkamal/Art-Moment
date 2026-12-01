import React from 'react';
import { BadgeCheck, Flag, MessageCircle, Play, Share2 } from 'lucide-react';
import StarRating from './StarRating';
import { REVIEW_SOURCES } from '../../utils/reviewApi';

export default function ReviewCard({ review, onMedia, onReport, onShare, compact = false }) {
  const media = review.review_media || [];
  const reply = (review.review_replies || []).find((item) => item.published !== false);
  const date = review.source_reviewed_at || review.published_at || review.created_at;
  return (
    <article id={`review-${review.public_id}`} className="flex h-full min-w-0 scroll-mt-24 flex-col rounded-lg border border-[#262626]/10 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="truncate text-sm text-[#262626]">{review.reviewer_name}</strong>
            {review.is_verified && <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-black text-emerald-700"><BadgeCheck size={13} /> موثوق</span>}
          </div>
          <p className="mt-1 text-[11px] text-[#666666]">{[review.city, date ? new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium' }).format(new Date(date)) : ''].filter(Boolean).join(' · ')}</p>
        </div>
        <span className="shrink-0 rounded-md bg-[#FAF9F7] px-2 py-1 text-[10px] font-bold text-[#666666]">{REVIEW_SOURCES[review.source] || 'مصدر آخر'}</span>
      </div>
      {review.rating && <div className="mt-3"><StarRating value={review.rating} size={16} /></div>}
      <div className={`review-content mt-3 text-sm leading-7 text-[#666666] ${compact ? 'line-clamp-4' : ''}`} dangerouslySetInnerHTML={{ __html: review.published_content || '' }} />
      {media.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {media.slice(0, 6).map((item) => (
            <button key={item.id} type="button" onClick={() => onMedia?.(item)} className="relative aspect-square overflow-hidden rounded-md bg-[#FAF9F7]" aria-label="عرض المرفق">
              {item.media_type === 'video' ? <><video src={item.url} className="h-full w-full object-cover" muted preload="metadata" /><span className="absolute inset-0 grid place-items-center bg-black/15 text-white"><Play fill="currentColor" size={24} /></span></> : <img src={item.url} alt="صورة مرفقة بالتقييم" loading="lazy" className="h-full w-full object-cover" />}
            </button>
          ))}
        </div>
      )}
      {reply && <div className="mt-4 rounded-md border-r-2 border-[#C6A56B] bg-[#FAF9F7] p-3"><p className="flex items-center gap-1 text-xs font-black text-[#262626]"><MessageCircle size={14} /> رد لحظة فن</p><p className="mt-1 text-xs leading-6 text-[#666666]">{reply.reply_text}</p></div>}
      {(onShare || onReport) && <div className="mt-auto flex items-center justify-between gap-3 pt-4">{onShare && <button type="button" onClick={() => onShare(review)} className="flex items-center gap-1 text-[11px] font-bold text-[#666666] hover:text-[#262626]"><Share2 size={13} /> مشاركة التقييم</button>}{onReport && <button type="button" onClick={() => onReport(review)} className="flex items-center gap-1 text-[11px] text-[#666666] hover:text-red-600"><Flag size={13} /> الإبلاغ عن المحتوى</button>}</div>}
    </article>
  );
}
