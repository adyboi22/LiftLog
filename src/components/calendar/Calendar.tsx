import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Workout } from '../../types/workout';
import { getCalendarDays, monthLabel, toDateKey } from '../../utils/date';

interface CalendarProps {
  selectedDate: string;
  monthDate: Date;
  workouts: Workout[];
  onSelectDate: (date: string) => void;
  onChangeMonth: (month: Date) => void;
}

export default function Calendar({
  selectedDate, monthDate, workouts, onSelectDate, onChangeMonth,
}: CalendarProps) {
  const days = getCalendarDays(monthDate);
  const todayKey = toDateKey(new Date());

  function moveMonth(amount: number) {
    onChangeMonth(new Date(monthDate.getFullYear(), monthDate.getMonth() + amount, 1));
  }

  return (
    <section className="calendar-card" aria-label="Workout calendar">
      <div className="calendar-top">
        <button className="month-arrow" aria-label="Previous month" onClick={() => moveMonth(-1)}>
          <ChevronLeft size={19} />
        </button>
        <h2>{monthLabel(monthDate)}</h2>
        <button className="month-arrow" aria-label="Next month" onClick={() => moveMonth(1)}>
          <ChevronRight size={19} />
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
          const isCurrentMonth = day.getMonth() === monthDate.getMonth();
          const isSelected = key === selectedDate;
          const isToday = key === todayKey;
          return (
            <button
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
