import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Workout } from '../../types/workout';
import { getCalendarDays, toDateKey } from '../../utils/date';

interface CalendarProps {
  selectedDate: string;
  monthDate: Date;
  workouts: Workout[];
  onSelectDate: (date: string) => void;
  onChangeMonth: (month: Date) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export default function Calendar({
  selectedDate, monthDate, workouts, onSelectDate, onChangeMonth,
}: CalendarProps) {
  const days = getCalendarDays(monthDate);
  const now = new Date();
  const todayKey = toDateKey(now);
  const currentYear = monthDate.getFullYear();
  const currentMonth = monthDate.getMonth();
  const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;

  let monthCompleted = 0;
  let monthPlanned = 0;
  for (const w of workouts) {
    if (!w.date.startsWith(monthPrefix)) continue;
    if (w.status === 'completed') monthCompleted += 1;
    else monthPlanned += 1;
  }

  const minYear = Math.min(now.getFullYear() - 3, currentYear);
  const maxYear = Math.max(now.getFullYear() + 1, currentYear);
  const yearOptions: number[] = [];
  for (let y = minYear; y <= maxYear; y++) yearOptions.push(y);

  function moveMonth(amount: number) {
    onChangeMonth(new Date(currentYear, currentMonth + amount, 1));
  }

  function jumpToToday() {
    onSelectDate(todayKey);
    onChangeMonth(new Date(now.getFullYear(), now.getMonth(), 1));
  }

  const isViewingTodaySelected =
    selectedDate === todayKey
    && currentYear === now.getFullYear()
    && currentMonth === now.getMonth();

  return (
    <section className="calendar-card" aria-label="Workout calendar">
      <div className="calendar-top">
        <button type="button" className="month-arrow" aria-label="Previous month" onClick={() => moveMonth(-1)}>
          <ChevronLeft size={19} />
        </button>

        <div className="calendar-picker-group">
          <select
            aria-label="Select month"
            className="calendar-select"
            value={currentMonth}
            onChange={(e) => onChangeMonth(new Date(currentYear, Number(e.target.value), 1))}
          >
            {MONTH_NAMES.map((name, idx) => (
              <option key={name} value={idx}>{name}</option>
            ))}
          </select>
          <select
            aria-label="Select year"
            className="calendar-select year"
            value={currentYear}
            onChange={(e) => onChangeMonth(new Date(Number(e.target.value), currentMonth, 1))}
          >
            {yearOptions.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
        </div>

        <button type="button" className="month-arrow" aria-label="Next month" onClick={() => moveMonth(1)}>
          <ChevronRight size={19} />
        </button>
      </div>

      <div className="calendar-subbar">
        <span className="calendar-month-summary">
          {monthCompleted} completed · {monthPlanned} planned this month
        </span>
        <button
          type="button"
          className="today-jump-btn"
          disabled={isViewingTodaySelected}
          onClick={jumpToToday}
        >
          Today
        </button>
      </div>

      <div className="calendar-grid calendar-weekdays">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="calendar-grid">
        {days.map((day) => {
          const key = toDateKey(day);
          const dayWorkouts = workouts.filter((workout) => workout.date === key);
          const isCurrentMonth = day.getMonth() === currentMonth;
          const isSelected = key === selectedDate;
          const isToday = key === todayKey;
          return (
            <button
              type="button"
              key={key}
              className={[
                'calendar-day',
                !isCurrentMonth ? 'outside-month' : '',
                isSelected ? 'selected' : '',
                isToday ? 'today' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => onSelectDate(key)}
              aria-label={`${key}${dayWorkouts.length ? `, ${dayWorkouts.length} workouts` : ''}`}
              aria-pressed={isSelected}
            >
              <span>{day.getDate()}</span>
              {dayWorkouts.length > 0 && (
                <span className="day-dots">
                  {dayWorkouts.slice(0, 3).map((workout) => (
                    <i key={workout.id} className={`day-dot ${workout.status}`} />
                  ))}
                  {dayWorkouts.length > 3 && <span className="day-dot-more">+</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="calendar-legend">
        <span><i className="day-dot completed" /> Completed</span>
        <span><i className="day-dot planned" /> Planned</span>
      </div>
    </section>
  );
}
