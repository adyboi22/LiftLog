import { Search, X } from 'lucide-react';
import {
  EQUIPMENT_TYPES,
  MUSCLE_GROUPS,
  type Equipment,
  type ExerciseFilterState,
  type MuscleGroup,
  type SourceFilter,
} from '../../types/exercise';

interface ExerciseFiltersProps {
  filters: ExerciseFilterState;
  onChange: (changes: Partial<ExerciseFilterState>) => void;
}

interface ChipRowProps<T extends string> {
  label: string;
  allLabel: string;
  options: readonly T[];
  value: T | 'All';
  onSelect: (value: T | 'All') => void;
}

function ChipRow<T extends string>({ label, allLabel, options, value, onSelect }: ChipRowProps<T>) {
  const items: (T | 'All')[] = ['All', ...options];
  return (
    <div className="filter-group" role="group" aria-label={label}>
      <span className="filter-label">{label}</span>
      <div className="chip-row">
        {items.map((item) => (
          <button
            key={item}
            type="button"
            className={`chip ${value === item ? 'active' : ''}`}
            aria-pressed={value === item}
            onClick={() => onSelect(item)}
          >
            {item === 'All' ? allLabel : item}
          </button>
        ))}
      </div>
    </div>
  );
}

const sourceOptions: { value: SourceFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'built-in', label: 'Built-in' },
  { value: 'custom', label: 'Custom' },
];

export default function ExerciseFilters({ filters, onChange }: ExerciseFiltersProps) {
  return (
    <div className="exercise-filters">
      <div className="exercise-search">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          value={filters.query}
          onChange={(event) => onChange({ query: event.target.value })}
          placeholder="Search by name, muscle or equipment"
          aria-label="Search exercises"
          autoComplete="off"
          spellCheck={false}
        />
        {filters.query && (
          <button type="button" className="search-clear" aria-label="Clear search" onClick={() => onChange({ query: '' })}>
            <X size={14} />
          </button>
        )}
      </div>

      <ChipRow<MuscleGroup>
        label="Muscle group"
        allLabel="All muscles"
        options={MUSCLE_GROUPS}
        value={filters.muscleGroup}
        onSelect={(muscleGroup) => onChange({ muscleGroup })}
      />
      <ChipRow<Equipment>
        label="Equipment"
        allLabel="All equipment"
        options={EQUIPMENT_TYPES}
        value={filters.equipment}
        onSelect={(equipment) => onChange({ equipment })}
      />

      <div className="segmented" role="group" aria-label="Exercise source">
        {sourceOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            className={filters.source === option.value ? 'active' : ''}
            aria-pressed={filters.source === option.value}
            onClick={() => onChange({ source: option.value })}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
