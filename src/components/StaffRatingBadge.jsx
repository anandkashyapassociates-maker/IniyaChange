import React from 'react';
import { Star } from 'lucide-react';

export const RATING_FILTER_OPTIONS = [
  { value: 'all', label: 'All Ratings' },
  { value: '5', label: '5 Stars (★★★★★)' },
  { value: '4', label: '4 Stars (★★★★)' },
  { value: '3', label: '3 Stars (★★★)' },
  { value: '2', label: '2 Stars (★★)' },
  { value: '1', label: '1 Star (★)' },
  { value: 'unrated', label: 'Unrated (No Reviews)' },
];

export default function StaffRatingBadge({ avgRating = 0, ratingCount = 0, size = 'sm' }) {
  const count = Number(ratingCount || 0);
  const avg = Number(avgRating || 0);
  const isSm = size === 'sm';

  if (count <= 0 || avg <= 0) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 text-slate-400 font-medium whitespace-nowrap ${
          isSm ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <Star className={`${isSm ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-slate-300`} />
        <span>No Rating</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 text-amber-800 font-bold whitespace-nowrap shadow-2xs ${
        isSm ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'
      }`}
      title={`Average Rating: ${avg.toFixed(1)} / 5 from ${count} review${count === 1 ? '' : 's'}`}
    >
      <Star className={`${isSm ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-amber-500 fill-amber-400 shrink-0`} />
      <span className="font-mono">{avg.toFixed(1)}</span>
      <span className="text-amber-700/80 font-semibold">({count})</span>
    </span>
  );
}
