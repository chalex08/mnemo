import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CATEGORY_SERIES,
  LANGUAGE_SERIES,
  PATTERN_BARS_LIMIT,
  categoryBars,
  patternBars,
  weeklyByCategory,
  weeklyByLanguage,
  weeklyByPattern,
} from "../chart-data";
import { StackedBarList } from "../charts/stacked-bar-list";
import { StackedColumnChart } from "../charts/stacked-column-chart";
import type { MistakeCategory } from "@/types";
import type { MistakeStats } from "../stats-core";

/** Category and pattern breakdowns (split by language) plus the 12-week trend. Server component. */
export function MistakeCharts({ stats }: { stats: MistakeStats }) {
  const categories = categoryBars(stats);
  const patterns = patternBars(stats);
  const byPattern = weeklyByPattern(stats);
  const usedCategories = new Set(stats.byCategory.filter((c) => c.total > 0).map((c) => c.category));
  const categorySeries = CATEGORY_SERIES.filter((s) => usedCategories.has(s.key as MistakeCategory));
  const hiddenPatterns = stats.byPattern.length - patterns.length;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="text-base">By category</CardTitle>
          <CardDescription>All-time mistakes, split by language</CardDescription>
        </CardHeader>
        <CardContent>
          <StackedBarList
            data={categories}
            series={LANGUAGE_SERIES}
            title="Mistakes by category, split by language"
            rowHeader="Category"
          />
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="text-base">By pattern</CardTitle>
          <CardDescription>
            {hiddenPatterns > 0
              ? `Top ${PATTERN_BARS_LIMIT} patterns, split by language`
              : "Mistakes tagged with a pattern, split by language"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {patterns.length > 0 ? (
            <StackedBarList
              data={patterns}
              series={LANGUAGE_SERIES}
              title="Mistakes by pattern, split by language"
              rowHeader="Pattern"
            />
          ) : (
            <p className="text-sm text-muted-foreground">Tag mistakes with a pattern to see which ones trip you up.</p>
          )}
        </CardContent>
      </Card>

      <Card className="gap-4 lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">Over time</CardTitle>
          <CardDescription>Mistakes per week (Monday–Sunday, UTC), last 12 weeks</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="category">
            <TabsList>
              <TabsTrigger value="category">By category</TabsTrigger>
              <TabsTrigger value="pattern">By pattern</TabsTrigger>
              <TabsTrigger value="language">By language</TabsTrigger>
            </TabsList>
            <TabsContent value="category" className="pt-2">
              <StackedColumnChart
                data={weeklyByCategory(stats)}
                series={categorySeries.length > 0 ? categorySeries : CATEGORY_SERIES}
                title="Weekly mistakes by category"
                columnHeader="Week of"
              />
            </TabsContent>
            <TabsContent value="pattern" className="pt-2">
              <StackedColumnChart
                data={byPattern.data}
                series={byPattern.series}
                title="Weekly mistakes by pattern"
                columnHeader="Week of"
              />
            </TabsContent>
            <TabsContent value="language" className="pt-2">
              <StackedColumnChart
                data={weeklyByLanguage(stats)}
                series={LANGUAGE_SERIES}
                title="Weekly mistakes by language"
                columnHeader="Week of"
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
