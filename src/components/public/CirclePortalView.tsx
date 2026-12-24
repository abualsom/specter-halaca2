import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Clock,
  LayoutGrid,
  List,
  Search,
  Star,
  X,
} from 'lucide-react';
import { formatArabicDate, scoreToRatingLabel } from '../../lib/format';
import type { LeaderboardEntry, PublicCirclePortalResponse, PublicCircleStudent } from '../../types';
import { Avatar } from '../ui/Avatar';
import { RatingDisplay } from '../ui/RatingDisplay';
import { StarPlaque } from '../ui/StarPlaque';

interface CirclePortalViewProps {
  data: PublicCirclePortalResponse;
  leaderboardEntries: LeaderboardEntry[];
  leaderboardPeriod: 'weekly' | 'monthly' | 'total';
  leaderboardLoading: boolean;
  onChangeLeaderboardPeriod: (period: 'weekly' | 'monthly' | 'total') => void;
  onSelectStudent: (studentId: string) => void;
}

export function CirclePortalView({
  data,
  leaderboardEntries,
  leaderboardPeriod,
  leaderboardLoading,
  onChangeLeaderboardPeriod,
  onSelectStudent,
}: CirclePortalViewProps) {
  const { settings, circle, stats, current_star, students } = data;
  const [search, setSearch] = useState('');
  const [studentView, setStudentView] = useState<'cards' | 'list'>('cards');
  const [sortBy, setSortBy] = useState<'points' | 'name' | 'attendance'>('points');

  const filteredStudents = useMemo(() => {
    const q = search.trim();
    const list = q ? students.filter((s) => s.full_name.includes(q)) : [...students];
    if (sortBy === 'name') {
      list.sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
    } else if (sortBy === 'attendance') {
      list.sort((a, b) => (b.present_count ?? 0) - (a.present_count ?? 0));
    } else {
      list.sort((a, b) => (b.total_points ?? 0) - (a.total_points ?? 0));
    }
    return list;
  }, [students, search, sortBy]);

  const rankMap = useMemo(() => {
    const map = new Map<string, number>();
    students.forEach((s, idx) => map.set(s.id, idx + 1));
    return map;
  }, [students]);

  const lbSource = useMemo(() => {
    if (leaderboardEntries.length > 0) return leaderboardEntries;
    return students.map((s) => ({
      id: s.id,
      full_name: s.full_name,
      photo_url: s.photo_url,
      points:
        leaderboardPeriod === 'weekly'
          ? (s.week_points ?? 0)
          : leaderboardPeriod === 'monthly'
          ? (s.month_points ?? 0)
          : (s.total_points ?? 0),
      star_count: s.star_count,
    }));
  }, [leaderboardEntries, students, leaderboardPeriod]);

  const lbTop3 = lbSource.slice(0, 3);
  const lbRest = lbSource.slice(3);

  const renderStudentCard = (s: PublicCircleStudent) => {
    const rank = rankMap.get(s.id) ?? 0;
    const isTop = rank > 0 && rank <= 3 && settings.show_points_to_parents;

    return (
      <article
        key={s.id}
        onClick={() => onSelectStudent(s.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectStudent(s.id);
          }
        }}
        className="luxury-card-interactive rounded-2xl p-4 sm:p-5 flex flex-col justify-between cursor-pointer text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <Avatar src={s.photo_url} name={s.full_name} size="md" />
                {s.star_count > 0 && (
                  <span
                    className="absolute -bottom-0.5 -left-0.5 w-5 h-5 rounded-full flex items-center justify-center border border-white"
                    style={{ backgroundColor: 'var(--gold)' }}
                    title="نجم الأسبوع"
                  >
                    <Star className="w-2.5 h-2.5 fill-white text-white" />
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-[var(--ink)] truncate leading-snug">
                  {s.full_name}
                </h3>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--ink-muted)] tabular-nums">
                  {settings.show_points_to_parents && (
                    <span
                      style={{ color: isTop ? 'var(--gold)' : undefined }}
                      className={isTop ? 'font-semibold' : ''}
                    >
                      #{rank}
                    </span>
                  )}
                  {s.status === 'paused' && <span>· متوقف</span>}
                </div>
              </div>
            </div>

            {settings.show_points_to_parents && (
              <div className="text-left shrink-0 pl-0.5">
                <div className="font-display text-2xl font-bold text-[var(--brand)] leading-none tabular-nums">
                  {(s.total_points ?? 0).toLocaleString('en-US')}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">نقطة</div>
              </div>
            )}
          </div>

          <div className="mt-3.5 pt-3 border-t border-[var(--border-hairline)] grid grid-cols-3 gap-2 text-xs">
            {settings.show_attendance_to_parents && (
              <div>
                <div className="text-[11px] text-[var(--ink-muted)] mb-0.5">الحضور</div>
                {s.today_attendance === 'present' ? (
                  <span className="inline-flex items-center gap-1 text-[var(--brand)] font-medium">
                    <Check className="w-3.5 h-3.5" /> حاضر
                  </span>
                ) : s.today_attendance === 'absent' ? (
                  <span className="inline-flex items-center gap-1 text-[var(--danger)] font-medium">
                    <X className="w-3.5 h-3.5" /> غائب
                  </span>
                ) : (
                  <span className="text-[var(--ink-muted)]">—</span>
                )}
              </div>
            )}

            {settings.show_recitation_to_parents && (
              <div>
                <div className="text-[11px] text-[var(--ink-muted)] mb-0.5">التسميع</div>
                {s.today_recitation === 'recited' ? (
                  <span className="inline-flex items-center gap-1 text-[var(--eval-very-good)] font-medium">
                    <BookOpen className="w-3.5 h-3.5" /> سمّع
                  </span>
                ) : s.today_recitation === 'not_recited' ? (
                  <span className="text-[var(--ink-muted)]">لم يسمّع</span>
                ) : (
                  <span className="text-[var(--ink-muted)]">—</span>
                )}
              </div>
            )}

            {settings.show_evaluations_to_parents && (
              <div>
                <div className="text-[11px] text-[var(--ink-muted)] mb-0.5">التقييم</div>
                <RatingDisplay rating={s.today_rating} />
              </div>
            )}
          </div>
        </div>

        {settings.show_attendance_to_parents && (
          <div className="mt-2.5 pt-2 border-t border-[var(--border-hairline)]/70 flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
            <span>
              حضور <strong className="text-[var(--brand)] font-semibold">{s.present_count ?? 0}</strong>
              {' · '}
              غياب <strong className="text-[var(--danger)] font-semibold">{s.absent_count ?? 0}</strong>
            </span>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8 space-y-8 sm:space-y-11">
      {/* 1. Mosque & Circle Header + Star of the Week (NO welcome message) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
        <div
          className={`${
            current_star ? 'lg:col-span-6 xl:col-span-7' : 'lg:col-span-12'
          } luxury-card bg-hero-ivory rounded-2xl p-5 sm:p-8 flex flex-col justify-between`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-medium">
              <span className="text-[var(--gold)]">{settings.mosque_name}</span>
              <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
              <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                <Calendar className="w-3.5 h-3.5" />
                <span>{formatArabicDate(data.today)}</span>
              </span>
            </div>

            <h1
              className="mt-2.5 font-display font-bold text-[var(--ink)] leading-[1.25]"
              style={{ fontSize: 'clamp(1.85rem, 4vw, 2.85rem)', textWrap: 'balance' }}
            >
              {circle.name}
            </h1>

            {circle.schedule && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-[var(--brand)] font-medium">
                <Clock className="w-4 h-4 shrink-0" />
                <span>{circle.schedule}</span>
              </p>
            )}
          </div>

          <div className="mt-6 pt-5 border-t border-[var(--border-hairline)] grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <div className="text-xs text-[var(--ink-muted)]">الطلاب</div>
              <div className="mt-1 font-display text-3xl font-bold text-[var(--ink)] tabular-nums leading-none">
                {stats.active_count}
              </div>
            </div>
            {stats.week_attendance_rate !== null && (
              <div>
                <div className="text-xs text-[var(--ink-muted)]">حضور الأسبوع</div>
                <div className="mt-1 font-display text-3xl font-bold text-[var(--brand)] tabular-nums leading-none">
                  {stats.week_attendance_rate}%
                </div>
              </div>
            )}
            {stats.month_avg_score !== null && (
              <div>
                <div className="text-xs text-[var(--ink-muted)]">متوسط التقييم</div>
                <div className="mt-1 font-display text-2xl sm:text-[1.7rem] font-bold text-[var(--ink)] leading-none">
                  {scoreToRatingLabel(stats.month_avg_score)}
                </div>
              </div>
            )}
            {stats.total_points !== null && (
              <div>
                <div className="text-xs text-[var(--ink-muted)]">مجموع النقاط</div>
                <div className="mt-1 font-display text-3xl font-bold text-[var(--gold)] tabular-nums leading-none">
                  {stats.total_points.toLocaleString('en-US')}
                </div>
              </div>
            )}
          </div>
        </div>

        {current_star && (
          <div className="lg:col-span-6 xl:col-span-5">
            <StarPlaque star={current_star} onSelectStudent={onSelectStudent} />
          </div>
        )}
      </section>

      {/* 2. Leaderboard */}
      {settings.show_leaderboard_to_parents && settings.show_points_to_parents && lbTop3.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-nowrap">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)] truncate">الصدارة والترتيب</h2>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border-hairline)] shrink-0">
              {(
                [
                  { id: 'weekly', label: 'أسبوعي' },
                  { id: 'monthly', label: 'شهري' },
                  { id: 'total', label: 'إجمالي' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeLeaderboardPeriod(opt.id)}
                  className={`min-h-[30px] px-2.5 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    leaderboardPeriod === opt.id
                      ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {leaderboardLoading ? (
            <div className="luxury-card rounded-2xl p-8 text-center text-xs text-[var(--ink-muted)]">
              جارٍ التحديث...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 items-end">
                {[1, 0, 2].map((rankIdx) => {
                  const entry = lbTop3[rankIdx];
                  if (!entry) return <div key={rankIdx} />;
                  const isFirst = rankIdx === 0;
                  const label = isFirst ? 'الأول' : rankIdx === 1 ? 'الثاني' : 'الثالث';
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onSelectStudent(entry.id)}
                      className={`rounded-2xl p-3 sm:p-5 text-center transition-transform duration-200 hover:-translate-y-0.5 flex flex-col items-center justify-between cursor-pointer ${
                        isFirst
                          ? 'py-5 sm:py-7 text-white border border-[#c9a14b]'
                          : 'luxury-card text-[var(--ink)]'
                      }`}
                      style={
                        isFirst
                          ? {
                              backgroundColor: 'var(--surface-deep)',
                              boxShadow: 'var(--shadow-plaque)',
                            }
                          : undefined
                      }
                    >
                      <span
                        className="text-[11px] sm:text-xs font-semibold"
                        style={{ color: isFirst ? '#f0d99e' : 'var(--gold)' }}
                      >
                        {label}
                      </span>
                      <div className="mt-2.5">
                        <Avatar
                          src={entry.photo_url}
                          name={entry.full_name}
                          size={isFirst ? 'lg' : 'md'}
                          className={isFirst ? 'border-2 border-[#c9a14b]' : ''}
                        />
                      </div>
                      <h3
                        className={`mt-2.5 font-display font-bold leading-snug line-clamp-2 ${
                          isFirst ? 'text-base sm:text-xl text-white' : 'text-sm sm:text-lg text-[var(--ink)]'
                        }`}
                      >
                        {entry.full_name}
                      </h3>
                      <div
                        className={`mt-2 font-display font-bold tabular-nums leading-none ${
                          isFirst ? 'text-2xl sm:text-3xl text-[#f7e9c3]' : 'text-xl sm:text-2xl text-[var(--brand)]'
                        }`}
                      >
                        {entry.points.toLocaleString('en-US')}
                      </div>
                    </button>
                  );
                })}
              </div>

              {lbRest.length > 0 && (
                <div className="luxury-card rounded-2xl divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {lbRest.map((entry, idx) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onSelectStudent(entry.id)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)] transition-colors text-right cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-center font-display text-lg font-bold text-[var(--ink-muted)] tabular-nums shrink-0">
                          {idx + 4}
                        </span>
                        <Avatar src={entry.photo_url} name={entry.full_name} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--ink)] truncate">
                            {entry.full_name}
                          </div>
                          {(entry.star_count ?? 0) > 0 && (
                            <div className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1 tabular-nums">
                              <Star className="w-3 h-3 text-[var(--gold)] fill-[var(--gold)]" />
                              {entry.star_count}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="font-display text-xl font-bold text-[var(--brand)] tabular-nums shrink-0">
                        {entry.points.toLocaleString('en-US')}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* 3. All Students (Attendance, Recitation, Evaluation, Points, Photos) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold text-[var(--ink)]">الطلاب</h2>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 min-w-[140px] sm:w-48">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث..."
                className="w-full min-h-[40px] pr-9 pl-3 text-sm rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'points' | 'name' | 'attendance')}
              className="min-h-[40px] px-2.5 text-xs sm:text-sm rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)]"
            >
              <option value="points">الأعلى نقاطاً</option>
              <option value="attendance">الأكثر حضوراً</option>
              <option value="name">أبجدياً</option>
            </select>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setStudentView('cards')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  studentView === 'cards' ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--ink-muted)]'
                }`}
                aria-label="بطاقات"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setStudentView('list')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  studentView === 'list' ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--ink-muted)]'
                }`}
                aria-label="قائمة"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="luxury-card rounded-2xl p-10 text-center text-sm text-[var(--ink-muted)]">
            لا توجد نتائج.
          </div>
        ) : studentView === 'cards' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {filteredStudents.map(renderStudentCard)}
          </div>
        ) : (
          <>
            <div className="md:hidden luxury-card rounded-2xl divide-y divide-[var(--border-hairline)] overflow-hidden">
              {filteredStudents.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectStudent(s.id)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)] transition-colors text-right cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 text-center font-display text-lg font-bold tabular-nums text-[var(--ink-muted)] shrink-0">
                      {rankMap.get(s.id) ?? '—'}
                    </span>
                    <Avatar src={s.photo_url} name={s.full_name} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--ink)] truncate">{s.full_name}</div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)] mt-0.5">
                        {settings.show_attendance_to_parents && (
                          <span
                            className={
                              s.today_attendance === 'present'
                                ? 'text-[var(--brand)]'
                                : s.today_attendance === 'absent'
                                ? 'text-[var(--danger)]'
                                : ''
                            }
                          >
                            {s.today_attendance === 'present' ? 'حاضر' : s.today_attendance === 'absent' ? 'غائب' : '—'}
                          </span>
                        )}
                        {settings.show_recitation_to_parents && s.today_recitation === 'recited' && (
                          <span className="text-[var(--eval-very-good)]">· سمّع</span>
                        )}
                      </div>
                    </div>
                  </div>
                  {settings.show_points_to_parents && (
                    <div className="font-display text-xl font-bold tabular-nums text-[var(--brand)] shrink-0">
                      {(s.total_points ?? 0).toLocaleString('en-US')}
                    </div>
                  )}
                </button>
              ))}
            </div>

            <div className="hidden md:block luxury-card rounded-2xl overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                    <th className="py-3 px-4 w-14">الترتيب</th>
                    <th className="py-3 px-4">الطالب</th>
                    {settings.show_attendance_to_parents && <th className="py-3 px-4">الحضور</th>}
                    {settings.show_recitation_to_parents && <th className="py-3 px-4">التسميع</th>}
                    {settings.show_evaluations_to_parents && <th className="py-3 px-4">التقييم</th>}
                    {settings.show_points_to_parents && <th className="py-3 px-4">النقاط</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filteredStudents.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => onSelectStudent(s.id)}
                      className="hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-display text-lg font-bold tabular-nums text-[var(--ink-muted)]">
                        {rankMap.get(s.id) ?? '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <Avatar src={s.photo_url} name={s.full_name} size="sm" />
                          <span className="text-sm font-semibold text-[var(--ink)]">{s.full_name}</span>
                        </div>
                      </td>
                      {settings.show_attendance_to_parents && (
                        <td className="py-3 px-4 text-sm">
                          {s.today_attendance === 'present' ? (
                            <span className="text-[var(--brand)] font-medium">حاضر</span>
                          ) : s.today_attendance === 'absent' ? (
                            <span className="text-[var(--danger)] font-medium">غائب</span>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                      {settings.show_recitation_to_parents && (
                        <td className="py-3 px-4 text-sm">
                          {s.today_recitation === 'recited'
                            ? 'سمّع'
                            : s.today_recitation === 'not_recited'
                            ? 'لم يسمّع'
                            : '—'}
                        </td>
                      )}
                      {settings.show_evaluations_to_parents && (
                        <td className="py-3 px-4">
                          <RatingDisplay rating={s.today_rating} />
                        </td>
                      )}
                      {settings.show_points_to_parents && (
                        <td className="py-3 px-4 font-display text-xl font-bold tabular-nums text-[var(--brand)]">
                          {(s.total_points ?? 0).toLocaleString('en-US')}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
