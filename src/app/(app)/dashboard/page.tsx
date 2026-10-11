// OWNED BY: Dashboard / progress session
import type { Metadata } from "next";
import { after } from "next/server";
import { CalendarClockIcon, ClockIcon, FlameIcon, TrophyIcon } from "lucide-react";

import { PageHeader } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart } from "@/features/dashboard/components/bar-chart";
import {
  formatForecastLabel,
  formatHours,
  formatLongDate,
  formatWeekLabel,
  isMasteryView,
  ratio,
  viewLabel,
} from "@/features/dashboard/components/format";
import { LanguageComparison } from "@/features/dashboard/components/language-comparison";
import { MasteryHeatmap, MasteryLegend } from "@/features/dashboard/components/mastery-heatmap";
import { MistakePanel } from "@/features/dashboard/components/mistake-panel";
import { ProgressBar, StatCard } from "@/features/dashboard/components/stat-card";
import { ViewTabs } from "@/features/dashboard/components/view-tabs";
import { WeakestPatterns } from "@/features/dashboard/components/weakest-patterns";
import { computeMasteryByView } from "@/features/dashboard/mastery";
import { MASTERED_THRESHOLD, weakestPatterns } from "@/features/dashboard/mastery-core";
import { postStreakMilestone } from "@/features/dashboard/milestones";
import { getMistakeStats } from "@/features/dashboard/mistake-stats";
import {
  getLanguageStats,
  getReviewForecast,
  getStreak,
  getStudyTime,
} from "@/features/dashboard/queries";
import type { MasteryView, Streak } from "@/features/dashboard/types";
import { TimeZoneSync } from "@/features/review/components/time-zone-sync";
import { getRequestTimeZone } from "@/features/review/timezone";
import { getCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Dashboard" };

type DashboardPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function streakHint(streak: Streak): string {
  if (streak.activeToday) return "Active today — nice.";
  if (streak.current > 0) return "Study today to keep it going.";
  return "Practise anything today to start a streak.";
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const user = await getCurrentUser();
  const [settings, timeZone, params] = await Promise.all([
    getUserSettings(user.id),
    getRequestTimeZone(),
    searchParams,
  ]);

  const rawView = Array.isArray(params.view) ? params.view[0] : params.view;
  const view: MasteryView = isMasteryView(rawView) ? rawView : settings.preferredLanguage;
  const weeklyTarget = settings.weeklyHoursTarget;

  // Two batches so a request never needs more than ~5 DB connections at once (see CR-R05:
  // queries queued behind a busy pooled connection can hang on the Supabase transaction pooler).
  const masteryByView = await computeMasteryByView(user.id);
  const [studyTime, streak, forecast, languageStats, mistakeStats] = await Promise.all([
    getStudyTime(user.id, timeZone, weeklyTarget),
    getStreak(user.id, timeZone),
    getReviewForecast(user.id, timeZone, view === "combined" ? undefined : view),
    getLanguageStats(user.id),
    getMistakeStats(user.id),
  ]);

  // Posting a streak milestone is a side effect; never let it block or break the page.
  after(async () => {
    try {
      await postStreakMilestone(user.id, streak.current);
    } catch (error) {
      console.error("postStreakMilestone failed", error);
    }
  });

  const patterns = masteryByView[view];
  const masteredCount = patterns.filter((p) => p.mastered).length;
  const weakest = weakestPatterns(patterns, 5);
  const dueToday = forecast[0]?.count ?? 0;
  const forecastTotal = forecast.reduce((sum, d) => sum + d.count, 0);
  const currentViewLabel = viewLabel(view);

  const weekBars = studyTime.last12Weeks.map((w, i, all) => ({
    label: formatWeekLabel(w.weekStart),
    value: w.hours,
    title: `Week of ${formatWeekLabel(w.weekStart)}: ${formatHours(w.hours)} h`,
    highlight: i === all.length - 1,
  }));
  const avgWeekHours =
    studyTime.last12Weeks.length > 0
      ? studyTime.last12Weeks.reduce((s, w) => s + w.hours, 0) / studyTime.last12Weeks.length
      : 0;

  const forecastBars = forecast.map((d, i) => ({
    label: formatForecastLabel(d.date, i),
    value: d.count,
    valueLabel: d.count > 0 ? String(d.count) : undefined,
    title: `${i === 0 ? "Today (incl. overdue)" : formatLongDate(d.date)}: ${d.count} review${d.count === 1 ? "" : "s"}`,
    highlight: i === 0,
  }));

  return (
    <>
      <TimeZoneSync serverTimeZone={timeZone} />
      <PageHeader
        title="Dashboard"
        description="Your streak, study time and pattern mastery at a glance."
        actions={<ViewTabs current={view} />}
      />

      <div className="space-y-4">
        {/* 1. Top stat row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Streak"
            icon={FlameIcon}
            iconClassName={streak.activeToday ? "text-warning" : undefined}
            value={streak.current}
            unit={streak.current === 1 ? "day" : "days"}
            hint={
              <>
                Longest {streak.longest} {streak.longest === 1 ? "day" : "days"} · {streakHint(streak)}
              </>
            }
          />
          <StatCard
            label="This week"
            icon={ClockIcon}
            value={formatHours(studyTime.hoursThisWeek)}
            unit={`/ ${formatHours(weeklyTarget)} h`}
            hint={
              weeklyTarget > 0
                ? studyTime.hoursThisWeek >= weeklyTarget
                  ? "Weekly target reached."
                  : `${formatHours(weeklyTarget - studyTime.hoursThisWeek)} h to your weekly target.`
                : "No weekly target set."
            }
          >
            <ProgressBar
              value={ratio(studyTime.hoursThisWeek, weeklyTarget)}
              label="Hours this week vs weekly target"
              barClassName={studyTime.hoursThisWeek >= weeklyTarget && weeklyTarget > 0 ? "bg-success" : undefined}
            />
          </StatCard>
          <StatCard
            label="Due today"
            icon={CalendarClockIcon}
            value={dueToday}
            unit={dueToday === 1 ? "review" : "reviews"}
            hint={`Including overdue · ${currentViewLabel}`}
          />
          <StatCard
            label="Mastered"
            icon={TrophyIcon}
            iconClassName={masteredCount > 0 ? "text-success" : undefined}
            value={masteredCount}
            unit={`/ ${patterns.length} patterns`}
            hint={`Score ≥ ${MASTERED_THRESHOLD} · ${currentViewLabel}`}
          >
            <ProgressBar
              value={ratio(masteredCount, patterns.length)}
              label="Patterns mastered"
              barClassName="bg-success"
            />
          </StatCard>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* 2. Pattern mastery heatmap */}
          <Card className="min-w-0 md:col-span-2">
            <CardHeader>
              <CardTitle>Pattern mastery</CardTitle>
              <CardDescription>{currentViewLabel} · hover a tile for its breakdown</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <MasteryHeatmap patterns={patterns} />
              <div className="flex flex-col gap-2 border-t pt-3">
                <MasteryLegend />
                <p className="text-xs text-muted-foreground">
                  Score = 40% template recall, 40% problem outcomes, 20% recognition accuracy.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* 3. Weakest patterns */}
          <Card className="min-w-0 md:col-span-2 lg:col-span-1">
            <CardHeader>
              <CardTitle>Weakest patterns</CardTitle>
              <CardDescription>Where practice pays off most · {currentViewLabel}</CardDescription>
            </CardHeader>
            <CardContent>
              <WeakestPatterns
                patterns={weakest}
                view={view}
                preferredLanguage={settings.preferredLanguage}
                hasPatterns={patterns.length > 0}
              />
            </CardContent>
          </Card>

          {/* 4. Weekly hours */}
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Study time</CardTitle>
              <CardDescription>Hours per week, last 12 weeks</CardDescription>
            </CardHeader>
            <CardContent>
              <BarChart
                data={weekBars}
                targetLine={
                  weeklyTarget > 0 ? { value: weeklyTarget, label: `Target ${formatHours(weeklyTarget)} h` } : undefined
                }
                height={160}
                ariaLabel={`Study hours per week for the last ${weekBars.length} weeks. Average ${formatHours(
                  avgWeekHours,
                )} hours, this week ${formatHours(studyTime.hoursThisWeek)} of ${formatHours(weeklyTarget)} target hours.`}
                tableHeaders={["Week", "Hours"]}
                mobileLabelEvery={3}
                desktopLabelEvery={3}
              />
            </CardContent>
          </Card>

          {/* 5. Review forecast */}
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Review forecast</CardTitle>
              <CardDescription>
                Next 14 days · {currentViewLabel} · {forecastTotal} total
              </CardDescription>
            </CardHeader>
            <CardContent>
              <BarChart
                data={forecastBars}
                height={160}
                ariaLabel={`Reviews due over the next ${forecastBars.length} days: ${dueToday} today, ${forecastTotal} in total.`}
                tableHeaders={["Day", "Reviews"]}
                mobileLabelEvery={4}
                desktopLabelEvery={3}
              />
            </CardContent>
          </Card>

          {/* 6. Language comparison */}
          <Card className="min-w-0 md:col-span-2 lg:col-span-1">
            <CardHeader>
              <CardTitle>C++ vs Python</CardTitle>
              <CardDescription>Solved problems, templates and speed</CardDescription>
            </CardHeader>
            <CardContent>
              <LanguageComparison stats={languageStats} />
            </CardContent>
          </Card>

          {/* 7. Mistakes */}
          <Card className="min-w-0 md:col-span-2 lg:col-span-3">
            <CardHeader>
              <CardTitle>Mistakes</CardTitle>
              <CardDescription>What tends to go wrong, across both languages</CardDescription>
            </CardHeader>
            <CardContent>
              <MistakePanel stats={mistakeStats} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
