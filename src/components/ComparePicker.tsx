import { useCallback, useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Columns3, Plus } from 'lucide-react';
import { SearchDropdown } from '@/components/SearchDropdown';
import { getNearbyResorts } from '@/data/resorts';
import { MAX_COMPARED_RESORTS } from '@/utils/compare';
import type { Resort } from '@/types';
import './ComparePicker.css';

const SUGGESTION_COUNT = 5;

interface Props {
  /** The resort being viewed. Suggestions are the closest resorts to it. */
  resort: Resort;
  /** Resorts already added beside it. */
  compared: Resort[];
  onAdd: (resort: Resort) => void;
  /** The button, which the page also focuses after a resort is removed. */
  trigger: RefObject<HTMLButtonElement | null>;
}

/** The button that opens a search for another resort to compare. */
export function ComparePicker({ resort, compared, onAdd, trigger }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const search = useRef<HTMLDivElement>(null);
  const limitId = useId();

  const comparing = compared.length > 0;
  const full = compared.length + 1 >= MAX_COMPARED_RESORTS;
  const added = [resort, ...compared];
  const addedSlugs = added.map(({ slug }) => slug);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: MouseEvent) {
      if (event.target instanceof Node && !search.current?.contains(event.target)
        && !trigger.current?.contains(event.target)) close();
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      close();
      trigger.current?.focus();
    }
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, close, trigger]);

  return (
    <div className="compare-picker">
      <button
        className="compare-picker__button"
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-disabled={full || undefined}
        aria-describedby={full ? limitId : undefined}
        onClick={() => {
          if (open) close();
          else if (!full) setOpen(true);
        }}
      >
        {comparing ? <><Plus size={16} /> Add resort</> : <><Columns3 size={16} /> Compare</>}
      </button>
      {full && (
        <span className="compare-picker__limit" id={limitId}>
          {MAX_COMPARED_RESORTS} of {MAX_COMPARED_RESORTS} resorts. Remove one to add another.
        </span>
      )}
      <span className="sr-only" role="status">
        {comparing && `Comparing ${added.map(({ name }) => name).join(', ')}`}
      </span>
      {open && (
        <div
          className="compare-picker__search"
          ref={search}
          onBlur={({ currentTarget, relatedTarget }) => {
            // A null target means a click inside the list or a switch to another window.
            if (relatedTarget && relatedTarget !== trigger.current
              && !currentTarget.contains(relatedTarget)) close();
          }}
        >
          <SearchDropdown
            query={query}
            onQueryChange={setQuery}
            label="Search resorts to compare"
            suggestions={{
              label: `Near ${resort.name}`,
              resorts: getNearbyResorts(resort.lat, resort.lon, SUGGESTION_COUNT, addedSlugs),
            }}
            added={addedSlugs}
            onSelect={(picked) => {
              close();
              trigger.current?.focus();
              onAdd(picked);
            }}
            autoFocus
          />
        </div>
      )}
    </div>
  );
}
