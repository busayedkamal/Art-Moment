import React from 'react';
import { Star } from 'lucide-react';

export default function StarRating({ value = 0, onChange, size = 20, label = true }) {
  const interactive = typeof onChange === 'function';
  return (
    <div className="inline-flex items-center gap-2" aria-label={value ? `${value} من 5` : 'بدون تقييم'}>
      <div className="flex flex-row-reverse justify-end gap-1" dir="ltr">
        {[1, 2, 3, 4, 5].map((star) => {
          const Icon = interactive ? 'button' : 'span';
          return (
            <Icon
              key={star}
              type={interactive ? 'button' : undefined}
              onClick={interactive ? () => onChange(star) : undefined}
              className={`${interactive ? 'transition-transform hover:scale-110' : ''} text-[#C6A56B]`}
              aria-label={interactive ? `${star} نجوم` : undefined}
            >
              <Star size={size} fill={star <= value ? 'currentColor' : 'none'} className={star <= value ? '' : 'text-[#666666]/25'} />
            </Icon>
          );
        })}
      </div>
      {label && value > 0 && <span className="text-xs font-black text-[#666666]">{value}.0</span>}
    </div>
  );
}
