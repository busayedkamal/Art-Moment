import React, { useEffect, useRef } from 'react';
import { Bold, Italic, List, ListOrdered, Redo2, Underline, Undo2 } from 'lucide-react';

const tools = [
  { command: 'bold', label: 'غامق', icon: Bold },
  { command: 'italic', label: 'مائل', icon: Italic },
  { command: 'underline', label: 'تحته خط', icon: Underline },
  { command: 'insertUnorderedList', label: 'قائمة نقطية', icon: List },
  { command: 'insertOrderedList', label: 'قائمة رقمية', icon: ListOrdered },
  { command: 'undo', label: 'تراجع', icon: Undo2 },
  { command: 'redo', label: 'إعادة', icon: Redo2 },
];

export default function ReviewEditor({ value, onChange, placeholder = 'اكتب تجربتك مع لحظة فن...' }) {
  const editorRef = useRef(null);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) editorRef.current.innerHTML = value || '';
  }, [value]);

  const run = (command) => {
    editorRef.current?.focus();
    document.execCommand(command, false);
    onChange(editorRef.current?.innerHTML || '');
  };

  return (
    <div className="overflow-hidden rounded-lg border border-[#262626]/15 bg-white focus-within:border-[#C6A56B]">
      <div className="flex flex-wrap items-center gap-1 border-b border-[#262626]/10 bg-[#FAF9F7] p-2">
        {tools.map(({ command, label, icon: Icon }) => (
          <button key={command} type="button" onClick={() => run(command)} className="grid size-9 place-items-center rounded-md text-[#666666] hover:bg-white hover:text-[#262626]" title={label} aria-label={label}>
            <Icon size={16} />
          </button>
        ))}
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={(event) => onChange(event.currentTarget.innerHTML)}
        className="review-editor min-h-32 px-4 py-3 text-sm leading-7 text-[#262626] outline-none empty:before:pointer-events-none empty:before:text-[#666666]/55 empty:before:content-[attr(data-placeholder)]"
      />
    </div>
  );
}
