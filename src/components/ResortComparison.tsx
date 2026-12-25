import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { getResortBySlug } from '@/data/resorts';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { FavoriteCard } from '@/components/FavoriteCard';
import { MiniSnowLegend, MiniSnowTimelineGroup } from '@/components/MiniSnowTimeline';
import { SearchDropdown } from '@/components/SearchDropdown';
import { SnowWindowToggle } from '@/components/SnowWindowToggle';
import type { Resort } from '@/types';
import './ResortComparison.css';

interface Props {
  resort: Resort;
  isFav: (slug: string) => boolean;
  onToggleFavorite: (slug: string) => void;
}

export function ResortComparison({ resort, isFav, onToggleFavorite }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const { mode } = useSnowAttribution();
  const selected = selectedSlug ? getResortBySlug(selectedSlug) : undefined;

  return (
    <section className="resort-comparison" aria-label="Compare resorts">
      <button
        className="resort-comparison__toggle"
        aria-expanded={open}
        aria-controls="resort-comparison-search"
        onClick={() => {
          setOpen(!open);
          setQuery('');
        }}
      >
        <ArrowLeftRight size={16} aria-hidden="true" /> Compare resorts
      </button>
      {open && (
        <div id="resort-comparison-search" className="resort-comparison__search">
          <SearchDropdown
            query={query}
            onQueryChange={setQuery}
            isFav={isFav}
            onToggleFavorite={onToggleFavorite}
            onSelect={setSelectedSlug}
            excludeSlug={resort.slug}
            autoFocus
          />
        </div>
      )}
      {selected && (
        <div className="resort-comparison__results">
          <div className="resort-comparison__heading">
            <h2>Snowfall comparison</h2>
            <SnowWindowToggle mini />
          </div>
          <div className="resort-comparison__columns" aria-hidden="true">
            <span>Resort</span>
            <span>Past 7 days</span>
            <span>Next 7 days</span>
            <MiniSnowLegend attributionMode={mode} />
            <span>Tomorrow</span>
          </div>
          <MiniSnowTimelineGroup>
            {[resort, selected].map((item) => (
              <FavoriteCard
                key={item.slug}
                resort={item}
                isFavorite={isFav(item.slug)}
                onToggleFavorite={() => onToggleFavorite(item.slug)}
              />
            ))}
          </MiniSnowTimelineGroup>
        </div>
      )}
    </section>
  );
}
