import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Mountain, Star, MapPin, Loader } from 'lucide-react';
import type { Resort } from '@/types';
import { searchResorts, getNearbyResorts } from '@/data/resorts';
import './SearchDropdown.css';

const MAX_RESULTS = 8;

interface Props {
  query: string;
  onQueryChange: (q: string) => void;
  /** Pass both favorite props to show a star on each result. */
  isFav?: (slug: string) => boolean;
  onToggleFavorite?: (slug: string) => void;
  /** Called with the chosen resort. By default, its page opens. */
  onSelect?: (resort: Resort) => void;
  /** Listed until the visitor types, in place of resorts near their location. */
  suggestions?: { label: string; resorts: Resort[] };
  /** Slugs that are marked as added and can't be chosen again. */
  added?: string[];
  label?: string;
  autoFocus?: boolean;
}

export function SearchDropdown({
  query,
  onQueryChange,
  isFav,
  onToggleFavorite,
  onSelect,
  suggestions,
  added,
  label = 'Search resorts',
  autoFocus = false,
}: Props) {
  const [open, setOpen] = useState(autoFocus);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [nearbyResorts, setNearbyResorts] = useState<Resort[] | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const trimmed = query.trim();
  const matches = trimmed ? searchResorts(trimmed) : [];
  const results = matches.slice(0, MAX_RESULTS);
  const usesLocation = !suggestions;
  const nearby = suggestions?.resorts ?? nearbyResorts ?? [];

  const showTypingPanel = open && trimmed.length > 0;
  const showNearbyPanel =
    open && trimmed.length === 0 && (geoLoading || geoError || nearby.length > 0);
  const showPanel = showTypingPanel || showNearbyPanel;

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Reset active index when results change
  useEffect(() => {
    setActiveIndex(-1);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= 0) {
      document.getElementById(`search-item-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [activeIndex]);

  // Auto-fetch nearby resorts if geolocation permission is already granted
  useEffect(() => {
    if (!usesLocation) return;
    let cancelled = false;

    async function maybeFetchNearby() {
      if (!navigator.permissions || !navigator.geolocation) return;
      try {
        const status = await navigator.permissions.query({ name: 'geolocation' });
        if (status.state !== 'granted') return;
      } catch {
        return;
      }

      setGeoLoading(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          setNearbyResorts(
            getNearbyResorts(pos.coords.latitude, pos.coords.longitude, MAX_RESULTS),
          );
          setGeoLoading(false);
        },
        () => {
          if (cancelled) return;
          setGeoLoading(false);
        },
        { timeout: 5000 },
      );
    }

    maybeFetchNearby();
    return () => { cancelled = true; };
  }, [usesLocation]);

  const chooseResort = useCallback(
    (resort: Resort) => {
      if (added?.includes(resort.slug)) return;
      setOpen(false);
      onQueryChange('');
      if (onSelect) onSelect(resort);
      else navigate(`/resort/${resort.slug}`);
    },
    [added, navigate, onQueryChange, onSelect],
  );

  function handleLocationClick() {
    if (geoLoading) return;
    onQueryChange('');
    setOpen(true);
    inputRef.current?.focus();
    if (nearbyResorts !== null) return; // already have results
    if (!navigator.geolocation) {
      setGeoError(true);
      return;
    }
    setGeoError(false);
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNearbyResorts(
          getNearbyResorts(pos.coords.latitude, pos.coords.longitude, MAX_RESULTS),
        );
        setGeoLoading(false);
      },
      () => {
        setGeoError(true);
        setGeoLoading(false);
      },
      { timeout: 5000 },
    );
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!showPanel) return;

    const activeResults = trimmed ? results : nearby;

    if (e.key === 'ArrowDown' && activeResults.length) {
      e.preventDefault();
      setActiveIndex((i) => (i < activeResults.length - 1 ? i + 1 : 0));
    } else if (e.key === 'ArrowUp' && activeResults.length) {
      e.preventDefault();
      setActiveIndex((i) => (i > 0 ? i - 1 : activeResults.length - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && activeResults[activeIndex]) {
      e.preventDefault();
      chooseResort(activeResults[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    }
  }

  function renderItems(items: Resort[]) {
    return items.map((resort, i) => (
      <div
        key={resort.slug}
        id={`search-item-${i}`}
        className="search-dropdown__item"
        role="option"
        data-active={i === activeIndex}
        aria-selected={i === activeIndex}
        aria-disabled={added?.includes(resort.slug) || undefined}
        onClick={() => chooseResort(resort)}
      >
        <Mountain size={16} className="search-dropdown__item-icon" />
        <div className="search-dropdown__item-text">
          <span className="search-dropdown__item-name">{resort.name}</span>
          <span className="search-dropdown__item-region">
            {resort.region}, {resort.country}
          </span>
        </div>
        {added?.includes(resort.slug) && <span className="search-dropdown__added">Added</span>}
        {isFav && onToggleFavorite && (
          <button
            className={`search-dropdown__fav ${isFav(resort.slug) ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(resort.slug);
            }}
            aria-label={
              isFav(resort.slug)
                ? `Remove ${resort.name} from favorites`
                : `Add ${resort.name} to favorites`
            }
            title={isFav(resort.slug) ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star size={16} fill={isFav(resort.slug) ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>
    ));
  }

  return (
    <div className="search-dropdown" ref={containerRef}>
      <Search size={18} className="search-dropdown__icon" />
      <input
        ref={inputRef}
        className="search-dropdown__input"
        type="search"
        placeholder="Search resorts…"
        value={query}
        onChange={(e) => {
          onQueryChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        aria-label={label}
        aria-expanded={showPanel}
        aria-controls="search-dropdown-panel"
        aria-activedescendant={showPanel && activeIndex >= 0 ? `search-item-${activeIndex}` : undefined}
        role="combobox"
        autoComplete="off"
        autoFocus={autoFocus}
      />

      {usesLocation && (
        <button
          className={`search-dropdown__location-btn ${nearbyResorts !== null ? 'active' : ''}`}
          onClick={handleLocationClick}
          aria-label="Show nearby resorts"
          title="Show nearby resorts"
          aria-busy={geoLoading}
        >
          {geoLoading ? (
            <Loader size={16} className="search-dropdown__loading-icon" />
          ) : (
            <MapPin size={16} fill={nearbyResorts !== null ? 'currentColor' : 'none'} />
          )}
          Nearby
        </button>
      )}

      {showPanel && (
        <div className="search-dropdown__panel" id="search-dropdown-panel" role="listbox">
          {showNearbyPanel ? (
            geoLoading ? (
              <div className="search-dropdown__nearby-loading">
                <Loader size={14} className="search-dropdown__loading-icon" />
                Finding nearby resorts…
              </div>
            ) : geoError ? (
              <div className="search-dropdown__empty" role="status">
                Location unavailable. Allow location access or search by name.
              </div>
            ) : (
              <>
                <div className="search-dropdown__section-header">
                  <MapPin size={13} />
                  {suggestions?.label ?? 'Nearby resorts'}
                </div>
                {renderItems(nearby)}
              </>
            )
          ) : results.length === 0 ? (
            <div className="search-dropdown__empty">No resorts match &ldquo;{trimmed}&rdquo;</div>
          ) : (
            <>
              {renderItems(results)}
              {matches.length > MAX_RESULTS && (
                <div className="search-dropdown__hint">
                  Showing {MAX_RESULTS} of {matches.length}. Keep typing to narrow your search.
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
